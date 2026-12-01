#!/usr/bin/env bash
# Claude Code hook: enforce the CLAUDE.md rule "pom.xml dependencies are frozen".
#
# Modes (see .claude/settings.json):
#   pre-edit   PreToolUse  Edit|Write|MultiEdit|NotebookEdit
#              Blocks the call if its target is pom.xml, after resolving
#              symlinks and trailing slashes.
#   pre-bash   PreToolUse  Bash
#              Records a hash of $CLAUDE_PROJECT_DIR/pom.xml for this tool call.
#   post-bash  PostToolUse Bash
#              If the command changed pom.xml, tells Claude to revert it.
#
# Exit 0 = fine. Exit 2 = block (pre) or report to Claude (post).
# Fails closed: if python3 is missing or the input can't be parsed, it exits 2.
# Tests: src/test/javascript/pomGuard.test.js

set -u

mode="${1:-pre-edit}"  # no mode = older settings.json; treat as pre-edit
IFS= read -r -d '' input || true

if ! command -v python3 >/dev/null 2>&1; then
  echo "pom-guard: python3 is required to check edits against pom.xml; blocking to be safe." >&2
  exit 2
fi

HOOK_INPUT="$input" exec python3 -c '
import hashlib, json, os, re, sys, tempfile

MSG = "pom.xml dependencies are frozen. A change needs a CHG ticket."
mode = sys.argv[1]

try:
    data = json.loads(os.environ["HOOK_INPUT"])
    tool_input = data.get("tool_input") or {}
except Exception:
    sys.stderr.write("pom-guard: could not parse hook input; blocking to be safe.\n")
    sys.exit(2)

if mode == "pre-edit":
    target = tool_input.get("file_path") or tool_input.get("notebook_path") or ""
    if not target:
        sys.exit(0)
    target = target.rstrip("/")
    names = {os.path.basename(target), os.path.basename(os.path.realpath(target))}
    if "pom.xml" in names:
        sys.stderr.write(MSG + "\n")
        sys.exit(2)
    sys.exit(0)

if mode in ("pre-bash", "post-bash"):
    pom = os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), "pom.xml")
    try:
        with open(pom, "rb") as f:
            digest = hashlib.sha256(f.read()).hexdigest()
    except FileNotFoundError:
        digest = "absent"
    key = "%s:%s" % (data.get("session_id", ""), data.get("tool_use_id", ""))
    state_dir = os.path.join(tempfile.gettempdir(), "claude-pom-guard")
    snapshot = os.path.join(state_dir, hashlib.sha256(key.encode()).hexdigest())

    if mode == "pre-bash":
        os.makedirs(state_dir, exist_ok=True)
        with open(snapshot, "w") as f:
            f.write(digest)
        sys.exit(0)

    try:
        with open(snapshot) as f:
            before = f.read()
        os.remove(snapshot)
    except FileNotFoundError:
        sys.exit(0)
    if before != digest:
        sys.stderr.write(MSG + " That Bash command changed pom.xml: revert it now"
                         " (restore it to how it was before the command ran).\n")
        sys.exit(2)
    sys.exit(0)

sys.stderr.write("pom-guard: unknown mode %r\n" % mode)
sys.exit(2)
' "$mode"
