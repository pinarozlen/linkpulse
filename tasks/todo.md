# Tasks: LinkPulse V1

Source spec: SPEC.md. Plan: tasks/plan.md.

"Checks pass" means lint, typecheck and tests all succeed, using the commands in SPEC.md. Behavior is built test first.

## Phase 1: Foundation

### - [x] Task 1: Docker toolchain
Node 26 and PostgreSQL 18 running under Compose, with all tooling working on a trivial file.
- Acceptance:
  - [x] App and database containers start on this machine; the database reports healthy
  - [x] Lint, typecheck, test and build commands from SPEC.md all succeed
  - [x] Dependencies are locked; `.env`, `node_modules` and `dist` are ignored
- Verify: run each command through `docker compose run --rm app`
- Depends on: none
- Files: `package.json`, `tsconfig.json`, `biome.json`, `Dockerfile`, `compose.yaml` (plus lockfile and ignore files)
- Size: M

### - [x] Task 2: Validated configuration
- Acceptance:
  - [x] All five variables are parsed, with the defaults in SPEC.md
  - [x] Missing or invalid values fail with a message naming the variable, without printing its value
- Verify: `npm test -- tests/unit/config.test.ts`
- Depends on: 1
- Files: `src/config.ts`, `tests/unit/config.test.ts`, `.env.example`
- Size: S

### - [x] Task 3: App shell with health check
- Acceptance:
  - [x] `/healthz` returns `200` with the database up and `503` with it down
  - [x] Unknown routes and unexpected failures use the shared error shape, with no internal details
  - [x] The server shuts down cleanly on SIGTERM; logs contain no client IPs
- Verify: `npm test -- tests/integration/app.test.ts`; stop the database and curl `/healthz`
- Depends on: 2
- Files: `src/app.ts`, `src/server.ts`, `src/db.ts`, `src/errors.ts`, `tests/integration/app.test.ts`
- Size: M

### - [x] Task 4: Links table and test database
- Acceptance:
  - [x] The migration applies and rolls back cleanly, and matches the spec's data model
  - [x] Constraints reject a malformed code and an over-length URL
  - [x] Test setup migrates `linkpulse_test`, truncates between tests, and refuses any other database
- Verify: migrate up, down, up; `npm test -- tests/integration/schema.test.ts`
- Depends on: 1
- Files: `migrations/*_create-links.sql`, `tests/integration/setup.ts`, `tests/integration/schema.test.ts`, `vitest.config.ts`, `compose.yaml`
- Size: M

### Checkpoint: Foundation
- [x] Checks pass and the build succeeds
- [x] `docker compose up` serves a healthy `/healthz`
- [x] Human review

## Phase 2: Core flow

### - [x] Task 5: Code generation and URL rules
- Acceptance:
  - [x] Codes are always 7 base62 characters from the cryptographic random source
  - [x] Every URL rule in SPEC.md has accepting and rejecting cases, including length before and after normalization
- Verify: `npm test -- tests/unit`
- Depends on: 1
- Files: `src/links/code.ts`, `src/links/url.ts`, `tests/unit/code.test.ts`, `tests/unit/url.test.ts`
- Size: M

### - [x] Task 6: Create a short link
- Acceptance:
  - [x] A valid request returns `201` with the documented body and stores one row; the same URL twice gives two codes
  - [x] Invalid URLs, unknown fields, malformed JSON, wrong content type and oversized bodies return the documented errors and store nothing
- Verify: `npm test -- tests/integration/create-link.test.ts`; create a link with curl
- Depends on: 3, 4, 5
- Files: `src/links/routes.ts`, `src/links/service.ts`, `src/links/repository.ts`, `src/app.ts`, `tests/integration/create-link.test.ts`
- Size: M

### - [x] Task 7: Redirect a short link
- Acceptance:
  - [x] An active code returns `302` with the stored URL and `Cache-Control: no-store`
  - [x] Unknown and malformed codes return `404`; codes are case-sensitive; `/healthz` still works
