# FolioVerse — Production Deployment Guide
### Neon (PostgreSQL) + Redis + Render (Django REST API) + Vercel & Cloudflare Workers (React SPA)

**Document Version:** 3.0.0  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

This guide covers full production deployment of FolioVerse across the multi-cloud stack:
- **Primary & Optional Replica DB:** [Neon](https://neon.tech/) Serverless PostgreSQL 16 (with connection pooling)
- **In-Memory Cache & Task Broker:** [Upstash Redis](https://upstash.com/) or Render Redis (`redis://` / `rediss://`)
- **Backend API:** [Render](https://render.com/) Web Service (`render.yaml`, Gunicorn 2 workers x 4 threads)
- **Primary Frontend SPA:** [Vercel](https://vercel.com/) (`https://folio-verse-three.vercel.app`)
- **Edge Static Assets Mirror:** [Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/) (`https://folioverse.bipronathsaha.workers.dev`)
- **CI/CD Security:** GitHub Actions (`.github/workflows/security-audit.yml`) running `pip-audit`, `bandit`, `manage.py check --deploy`, and `npm audit --audit-level=high`

---

## Step 1: Provision Neon Serverless PostgreSQL

1. Create a PostgreSQL 16 project at [neon.tech](https://neon.tech/) (e.g., `folioverse-db`).
2. Copy the **Pooled** connection string (`?sslmode=require`) for `DATABASE_URL`.
3. Optionally create a Neon **Read Replica** compute endpoint and copy its pooled connection string for `DATABASE_REPLICA_URL` to route `Book` catalog reads away from primary writes via `PrimaryReplicaRouter`.

---

## Step 2: Provision Redis (Upstash or Render Redis)

1. Provision a Redis instance on [upstash.com](https://upstash.com/) or Render Redis.
2. Copy a valid URL starting with `redis://` or `rediss://` (note: Render UI sometimes wraps copy commands in CLI flags — paste **only the URL** itself).
3. Verify `REDIS_URL` is configured in production so multi-worker rate limiting, taxonomy/sitemap caching, and Redis Lua inventory locks operate cleanly across Gunicorn workers instead of falling back to per-worker `LocMemCache`.

---

## Step 3: Deploy Django Backend on Render

`render.yaml` pre-configures the production service settings:

1. Connect `https://github.com/BipronathSaha12/FolioVerse.git` as a Render Web Service:
   - **Name:** `folioverse-api`
   - **Branch:** `main`
   - **Root Directory:** `backend` *(Critical)*
   - **Runtime:** `Python 3`
   - **Build Command:** `bash build.sh` *(installs deps, runs `collectstatic`, applies migrations including `0002_merge_seller_demo_to_store_admin` & `0010` trigram/order indexes, runs `create_demo_accounts` and `seed_bookstore --target 2000`)*
   - **Start Command:**
     ```bash
     gunicorn folioverse_api.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --threads 4 --timeout 90 --preload
     ```
     *(Preloads Django and gives Gunicorn 90s headroom with 2 workers and 4 threads to avoid single-worker stalls during serverless DB cold starts.)*

2. **Environment Variables:**

   | Key | Value | Notes |
   | :--- | :--- | :--- |
   | `PYTHON_VERSION` | `3.11.7` | Runtime version |
   | `DEBUG` | `False` | Mandatory in production |
   | `SECRET_KEY` | *(64-char random string)* | Required when `DEBUG=False` |
   | `ALLOWED_HOSTS` | `.onrender.com,localhost,127.0.0.1` | Host header allowlist |
   | `CORS_ALLOWED_ORIGINS` | `https://folio-verse-three.vercel.app,https://folioverse.bipronathsaha.workers.dev,https://folioverse.pages.dev` | Preserved automatically in `settings.py` via `PRIMARY_PRODUCTION_ORIGINS` |
   | `SECURE_SSL_REDIRECT` | `True` | Enforces HTTPS in production |
   | `SECURE_HSTS_SECONDS` | `31536000` | 1-year HSTS preload header |
   | `AUTH_TOKEN_TTL_DAYS` | `7` | Server-side DRF token expiration |
   | `DATABASE_URL` | *(Neon pooled primary URI)* | Primary write DB |
   | `DATABASE_REPLICA_URL` | *(Optional Neon read replica URI)* | Read-only `Book` catalog reads |
   | `REDIS_URL` | *(Valid `redis://` or `rediss://` URI)* | Shared throttle/cache & Lua stock engine |

3. **Optional Celery Worker (Stale Unpaid MFS Auto-Expiration):**
   - Run a background worker + beat process when scaling asynchronously (`celery -A folioverse_api worker -B --loglevel=info`) to execute `books.tasks.expire_stale_unpaid_mfs_orders` every 10 minutes.
4. **Verify Health & Sitemap:**
   - `GET https://folioverse-api.onrender.com/api/health/` returns HTTP `200 OK` (`database: connected`, `cache: connected`).
   - `GET https://folioverse-api.onrender.com/sitemap.xml` returns dynamic XML book URLs.

---

## Step 4: Provision Store Admin & Test Accounts (CLI / Render Shell)

`build.sh` already executes:
```bash
python manage.py create_demo_accounts
python manage.py seed_bookstore --target 2000
```
To re-run manually in Render Shell:
- Provisions `admin` (Administrator), `seller_demo` (Store Manager / Admin, unified `role='admin'`, `is_staff=True`), and `buyer_demo` (Buyer), assigning catalog books to `seller_demo`.
- Public storefront forms do **not** expose test credentials or 1-click admin logins. Only Store Admin-authenticated requests (or `DEBUG=True`) can trigger `POST /api/seed-database/`.

---

## Step 5A: Deploy React Frontend on Vercel (Primary Storefront)

1. Import `FolioVerse` in [vercel.com](https://vercel.com/):
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. Configure environment variable:
   - `VITE_API_BASE_URL=https://folioverse-api.onrender.com/api`
3. `frontend/vercel.json` automatically configures:
   - `/sitemap-books.xml` $\rightarrow$ `https://folioverse-api.onrender.com/sitemap.xml`
   - `/(.*)` $\rightarrow$ `/index.html` (React Router v7 SPA deep-link rewrites)

---

## Step 5B: Deploy Static Build to Cloudflare Workers (`wrangler.jsonc`)

FolioVerse supports zero-domain testing deployment via **Cloudflare Workers Static Assets** (`frontend/wrangler.jsonc`):

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "folioverse",
  "compatibility_date": "2026-12-17",
  "observability": { "enabled": true },
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

Deploy from `frontend/`:
```bash
cd frontend
npm install
npm run build
npx wrangler deploy
```
*(Uses `not_found_handling: "single-page-application"` rather than legacy `_redirects` rules so deep links resolve without redirect loops.)* Live at `https://folioverse.bipronathsaha.workers.dev`.

---

## Step 6: Post-Deployment Verification Checklist

1. [ ] Open `https://folio-verse-three.vercel.app/` (and `https://folioverse.bipronathsaha.workers.dev/`) — verify Booklab white/burnt-orange storefront, unified tab favicon + navbar logo (`/favicon.svg?v=2`), and crisp light Toast cards.
2. [ ] Check cold-start recovery — `services/api.js` tolerates up to 60s wait with 2 automatic `GET` retries when Render/Neon wake from idle sleep.
3. [ ] Test SEO & deep linking — inspect `<SeoHead />` JSON-LD on `/` and `/books/1`, confirm `noindex` on `/cart` & `/checkout`, and verify `https://folio-verse-three.vercel.app/sitemap-books.xml` returns HTTP `200 OK` XML.
4. [ ] Verify Single-Vendor Access Control — sign up as a new customer via **Create Account**, confirm only **Buyer Dashboard** appears (no **Add Book** button and `403 Forbidden` on `POST /api/books/`).
5. [ ] Verify Store Operations Dashboard — sign in as Store Admin (`admin` or `seller_demo`), open **Store Dashboard** (`/dashboard/admin` or `/dashboard/seller`), verify the pending Send Money count badge and `Send Money Verification Queue` (`01305491964`).
6. [ ] Complete end-to-end MFS checkout — place a bKash/Nagad/Rocket order, submit sender mobile + unique `TrxID`, then approve (moves to `paid` + `processing`) or reject (`cancelled` + restores stock).
