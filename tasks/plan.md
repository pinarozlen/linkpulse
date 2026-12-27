# Implementation Plan: LinkPulse V1

Source spec: SPEC.md

Status: approved

## Overview

Build a public JSON API that creates short links and redirects visitors, using TypeScript, Fastify and PostgreSQL, all run in Docker. Tooling and database come first because they carry the most environment risk. Create, redirect, rate limiting and takedown follow as separate working slices.

Task details and progress live in `tasks/todo.md`.

## Architecture Decisions

- **Run TypeScript directly in development.** Node strips types natively, so dev uses `node --watch src/server.ts` with no extra runner. The production image runs `tsc` output. This requires erasable-only TypeScript syntax and `.ts` import extensions, rewritten at build time.
- **`app.ts` receives its dependencies** (config, database pool). Tests can then build an app with their own settings, such as a low rate limit.
- **The database enforces uniqueness.** Creation inserts and retries on a unique violation. There is no check-then-insert, which would race.
- **Separate test database.** Tests use `linkpulse_test` in the same PostgreSQL container and refuse to run against any other database, because they truncate tables. Integration test files run one at a time.
- **Migrations are an explicit command**, not run at app startup.
- **The load check is a small Node script**, so no dependency is added.

## Dependency Graph

```
1 Toolchain
├── 2 Config ──── 3 App shell + health ──┐
├── 4 Links table + test database ───────┼── 6 Create ─┬─ 7 Redirect ── 10 Disable
└── 5 Code + URL rules ──────────────────┘             ├─ 8 Collision retry
                                                       └─ 9 Rate limit
7-10 ── 11 Production image ── 12 README + acceptance run
```

## Build Order

| Phase | Tasks | Result |
|---|---|---|
| 1. Foundation | 1-4 | Service starts in Docker, reports health, has a schema |
| 2. Core flow | 5-7 | Create a link and follow it |
| 3. Public safety | 8-10 | Collisions, rate limiting and takedown handled |
| 4. Release | 11-12 | Production image, README, all success criteria checked |

After task 1, tasks 2, 4 and 5 are independent. After task 6, so are 7, 8 and 9, but they share `app.ts` and the `links/` files, so building them in sequence is simpler.

## Success Criteria Coverage

| Spec criterion | Task |
|---|---|
| 1 Create, then redirect | 6, 7 |
| 2 Same URL gives two codes | 6, 7 |
| 3 Invalid URLs rejected | 5, 6 |
| 4 Unknown 404, disabled 410 | 7, 10 |
| 5 Rate limit, no spoofing | 9 |
| 6 Collision retry | 8 |
| 7 Survives restart | 12 |
| 8 Redirect latency | 12 |
| 9 Fresh clone works | 12 |
| 10 All checks pass | Every checkpoint, 11 |

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Docker 20.10 (2022) may not run current Node 26 or PostgreSQL 18 images | High | Task 1 proves both before anything else. If one fails, stop and ask: update Docker or pin older images |
| TypeScript 7, Vitest 5 and Biome 2 may not work together as expected | Medium | Task 1 runs lint, typecheck, test and build on a trivial file |
| Wrong proxy setting lets clients bypass the limit, or puts everyone in one bucket | High | Trust no proxy by default; test spoofed headers; document the setting |
| Tests truncate the development database | Medium | Setup refuses any database other than `linkpulse_test` |
| File watching is slow or misses changes on Docker for Mac | Low | Check in task 1; restarting the container is the fallback |

## Open Questions

1. **Git:** the project is not a repository yet. Proposed: run `git init` in task 1 and make one local commit per task, with no remote and no pushing. Needs approval.
2. **Domain, hosting and URL scanning** remain open in the spec. None blocks these tasks.