- Verify: `npm test -- tests/integration/redirect.test.ts`; open a created link in a browser
- Depends on: 6
- Files: `src/links/routes.ts`, `src/links/service.ts`, `src/links/repository.ts`, `tests/integration/redirect.test.ts`
- Size: M

### - [x] Task 13: Accept addresses without a scheme
Added 2026-12-27 at the user's request.
- Acceptance:
  - [x] `google.com` returns a short link that redirects to `https://google.com/`
  - [x] Unsafe schemes, relative paths, credentials and LinkPulse's own host are still rejected
- Verify: `npm test -- tests/unit/url.test.ts tests/integration/redirect.test.ts`
- Depends on: 7
- Files: `src/links/url.ts`, `SPEC.md`, and the two test files above
- Size: S

### Checkpoint: Core flow
- [x] Checks pass
- [x] Create a link with curl, open it in a browser, land on the original page
- [x] Human review

## Phase 3: Public safety

### - [x] Task 8: Collision retry
- Acceptance:
  - [x] A forced collision retries and returns `201`; the existing link is unchanged
  - [x] Five collisions in a row return `500`; other database errors are not retried
- Verify: `npm test -- tests/unit/service.test.ts`
- Depends on: 6
- Files: `src/links/service.ts`, `src/links/repository.ts`, `tests/unit/service.test.ts`, `tests/integration/create-link.test.ts`
- Size: S

### - [ ] Task 9: Rate limit creation
- Acceptance:
  - [ ] The 11th create in a minute returns `429` with `Retry-After` and the shared error shape; redirects are unaffected
  - [ ] Spoofed `X-Forwarded-For` from an untrusted source does not bypass the limit; from a trusted proxy, clients are counted separately
- Verify: `npm test -- tests/integration/rate-limit.test.ts`
- Depends on: 6
- Files: `src/app.ts`, `src/links/routes.ts`, `src/errors.ts`, `tests/integration/rate-limit.test.ts`
- Size: M

### - [ ] Task 10: Disable a link
- Acceptance:
  - [ ] The command disables a link, and the next request for it returns `410`
  - [ ] Unknown or missing codes exit non-zero with a clear message; disabling twice is harmless and keeps the original time
- Verify: `npm test -- tests/integration/disable-link.test.ts`; disable a real link and curl it
- Depends on: 7
- Files: `src/cli/disable-link.ts`, `src/links/service.ts`, `src/links/repository.ts`, `src/links/routes.ts`, `tests/integration/disable-link.test.ts`
- Size: M

### Checkpoint: Public safety
- [ ] Checks pass; coverage of `src/links` is at least 90% of lines and branches
- [ ] Security review of input handling, proxy trust and logging
- [ ] Human review

## Phase 4: Release

### - [ ] Task 11: Production image
- Acceptance:
  - [ ] The image holds compiled code and production dependencies only, and runs as a non-root user
  - [ ] The container serves requests, and can run migrations and the disable command
- Verify: build the image, run it against the Compose database, create and follow a link
- Depends on: 7, 8, 9, 10
- Files: `Dockerfile`, `.dockerignore`, `package.json`
- Size: S

### - [ ] Task 12: README and acceptance run
- Acceptance:
  - [ ] The README covers setup, configuration, API examples, takedown, proxy setting and the single-instance limit
  - [ ] Following it from a clean copy gives a working service; links survive a full restart
  - [ ] With 10,000 links, redirects at 50 requests per second have p95 server latency under 50 ms
- Verify: follow the README in a clean copy; run the load script and record the result
- Depends on: 11
- Files: `README.md`, `scripts/load-check.ts`, `SPEC.md` (add `scripts/` to the structure)
- Size: M

### Checkpoint: Complete
- [ ] All 10 success criteria in SPEC.md verified, with results reported
- [ ] Final human review
