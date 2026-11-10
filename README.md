# Spark

Scheduled, location-anchored micro-meetups for Bengaluru. PWA + Fastify + Postgres/PostGIS.

## Run locally

```bash
docker compose up -d
cd server && npm install && npm run migrate && npm run dev     # API on :3000 (NODE_ENV=development)
cd web && npm install && npm run dev                            # PWA on :5173
```

OTP codes print to the server console when `SMS_DRIVER=console` (default) and `NODE_ENV=development`. `npm run start:dev` runs the API once without file watching. `npm run start` is production-like: it needs `NODE_ENV=production` and real secrets (see below) and otherwise refuses to start.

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
| JWT_SECRET | Session signing. Must be a random value of at least 32 characters in production (the server refuses to start otherwise) |
| TRUST_PROXY | Unset/`false` by default. Behind a reverse proxy set it to the proxy hop COUNT (e.g. `1`) rather than `true`: `true` lets a client spoof `X-Forwarded-For` past the per-IP OTP limit unless your proxy overwrites that header. An address list also works |
| NODE_ENV | Must be `production` when deployed. Unset is treated as production: the server refuses to start with a default/weak `JWT_SECRET`, a non-`msg91` `SMS_DRIVER`, missing MSG91 settings or empty `ADMIN_PHONES`. Only `development`/`test` allow the console SMS driver and the dev OTP endpoint (`GET /api/dev/otp/:phone`); cookies are `Secure` otherwise |
| ADMIN_PHONES | Comma-separated E.164 numbers allowed to use `/admin` (required in production) |
| SMS_DRIVER | `console` (development/test only) or `msg91` (required in production) |
| MSG91_AUTH_KEY, MSG91_TEMPLATE_ID | MSG91 OTP (requires DLT-registered sender and template) |
| VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT | Web push (`npx web-push generate-vapid-keys`) |

## Before launch

- Complete DLT registration for the SMS sender ID and OTP template.
- Verify the MSG91 request shape against their sandbox before switching `SMS_DRIVER=msg91`.
- Set `NODE_ENV=production` (unset counts as production, and the server will refuse to start with default secrets, a non-msg91 SMS driver or missing MSG91 settings). Cookies are then `Secure` and the dev OTP endpoint does not exist.
- Set `JWT_SECRET` to a random value of at least 32 characters.
- Set `ADMIN_PHONES` to the admin phone number(s).
- Generate VAPID keys with `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`.
- Set `TRUST_PROXY` to the proxy hop count (e.g. `1`), not `true`, so the per-IP OTP rate limit uses real client IPs.
- Run Redis 7 or newer.
- Replace the placeholder PWA icons.
- iPhone note: web push works only after the PWA is installed to the Home Screen. The in-app inbox is the guaranteed notification channel.

## Deployment

Build the PWA with `cd web && npm run build` and serve `web/dist` from the same origin as `/api` (the session cookie is `Secure` and `SameSite=Lax`) through a reverse proxy that also falls back to `index.html` for client-side routes. The API does no static hosting.

## Known limitations (beta)

- Hosts describe the exact venue in text; there is no precise map pin yet.
