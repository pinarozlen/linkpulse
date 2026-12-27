# Spec: LinkPulse — V1

Status: approved

## Objective

LinkPulse is a public URL shortener. A client sends a long URL to a JSON API and gets back a short link. Anyone who opens the short link is redirected to the original URL.

**Users**
- **Creators:** anyone on the internet calling the API, without an account.
- **Visitors:** anyone who opens a short link.
- **Operator:** the person running the service, who must be able to disable an abusive link.

**User stories**
- As a creator, I send a long URL and get a short link I can share immediately.
- As a visitor, I open a short link and land on the original page.
- As the operator, I can disable a malicious link so that it stops redirecting.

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
  "shortUrl": "https://<PUBLIC_BASE_URL host>/aZ3kP9x",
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
| Disabled code | `410` |

The redirect is `302` rather than `301` so that browsers do not cache it and disabling a link takes effect immediately.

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
| 410 | `LINK_DISABLED` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 429 | `RATE_LIMITED` (with a `Retry-After` header) |
| 500 | `INTERNAL_ERROR` (no internal details) |
| 503 | `UNAVAILABLE` |

## Abuse Protection

- `POST /api/links` is limited to 10 requests per minute per client IP by default, configurable.
- Counters are held in memory, so V1 runs as a **single app instance**.
- Forwarded IP headers are trusted only from the proxies configured in `TRUST_PROXY`.
- The operator disables a link with a command (see Commands). There is no admin HTTP endpoint.
- Client IPs are not stored in the database or written to logs.

## Data Model

Table `links`:

| Column | Type | Notes |
|---|---|---|
| `code` | `text` | Primary key; check constraint `^[0-9A-Za-z]{7}$` |
| `url` | `text` | Not null; at most 2048 characters |
| `created_at` | `timestamptz` | Not null; defaults to `now()` |
| `disabled_at` | `timestamptz` | Null means active |

## Tech Stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 26 (active LTS), run in Docker |
| Language | TypeScript 7, `strict`, ES modules |
| HTTP | Fastify 5 with `@fastify/rate-limit` |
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
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Yes |
| `PORT` | `3000` | No, default `3000` |
| `TRUST_PROXY` | `10.0.0.0/8` | No, default trusts none |
| `CREATE_RATE_LIMIT_PER_MINUTE` | `10` | No, default `10` |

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
Prod image:   docker build --target production -t linkpulse .
Disable link: docker compose run --rm app npm run link:disable -- <code>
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
    service.ts       → Create, resolve and disable logic, including collision retry
    repository.ts    → SQL queries
    code.ts          → Short code generation
    url.ts           → URL validation and normalization
  cli/
    disable-link.ts  → Operator command
migrations/          → SQL migrations
tests/
  unit/              → Pure logic, no database
  integration/       → HTTP requests against the app and a real PostgreSQL
Dockerfile
compose.yaml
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
- Changing the API contract, the code format or the rate limit defaults.
- Deploying, or adding CI or hosting configuration.

**Never**
- Commit secrets or a real `.env` file.
- Fetch a submitted URL from the server.
- Store or log client IPs.
- Skip, delete or weaken a failing test to get a passing run.
- Build anything from Out of Scope.

## Success Criteria

1. Posting a valid URL returns `201` with a 7-character base62 code, and opening `shortUrl` returns `302` to the normalized URL. This includes addresses typed without a scheme, such as `google.com`.
2. Posting the same URL twice returns two different codes, and both redirect.
3. `javascript:`, `data:`, `ftp:`, relative, credential-bearing, own-host and over-length URLs each return `400` and store nothing.
4. An unknown code returns `404`. A code disabled with the operator command returns `410` on the next request.
5. The 11th create request from one IP within a minute returns `429` with `Retry-After`, while redirects keep working. A spoofed `X-Forwarded-For` header from an untrusted source does not bypass the limit.
6. A forced code collision is retried and still returns `201`, without overwriting the existing link.
7. Links survive an app and database restart.
8. With 10,000 stored links, redirects have p95 server latency under 50 ms at 50 requests per second on the development machine.
9. From a fresh clone with only Docker installed, the documented commands bring up a working service.
10. Lint, typecheck, tests, the coverage target and the production image build all pass.

## Out of Scope (Deferred)

- **Click counts and analytics**: a separate capability with its own data and privacy questions.
- **Web UI**: V1 is API only.
- **Accounts, API keys and link ownership**: V1 creation is anonymous.
- **Custom aliases**: need reserved words and anti-squatting rules.
- **Link expiry, editing and self-service deletion**: the last two need ownership first.
- **Automated malicious-URL scanning**: needs a third-party service; V1 relies on rate limiting and operator takedown.
- **Multiple app instances**: need a shared rate limit store.
- **Hosting and deployment automation**: V1 delivers a production image, not a live deployment.

## Open Questions

1. **Domain:** which domain will short links use? This does not block development, since `PUBLIC_BASE_URL` is configurable.
2. **Hosting:** where will it run? This determines the `TRUST_PROXY` value and any deployment spec.
3. **Malicious URLs:** are rate limiting and manual takedown enough for the public launch, or is automated scanning required first?
