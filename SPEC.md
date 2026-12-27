# Spec: LinkPulse — V1

Status: approved

## Objective

LinkPulse is a URL shortener that runs only on the developer's own machine. A JSON API accepts a long URL and returns a short link. Opening the short link in a browser on the same machine redirects to the original URL.

**User:** one person, the developer running it. There are no other users and nothing is reachable from the network.

**User stories**
- As the user, I send a long URL and get a short link.
- As the user, I open a short link and land on the original page.

## API Contract

### `POST /api/links`

Request (`Content-Type: application/json`):

```json
{ "url": "https://example.com/a/long/path?x=1" }
```

Response `201 Created`:

```json
{
  "code": "aZ3kP9x",
  "shortUrl": "http://localhost:3000/aZ3kP9x",
  "url": "https://example.com/a/long/path?x=1",
  "createdAt": "2026-12-27T19:00:00.000Z"
}
```

Rules:
- `url` must be an `http` or `https` web address of at most 2048 characters.
- If the scheme is missing, `https://` is assumed: `google.com` becomes `https://google.com/`. This needs a dot in the host, so `hello` and `localhost:3000` are rejected without a scheme.
- URLs with embedded credentials (`https://user:pass@host`) are rejected.
- URLs pointing at LinkPulse's own host are rejected, to prevent redirect loops.
- Unknown body fields are rejected. The body limit is 8 KiB.
- The URL is stored and returned in the normalized form produced by the WHATWG `URL` parser. The length limit applies both before and after normalization.
- Every request creates a new code, even for a URL that was shortened before.
- Codes are 7 random base62 characters (`0-9A-Za-z`), case-sensitive, from a cryptographic random source. On a collision, generate a new code, up to 5 attempts, then return `500`.
- LinkPulse never fetches the submitted URL.

### `GET /:code`

| Case | Response |
|---|---|
| Active code | `302` with `Location: <url>` and `Cache-Control: no-store` |
| Unknown or malformed code | `404` |

The redirect is `302` rather than `301` so that browsers do not cache it. A cached redirect would outlive a database reset during development.

### `GET /healthz`

`200` when the database is reachable, otherwise `503`.

### Errors

Every error uses one shape:

```json
{ "error": { "code": "INVALID_URL", "message": "url must be a web address such as https://example.com" } }
```

| Status | `code` |
|---|---|
| 400 | `INVALID_REQUEST`, `INVALID_URL` |
| 404 | `NOT_FOUND` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 500 | `INTERNAL_ERROR` (no internal details) |
| 503 | `UNAVAILABLE` |

## Local Only

- The app port is published on `127.0.0.1` only, so other machines cannot connect. The database port is not published.
- There is no rate limiting, proxy support, link takedown or authentication, because nobody else can reach the service.
- Input validation stays: it keeps bad data out and prevents redirect loops.
- Exposing LinkPulse to a network needs a new spec that brings back the deferred protections first.

## Data Model

Table `links`:

| Column | Type | Notes |
|---|---|---|
| `code` | `text` | Primary key; check constraint `^[0-9A-Za-z]{7}$` |
| `url` | `text` | Not null; at most 2048 characters |
| `created_at` | `timestamptz` | Not null; defaults to `now()` |

## Tech Stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 26 (active LTS), run in Docker |
| Language | TypeScript 7, `strict`, ES modules |
| HTTP | Fastify 5 |
| Validation | Zod 4 |
| Database | PostgreSQL 18 through `pg`, with hand-written parameterized SQL |
| Migrations | `node-pg-migrate`, SQL files |
| Tests | Vitest 5 |
| Lint and format | Biome 2 |

Node runs in Docker because the development machine is on macOS 12, and Node 24 and 26 require macOS 13.5 or later. Only Docker is needed on the host.

**Configuration** (environment variables, validated at startup; the app exits if any are invalid):

| Variable | Example | Required |
|---|---|---|
| `DATABASE_URL` | `postgres://linkpulse:...@db:5432/linkpulse` | Yes |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Yes; Compose supplies this default |
| `PORT` | `3000` | No, default `3000` |

## Commands

