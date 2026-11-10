# Spark

Scheduled, location-anchored micro-meetups for Bengaluru. PWA + Fastify + Postgres/PostGIS.

## Run locally

```bash
docker compose up -d
cd server && npm install && npm run migrate && npm run start   # API on :3000
cd web && npm install && npm run dev                            # PWA on :5173
```

OTP codes print to the server console when `SMS_DRIVER=console` (default).

Redis 7 or newer is required (the OTP rate limiter uses `EXPIRE ... NX`); the bundled `docker compose` file already uses Redis 7.

## Tests

```bash
cd server && npm test        # needs docker compose up
cd web && npm test           # unit tests
cd web && npm run e2e        # Playwright happy path
```

The e2e run needs browsers once: `cd web && npx playwright install chromium`. It starts the API (`SMS_DRIVER=console`, dev database, Redis db 2) and the Vite dev server itself, reusing them if already running. If you hit the OTP rate limit while iterating, flush the e2e Redis db: `docker compose exec redis redis-cli -n 2 flushdb`.

## Environment (server)

| Variable | Purpose |
|---|---|
| PORT | API listen port (default `3000`) |
| DATABASE_URL, REDIS_URL | Postgres and Redis (Redis 7+) |
| JWT_SECRET | Session signing. The server has a development default and no startup guard: you MUST set a long random value in production |
| TRUST_PROXY | Unset/`false` by default. Behind a reverse proxy set it to the proxy hop count (e.g. `1`), `true`, or an address list so the per-IP OTP rate limit sees real client IPs |
| NODE_ENV | `production` makes cookies `Secure` and disables the dev OTP endpoint (`GET /api/dev/otp/:phone`) |
| ADMIN_PHONES | Comma-separated E.164 numbers allowed to use `/admin` |
| SMS_DRIVER | `console` (dev) or `msg91` |
| MSG91_AUTH_KEY, MSG91_TEMPLATE_ID | MSG91 OTP (requires DLT-registered sender and template) |
| VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT | Web push (`npx web-push generate-vapid-keys`) |

## Before launch

- Complete DLT registration for the SMS sender ID and OTP template.
- Verify the MSG91 request shape against their sandbox before switching `SMS_DRIVER=msg91`.
- Set `NODE_ENV=production` so cookies are `Secure` and the dev OTP endpoint is disabled.
- Set `JWT_SECRET` to a long random value (there is no startup guard against the development default).
- Set `TRUST_PROXY` to match your reverse proxy so the per-IP OTP rate limit uses real client IPs.
- Run Redis 7 or newer.
- Replace the placeholder PWA icons.
