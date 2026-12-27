# LinkPulse

A URL shortener that runs on your own machine. Send it a long URL, get a short link, and open the short link to reach the original page.

Built with TypeScript, Fastify and PostgreSQL. Everything runs in Docker, so you do not need Node or PostgreSQL installed.

> **Local use only.** LinkPulse has no accounts, rate limiting or link takedown. Its port is published on `127.0.0.1`, so short links work only on the computer running it. Do not expose it to a network.

## Setup

You need Docker with Compose, and port 3000 free.

```sh
docker compose run --rm app npm ci
docker compose run --rm app npm run migrate up
docker compose up -d
```

Check that it is running:

```sh
curl http://localhost:3000/healthz
# {"status":"ok"}
```

## Usage

Create a short link:

```sh
curl http://localhost:3000/api/links \
  -H 'content-type: application/json' \
  -d '{"url":"google.com"}'
```

```json
{
  "code": "aZ3kP9x",
  "shortUrl": "http://localhost:3000/aZ3kP9x",
  "url": "https://google.com/",
  "createdAt": "2026-12-27T19:00:00.000Z"
}
```

Open `shortUrl` in a browser on the same computer.

- `https://` is assumed when it is missing. For a site that only supports `http`, include `http://`.
- Shortening the same URL again gives a new code.
- URLs over 2048 characters, URLs containing credentials, other schemes such as `javascript:`, and links back to LinkPulse are rejected.

Errors look like this:

```json
{ "error": { "code": "INVALID_URL", "message": "url must be a web address such as https://example.com" } }
```

The full API contract is in [SPEC.md](SPEC.md).

## Stopping and data

```sh
docker compose down      # Stop. Links are kept.
docker compose down -v   # Stop and permanently delete all links.
```

## Configuration

The defaults work without any configuration. The server reads these environment variables, which `compose.yaml` sets:

| Variable | Purpose | Value in Compose |
|---|---|---|
| `PUBLIC_BASE_URL` | Start of every short link | `http://localhost:3000` |
| `DATABASE_URL` | PostgreSQL connection | The bundled database |
| `PORT` | Port inside the container | Unset, so `3000` |

To change `PUBLIC_BASE_URL`, copy `.env.example` to `.env` and edit it. To use another port on your computer, change the first `3000` under `ports` in `compose.yaml` and set `PUBLIC_BASE_URL` to match.

## Development

The server restarts when files in `src` change.

```sh
docker compose run --rm app npm test
docker compose run --rm app npm run lint
docker compose run --rm app npm run typecheck
docker compose run --rm app npm run build
docker compose run --rm app npm run load-check   # Redirect latency, about 30 seconds
docker compose logs -f app
```

Tests and the load check use a separate `linkpulse_test` database, so your links are not touched. Do not run the two at the same time.

After pulling changes, run `npm ci` and `npm run migrate up` again as in Setup.