```
Install:      docker compose run --rm app npm ci
Dev:          docker compose up
Migrate:      docker compose run --rm app npm run migrate up
Test:         docker compose run --rm app npm test
Coverage:     docker compose run --rm app npm test -- --coverage
Lint:         docker compose run --rm app npm run lint
Lint fix:     docker compose run --rm app npm run lint -- --write
Typecheck:    docker compose run --rm app npm run typecheck
Build:        docker compose run --rm app npm run build
Load check:   docker compose run --rm app npm run load-check
```

## Project Structure

```
src/
  server.ts          → Entry point: load config, connect, listen, shut down cleanly
  app.ts             → Builds the Fastify app; used by server.ts and the tests
  config.ts          → Environment parsing and validation
  errors.ts          → Error codes and the shared error response
  db.ts              → PostgreSQL pool
  links/
    routes.ts        → HTTP handlers
    service.ts       → Create and resolve logic, including collision retry
    repository.ts    → SQL queries
    code.ts          → Short code generation
    url.ts           → URL validation and normalization
migrations/          → SQL migrations
scripts/
  load-check.ts      → Redirect latency check
tests/
  unit/              → Pure logic, no database
  integration/       → HTTP requests against the app and a real PostgreSQL
Dockerfile
compose.yaml
README.md
SPEC.md
```

## Code Style

```ts
import { randomInt } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 7;

/** Generates an unpredictable short code. Uniqueness is enforced by the database. */
export function generateCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}
```

- Biome formatting: 2 spaces, single quotes, semicolons, 100-character lines.
- Files are `kebab-case`, functions and variables `camelCase`, types `PascalCase`, constants `UPPER_SNAKE_CASE`, database columns `snake_case`.
- Named exports only. No `any`. Relative imports include the file extension.
- Handlers stay thin: parse, call the service, map the result to a response. SQL lives only in `repository.ts`.
- Comments explain why, not what.

## Testing Strategy

- **Unit (`tests/unit`)**: code generation, URL validation, config parsing, and collision retry using a stub repository.
- **Integration (`tests/integration`)**: every endpoint and every error code, using Fastify's `inject` against a real PostgreSQL test database. The database is not mocked here.
- **Coverage**: at least 90% of lines and branches in `src/links`; no target elsewhere.
- Each behavior starts with a failing test. Each bug fix includes a regression test.
- Tests are independent: tables are truncated between tests, and no test needs the internet.

## Boundaries

**Always**
- Run lint, typecheck and tests before each commit.
- Validate all external input at the HTTP or config boundary.
- Use parameterized SQL.
- Update this spec before implementing a changed decision.

**Ask first**
- Adding a dependency not listed in Tech Stack.
- Changing the database schema after the first migration is merged.
- Changing the API contract or the code format.
- Making the service reachable from outside this machine, deploying it, or adding CI.

**Never**
- Commit secrets or a real `.env` file.
- Fetch a submitted URL from the server.
- Publish a container port on anything other than `127.0.0.1`.
- Skip, delete or weaken a failing test to get a passing run.
- Build anything from Out of Scope.

## Success Criteria

1. Posting a valid URL returns `201` with a 7-character base62 code, and opening `shortUrl` returns `302` to the normalized URL. This includes addresses typed without a scheme, such as `google.com`.
2. Posting the same URL twice returns two different codes, and both redirect.
3. `javascript:`, `data:`, `ftp:`, relative, credential-bearing, own-host and over-length URLs each return `400` and store nothing.
4. An unknown code returns `404`.
5. The app answers on `127.0.0.1:3000` and refuses connections on the machine's network address.
6. A forced code collision is retried and still returns `201`, without overwriting the existing link.
7. Links survive an app and database restart.
8. With 10,000 stored links, redirects have p95 server latency under 50 ms at 50 requests per second on the development machine.
9. From a fresh clone with only Docker installed, the documented commands bring up a working service.
10. Lint, typecheck, tests, the coverage target and the build all pass.

## Out of Scope (Deferred)

- **Click counts and analytics**: a separate capability with its own data and privacy questions.
- **Web UI**: V1 is API only.
- **Accounts, API keys and link ownership**: there is only one user.
- **Custom aliases**: need reserved words and anti-squatting rules.
- **Link expiry, editing and self-service deletion**: the last two need ownership first.
- **Public hosting**: would first need rate limiting, trusted proxy settings, link takedown, malicious-URL scanning, a production image and a domain.

## Open Questions

None.
