---
name: definition-of-done
description: Run when a ticket's work looks finished, before saying "done". Checks the project-wide and ticket-specific definition of done and reports status against every AC.
---

# Definition of done

Invoke with `/definition-of-done TODO-NNN`. If no ticket id is given, infer it
from the branch name or the conversation; if still unclear, ask.

## Preconditions

- The spec exists at `docs/tickets/TODO-NNN.md`. If not, stop and say so.
- Every open question in the spec has been answered and recorded as an AC.
  If any is still open, stop: the work is not done, and the question goes to
  the user. Never answer it yourself.

## Steps

1. Read `docs/tickets/TODO-NNN.md`. List every `AC-n` and every bullet under
   `## Definition of done`.
2. Run the test suites by following `.claude/skills/release-check/SKILL.md`
   (both counts, baseline comparison, baseline update if tests were added).
3. For each `AC-n`, name the test(s) that prove it (they cite the AC id) and
   whether they passed. An AC with no citing test is **NOT MET**.
4. Check the project-wide rules from `CLAUDE.md` that apply to the change:
   - New element ids are in `REGISTERED_IDS` in
     `src/test/javascript/setup/loadApp.js`.
   - Tests that documented old behaviour were rewritten, not deleted
     (`git diff main --stat -- src/test` shows no deleted test files, and no
     test count went down).
   - `pom.xml` is unchanged (`git diff main -- pom.xml` is empty).
   - New SQL migrations are named `V3__…` or later.
5. Work through each ticket-specific DoD bullet. Do the ones that are local
   (e.g. a `curl` against the running app) and capture the evidence. For any
   bullet that is outward-facing (opening a PR, pushing, posting), do **not**
   do it: list it as PENDING and ask the user for the go-ahead.
6. Restart the app:
   - Stop whatever is listening on port 8080.
   - Start `SPRING_PROFILES_ACTIVE=demo ./mvnw spring-boot:run` in the
     background.
   - Wait until `curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/`
     returns `200`, then run any `curl` the ticket's DoD asks for.
7. Report using the output format.

## Constraints

- Never edit, skip or delete a test to make the check pass.
- Never mark an item MET without evidence from this run (test output, diff,
  or `curl` response). If something could not be checked, mark it UNVERIFIED
  and say why.
- Do not fix problems from inside this skill; report them. Fixing is a
  separate step.

## Output format

```
Definition of done: TODO-NNN
  Tests
    Java:  <n> run, <f> failures, <e> errors   (baseline <b>)  PASS|FAIL
    Jest:  <n> passed, <t> total               (baseline <b>)  PASS|FAIL
  Acceptance criteria
    AC-1  MET|NOT MET|UNVERIFIED  <test name(s) or reason>
    ...
  Project rules
    Element ids registered      MET|N/A|NOT MET
    Old tests rewritten         MET|N/A|NOT MET
    pom.xml unchanged           MET|NOT MET
    Migration naming            MET|N/A|NOT MET
  Ticket DoD
    <bullet>                    MET|PENDING|NOT MET  <evidence>
  App: running at http://localhost:8080 | NOT RUNNING (<reason>)
  Verdict: DONE | NOT DONE
  Needs your go-ahead: <outward-facing items, or "none">
```
