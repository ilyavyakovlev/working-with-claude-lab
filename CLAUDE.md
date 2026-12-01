# CLAUDE.md

- Spring Boot 3.2 / Java 17 read-only JSON API (`/api/*`) over PostgreSQL via plain Spring JDBC; vanilla-JS page in `src/main/resources/static/`.
- Run: `SPRING_PROFILES_ACTIVE=demo ./mvnw spring-boot:run` (H2, no Docker). Test: `./mvnw test` and `npm test`.
- SQL must work on PostgreSQL and H2; add Flyway migrations as `V3__…`. "Today" is pinned to 2026-09-21: inject the `Clock`.
- New element ids go in `REGISTERED_IDS` in `src/test/javascript/setup/loadApp.js`, or `harness.test.js` fails.
- Specs live in `docs/tickets/TODO-NNN.md` (Story, `AC-n`, Fences, Open questions, Definition of done). The spec wins over chat.
- Plan before code: name the files to touch and map every AC to the tests that prove it.
- Never decide an open question yourself: ask, then record the answer in the spec as an AC before re-planning.
- Tests first: write failing tests per AC (cite the AC id), then implement to green.
- Rewrite tests that documented old behaviour; never delete them.
- Done: report both test counts and status against each AC, then restart the app at http://localhost:8080.
- pom.xml dependencies are frozen. Any change needs a CHG ticket.
