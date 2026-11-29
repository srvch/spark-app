# Hosting the Spark API on Render

This puts the API, Postgres (with PostGIS) and Redis on Render, so the app works without your Mac running.

## What it costs
- **API (Starter):** about $7/month, always on. The free tier sleeps after idle time, which makes the first request slow.
- **Postgres (Free):** free, but Render deletes free databases after 30 days. Upgrade it before a longer demo.
- **Redis (Free):** free.

## One-time setup
1. Push this repository to GitHub (`srvch/spark-app`).
2. In Render, choose **New > Blueprint**, pick the repository and the `render.yaml` at its root, then apply it. Render creates the API, Redis and database.
3. Wait for the first deploy to finish. The container runs the database migrations before it starts the API.
4. Open the API's settings and copy its public address, for example `https://spark-api.onrender.com`.
5. Under **Environment**, set `PUBLIC_ORIGIN` to that address, then redeploy.
6. Check it works: open `https://spark-api.onrender.com/api/health`. It should return `{"ok":true}`.

## Pointing the app at the hosted API
The app reads its API address when it is built. Build it with the hosted address:

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://spark-api.onrender.com/api npx expo run:ios --device <your-iphone-id>
```

Use the same variable for any build you share.

## Demo sign-in (development mode)
The blueprint runs the API in development mode, so:
- Sign-in codes are printed to the Render logs (**Logs** tab). Find the line `[sms] OTP for +91...`.
- **Continue as guest** works.

**Important:** in development mode, anyone who can reach the API can request a code for any phone number and see it in the logs. That's fine for a private demo with people you trust. Don't share the link publicly. Before a public launch, switch to real SMS (MSG91) and set `NODE_ENV=production`.

## Updating
Every push to the repository's main branch redeploys the API.
