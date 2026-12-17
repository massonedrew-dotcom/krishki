# infra

Docker Compose stack: `api` (FastAPI), `db` (PostgreSQL 16), `caddy` (TLS + reverse proxy).

1. Copy `.env.example` to `.env` in the repo root and fill in values (never commit it).
2. Validate: `docker compose --env-file .env -f infra/docker-compose.yml config`.
3. Local dev: `docker compose --env-file .env -f infra/docker-compose.yml -f infra/docker-compose.override.yml up --build db api`
   (the override file publishes the db on `127.0.0.1:5432` only).
4. Run the web app on the host (`pnpm dev`, port 3000); Caddy proxies to `WEB_UPSTREAM`
   (default `host.docker.internal:3000`). In production start the standalone server with
   `HOSTNAME=127.0.0.1` so port 3000 is never reachable from outside, and open only 22/80/443
   in the firewall (`ufw default deny incoming; ufw allow 22,80,443/tcp`). Otherwise Caddy, its
   headers and the client-IP check can be bypassed.
5. Start Caddy with `... up caddy`; it serves `https://$SITE_DOMAIN` (`localhost` uses Caddy's local CA).
6. Public API surface is only `/api/healthz`; any other `/api/*` returns 404. Web reaches the API server-to-server.
7. Production: use `-f infra/docker-compose.yml` only (no override, db unpublished).
8. Apply migrations as the schema owner (the API itself runs as the data-only `APP_DB_USER`):
   `docker compose --env-file .env -f infra/docker-compose.yml run --rm api sh -c 'DATABASE_URL="$MIGRATIONS_DATABASE_URL" alembic upgrade head'`.
   The `APP_DB_USER` role is created by `infra/db/init/01-app-role.sh` only when the db volume is new;
   on an existing volume run that script once by hand.
9. Without Docker: `cd apps/api && uv sync && uv run uvicorn app.main:app --reload`.
10. Backups: nightly `pg_dump` from cron on the host, kept off the server, e.g.
    `docker compose --env-file .env -f infra/docker-compose.yml exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > /backup/krishki-$(date +%F).dump`.
11. The cPanel static site (no API) gets its headers from `infra/cpanel/.htaccess`, copied by `deploy-cpanel.yml`.
