# Deploy (Node.js)

Requires Node 18+ and a Postgres database (your existing Neon DB works as-is).

## 1. Setup
```bash
npm ci --omit=dev
cp .env.example .env      # set DATABASE_URL and HTTPS_ONLY=true for HTTPS
npm run db:init           # only needed for a NEW empty database (safe to re-run)
npm start                 # http://localhost:3000
```

## 2a. VPS with PM2 + nginx
```bash
npm i -g pm2
pm2 start ecosystem.config.js && pm2 save && pm2 startup
# nginx: use nginx.conf.example, then: sudo certbot --nginx -d yourdomain.com
```

## 2b. Docker
Set `POSTGRES_PASSWORD` in `.env` to a long random URL-safe value before starting.
Do not commit `.env`.
```bash
docker compose up -d --build
docker compose exec app npm run db:init
```

## 2c. Coolify
- Connect the Git repository and select Docker Compose as the build method.
- Set `POSTGRES_PASSWORD` as a long random URL-safe secret in the Coolify project environment.
- Expose the app service on port `3000`, configure its HTTPS domain, and keep the `pgdata` volume persistent.
- Run `npm run db:init` once in the app container for a new database.

## 2d. Render / Railway / Fly / any Node host
- Build: `npm ci --omit=dev`   Start: `npm start`
- Env: `DATABASE_URL`, `HTTPS_ONLY=true`  (PORT is set by the platform)

## Notes
- Health check: `GET /healthz`
- Change the initial admin password in Admin → Settings → Security before public launch (writes are blocked until you do).
- OG/meta tags in the HTML still point to `https://macgunjon.vercel.app`. When your real domain is live:
  `grep -rl "macgunjon.vercel.app" public | xargs sed -i 's#https://macgunjon.vercel.app#https://YOURDOMAIN#g'`
