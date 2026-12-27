# Implementation Plan: LinkPulse V1

Source spec: SPEC.md

Status: approved

## Overview

Build a JSON API that creates short links and redirects, running only on the local machine, using TypeScript, Fastify and PostgreSQL, all run in Docker. Tooling and database come first because they carry the most environment risk. Create, redirect and collision handling follow as separate working slices.

**Scope change, 2026-12-27:** LinkPulse will only run locally. Rate limiting, link takedown and the production image were dropped. Task 9 now removes what had been built for them.

Task details and progress live in `tasks/todo.md`.

## Architecture Decisions

- **Run TypeScript directly in development.** Node strips types natively, so dev uses `node --watch-path=src src/server.ts` with no extra runner. `npm run build` still compiles with `tsc` as a check. This requires erasable-only TypeScript syntax and `.ts` import extensions, rewritten at build time.
- **`app.ts` receives its dependencies** (config, database pool). Tests can then build an app with their own settings.
- **The database enforces uniqueness.** Creation inserts and retries on a unique violation. There is no check-then-insert, which would race.
- **Separate test database.** Tests use `linkpulse_test` in the same PostgreSQL container and refuse to run against any other database, because they truncate tables. Integration test files run one at a time.
- **Migrations are an explicit command**, not run at app startup.
- **The load check is a small Node script**, so no dependency is added.

## Dependency Graph

```
1 Toolchain
├── 2 Config ──── 3 App shell + health ──┐
├── 4 Links table + test database ───────┼── 6 Create ─┬─ 7 Redirect
└── 5 Code + URL rules ──────────────────┘             │
                                                       └─ 8 Collision retry
7, 8 ── 9 Remove public-only parts ── 12 README + acceptance run
```

## Build Order

| Phase | Tasks | Result |
|---|---|---|
| 1. Foundation | 1-4 | Service starts in Docker, reports health, has a schema |
| 2. Core flow | 5-7 | Create a link and follow it |
| 3. Hardening | 8-9 | Collisions handled, public-only parts removed |
| 4. Finish | 12 | README, all success criteria checked |

Tasks 10 and 11 were dropped; the remaining tasks keep their numbers.

## Success Criteria Coverage

| Spec criterion | Task |
|---|---|
| 1 Create, then redirect | 6, 7 |
| 2 Same URL gives two codes | 6, 7 |
| 3 Invalid URLs rejected | 5, 6 |
| 4 Unknown code returns 404 | 7 |
| 5 Reachable only from this machine | 12 |
| 6 Collision retry | 8 |
| 7 Survives restart | 12 |
| 8 Redirect latency | 12 |
| 9 Fresh clone works | 12 |
| 10 All checks pass | Every checkpoint |

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Docker 20.10 (2022) may not run current Node 26 or PostgreSQL 18 images | High | Task 1 proves both before anything else. If one fails, stop and ask: update Docker or pin older images |
| TypeScript 7, Vitest 5 and Biome 2 may not work together as expected | Medium | Task 1 runs lint, typecheck, test and build on a trivial file |
| The unprotected service gets exposed to a network | High | Publish the port on `127.0.0.1` only; check it in task 12 |
| Tests truncate the development database | Medium | Setup refuses any database other than `linkpulse_test` |
| File watching is slow or misses changes on Docker for Mac | Low | Check in task 1; restarting the container is the fallback |

## Open Questions

None.
