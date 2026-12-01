/**
 * @jest-environment node
 */
// Tests for .claude/hooks/pom-guard.sh, the Claude Code hook that enforces
// the CLAUDE.md rule "pom.xml dependencies are frozen".
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const HOOK = path.join(ROOT, '.claude/hooks/pom-guard.sh');

function run(mode, input, env = {}) {
  const res = spawnSync('/bin/bash', [HOOK, mode], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  });
  return { code: res.status, stderr: res.stderr };
}

const edit = (file_path, tool_name = 'Edit') => ({ tool_name, tool_input: { file_path } });

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pom-guard-test-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('pom-guard pre-edit (Edit/Write/MultiEdit/NotebookEdit)', () => {
  test.each(['Edit', 'Write', 'MultiEdit'])('blocks %s on pom.xml', (tool) => {
    const r = run('pre-edit', edit('/x/pom.xml', tool));
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/CHG ticket/);
  });

  test('allows an ordinary file', () => {
    expect(run('pre-edit', edit('/x/src/main/App.java')).code).toBe(0);
  });

  // Rewritten: the old guard matched *pom.xml and so blocked mypom.xml too.
  test('allows a file that merely ends in pom.xml, such as mypom.xml', () => {
    expect(run('pre-edit', edit('/x/mypom.xml')).code).toBe(0);
  });

  test('blocks pom.xml written with a trailing slash', () => {
    expect(run('pre-edit', edit('/x/pom.xml/')).code).toBe(2);
  });

  test('blocks a symlink whose target is pom.xml', () => {
    fs.writeFileSync(path.join(tmp, 'pom.xml'), '<project/>');
    fs.symlinkSync(path.join(tmp, 'pom.xml'), path.join(tmp, 'build.xml'));
    expect(run('pre-edit', edit(path.join(tmp, 'build.xml'))).code).toBe(2);
  });

  test('blocks pom.xml when the path contains an escaped quote', () => {
    expect(run('pre-edit', edit('/x/a"b/pom.xml')).code).toBe(2);
  });

  test('blocks NotebookEdit via notebook_path', () => {
    const input = { tool_name: 'NotebookEdit', tool_input: { notebook_path: '/x/pom.xml' } };
    expect(run('pre-edit', input).code).toBe(2);
  });

  test('treats a call with no mode (older settings.json) as pre-edit', () => {
    const res = spawnSync('/bin/bash', [HOOK], { input: JSON.stringify(edit('/x/pom.xml')), encoding: 'utf8' });
    expect(res.status).toBe(2);
  });

  test('fails closed on input it cannot parse', () => {
    expect(run('pre-edit', 'not json').code).toBe(2);
  });

  test('fails closed when python3 is not available', () => {
    const r = run('pre-edit', edit('/x/App.java'), { PATH: '/nonexistent' });
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/python3/);
  });
});

describe('pom-guard Bash check (pre-bash snapshot, post-bash compare)', () => {
  let project;
  let env;
  const bash = { tool_name: 'Bash', session_id: 's1', tool_use_id: 't1', tool_input: { command: 'x' } };

  beforeEach(() => {
    project = path.join(tmp, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'pom.xml'), '<project>v1</project>');
    env = { CLAUDE_PROJECT_DIR: project, TMPDIR: path.join(tmp, 'state') };
    fs.mkdirSync(env.TMPDIR);
  });

  test('passes when the command leaves pom.xml alone', () => {
    expect(run('pre-bash', bash, env).code).toBe(0);
    expect(run('post-bash', bash, env).code).toBe(0);
  });

  test('flags a command that changes pom.xml and tells Claude to revert', () => {
    expect(run('pre-bash', bash, env).code).toBe(0);
    fs.writeFileSync(path.join(project, 'pom.xml'), '<project>v2</project>');
    const r = run('post-bash', bash, env);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/revert/i);
  });

  test('flags a command that deletes pom.xml', () => {
    run('pre-bash', bash, env);
    fs.rmSync(path.join(project, 'pom.xml'));
    expect(run('post-bash', bash, env).code).toBe(2);
  });

  test('ignores a pom.xml change that was already there before the command', () => {
    fs.writeFileSync(path.join(project, 'pom.xml'), '<project>approved CHG edit</project>');
    run('pre-bash', bash, env);
    expect(run('post-bash', bash, env).code).toBe(0);
  });

  test('keeps snapshots per tool call, so parallel commands do not mix', () => {
    const other = { ...bash, tool_use_id: 't2' };
    run('pre-bash', bash, env);
    fs.writeFileSync(path.join(project, 'pom.xml'), '<project>v2</project>');
    run('pre-bash', other, env);
    expect(run('post-bash', other, env).code).toBe(0);
    expect(run('post-bash', bash, env).code).toBe(2);
  });
});

describe('.claude/settings.json wiring', () => {
  const settings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8'));
  const commands = (event, tool) =>
    (settings.hooks[event] || [])
      .filter((m) => new RegExp(`^(${m.matcher})$`).test(tool))
      .flatMap((m) => m.hooks.map((h) => h.command));

  test.each(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])('runs pre-edit before %s', (tool) => {
    expect(commands('PreToolUse', tool).some((c) => /pom-guard\.sh"? pre-edit$/.test(c))).toBe(true);
  });

  test('snapshots before Bash and checks after it', () => {
    expect(commands('PreToolUse', 'Bash').some((c) => /pom-guard\.sh"? pre-bash$/.test(c))).toBe(true);
    expect(commands('PostToolUse', 'Bash').some((c) => /pom-guard\.sh"? post-bash$/.test(c))).toBe(true);
  });
});
