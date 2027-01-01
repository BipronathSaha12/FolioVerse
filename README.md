# FolioVerse — Single-Vendor Digital Bookshop & REST API

[![Django](https://img.shields.io/badge/Django-5.x-092E20?style=for-the-badge&logo=django&logoColor=white)](https://www.djangoproject.com/)
[![Django REST Framework](https://img.shields.io/badge/DRF-3.15%2B-A30000?style=for-the-badge&logo=django&logoColor=white)](https://www.django-rest-framework.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-Lua_Inventory-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![React Router](https://img.shields.io/badge/React_Router-v7-CA4245?style=for-the-badge&logo=react-router&logoColor=white)](https://reactrouter.com/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Tests Passing](https://img.shields.io/badge/Tests-60%2F60%20Passing-success?style=for-the-badge&logo=python&logoColor=white)](https://github.com/BipronathSaha12/FolioVerse)
[![WCAG AA](https://img.shields.io/badge/UI-Booklab_WCAG_AA-b93f0a?style=for-the-badge)](#booklab-ui-wcag-aa--technical-seo)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg?style=for-the-badge&logo=apache)](https://opensource.org/licenses/Apache-2.0)

A full-stack, single-vendor Digital Bookshop and REST API engineered with **Django REST Framework (DRF)**, **PostgreSQL 16 (Neon)**, **Redis**, **Celery**, **React 19**, **React Router v7**, **Vite 8**, and **Tailwind CSS v4**.

- **Live Storefront (Vercel):** `https://folio-verse-three.vercel.app`
- **Live Edge Static Mirror (Cloudflare Workers):** `https://folioverse.bipronathsaha.workers.dev`
- **Live Backend API (Render):** `https://folioverse-api.onrender.com/api`

---

## Key Capabilities & Recent Architectural Evolution

- **Single-Vendor Store Operations Model:** Seller and Store Administrator privileges are merged into a unified **Store Operations (`admin`)** role (`is_staff=True`, `UserProfile.Role.ADMIN`). Both `/dashboard/admin` and `/dashboard/seller` load the unified **Store Operations Dashboard**, while public sign-up (`POST /api/register/`) strictly provisions **Buyer (`buyer`)** customer accounts.
- **Booklab Editorial Storefront & WCAG AA Contrast:** Pure white `#ffffff` reading canvas, burnt-orange `#b93f0a` two-tier navigation bar and category chrome ($\ge 4.5\text{:1}$ WCAG AA text contrast), charcoal `#111111` primary CTAs, warm `#fff5ef` hover states with zero grey hover washouts, left `CategorySidebar` + `FilterBar` with Grid/List switcher, crisp light `Toast` cards, and a unified burnt-orange open-book logo matching the multi-size `favicon.ico` & `favicon.svg`.
- **Technical SEO & Search Indexing:** Dynamic per-route `<SeoHead />` tags (`<title>`, `<meta name="description">`, canonical URLs, `noindex` on `/cart`, `/checkout`, and `/dashboard/*`), Open Graph + Twitter metadata, Schema.org JSON-LD (`BookStore`, `WebSite`, `CollectionPage`, `ItemList`, `Book`+`Offer`, `BreadcrumbList`), `robots.txt`, static `sitemap.xml`, and Django-cached `/sitemap.xml` proxied at Vercel `/sitemap-books.xml`.
- **Read/Write Splitting & Concurrency-Safe Inventory:** `PrimaryReplicaRouter` routes `Book` catalog browsing to `'replica'` (when `DATABASE_REPLICA_URL` is configured) while keeping authentication tokens and orders on `'default'`. Pooled Redis Lua reservations paired with sorted `Book.objects.select_for_update()` row locks eliminate overselling, backed by Celery auto-expiration of stale unpaid MFS orders (`20 min` TTL).
- **Hardened Manual Send Money MFS Checkout (`01305491964`):** Supports **bKash**, **Nagad**, **Rocket**, and **Cash on Delivery (COD)** via HMAC-signed `payment_token` checkout sessions, duplicate `TrxID` checks, `PENDING_VERIFICATION` double-submit locking, Admin approval/rejection with automatic stock restoration, and lightweight navbar polling (`/api/orders/pending-count/`).
- **4-Layer Defense-in-Depth Security:** Strictly origin-locked CORS (`PRIMARY_PRODUCTION_ORIGINS` always preserved in production), `SecurityHeadersMiddleware` (`script-src 'self'`, HSTS, `X-Frame-Options: DENY`), expiring DRF tokens with login rotation (`AUTH_TOKEN_TTL_DAYS=7`), composite IP+Username throttling (`5/minute`), HTML tag sanitization, SSRF URL validation, and `0` high/critical npm/Python audit alerts.

---

## Table of Contents

- [Enterprise Architecture & Concurrency](#enterprise-architecture--concurrency)
  - [1. Single-Vendor RBAC & Access Control](#1-single-vendor-rbac--access-control)
  - [2. Read/Write Database Splitting](#2-readwrite-database-splitting)
  - [3. Redis Lua Inventory Engine & Stale-Order Expiration](#3-redis-lua-inventory-engine--stale-order-expiration)
  - [4. Booklab UI, WCAG AA & Technical SEO](#booklab-ui-wcag-aa--technical-seo)
- [4-Layer Security Hardening](#4-layer-security-hardening)
- [Storefront & Dashboard Features](#storefront--dashboard-features)
- [Repository Directory Structure](#repository-directory-structure)
- [Local Setup & Running the Project](#local-setup--running-the-project)
- [API Endpoints Reference](#api-endpoints-reference)
- [Automated Testing & Security Verification (60 Tests)](#automated-testing--security-verification-60-tests)
- [Production Deployment (Neon + Redis + Render + Vercel + Cloudflare)](#production-deployment-neon--redis--render--vercel--cloudflare)
- [Documentation Directory](#documentation-directory)

---

## Enterprise Architecture & Concurrency

### 1. Single-Vendor RBAC & Access Control
User capabilities are governed by database-authoritative roles on `UserProfile` (`backend/accounts/models.py`):
- **`Store Admin / Operations` (`admin`, `is_staff=True`):** Full catalog CRUD (`POST / PATCH / DELETE /api/books/`), inventory restocking, price floor moderation ($\ge ৳180$), order fulfillment (`confirmed` $\rightarrow$ `processing` $\rightarrow$ `shipped` $\rightarrow$ `delivered`), customer inquiry management, and **MFS Send Money verification** against `01305491964`. Both `admin` and legacy `seller_demo` carry `role='admin'` and `is_staff=True` (`accounts/migrations/0002_merge_seller_demo_to_store_admin.py`).
- **`Book Buyer` (`buyer`):** Customer storefront browsing, persistent cart, checkout (`/cart`, `/checkout`), instant purchase, and personal **Buyer Dashboard** (`/dashboard/buyer`). Public sign-up (`POST /api/register/`) always enforces `role='buyer'`.

### 2. Read/Write Database Splitting
`PrimaryReplicaRouter` (`backend/folioverse_api/db_router.py`) decouples catalog reads from transactional writes:
- **`default` (Primary Write Master):** Handles all `INSERT`/`UPDATE`/`DELETE`, migrations, `select_for_update()` locks, plus all reads on `authtoken`, `accounts`, `auth`, `sessions`, `Order`, `OrderItem`, `PaymentTransaction`, and `ContactInquiry` for strict read-your-own-writes consistency.
- **`replica` (Read Replica):** Serves read-only `Book` catalog queries and searches (accelerated by B-Tree composite indexes + PostgreSQL `pg_trgm` GIN indexes in `books/migrations/0010`) whenever `DATABASE_REPLICA_URL` is configured.

### 3. Redis Lua Inventory Engine & Stale-Order Expiration
1. **Pooled Lua Reservation (`backend/books/redis_inventory.py`):** Atomically decrements book inventory via Redis Lua without per-call `PING` overhead, falling back to a thread-locked cache guard (`_decrement_fallback`) when Redis is unreachable.
2. **Sorted PostgreSQL Row Lock (`select_for_update()`):** Inside `transaction.atomic()`, `Book` rows are locked in sorted ID order and saved with `_skip_redis_warm = True` to prevent deadlocks or out-of-order overwrites.
3. **Rollback & Automated Expiration:** Failed transactions and explicit `gateway-cancel` requests roll back both DB and Redis inventory immediately. Celery Beat (`books.tasks.expire_stale_unpaid_mfs_orders`, scheduled every 10 minutes) cancels abandoned unpaid MFS orders older than 20 minutes and restores stock.

### Booklab UI, WCAG AA & Technical SEO
- **Booklab Single-Theme Storefront:** Removed dark slate card styles and theme toggle controls in favor of a consistent editorial palette (`#ffffff` canvas, `#b93f0a` WCAG AA nav bar & accents, `#111111` charcoal buttons, `#595959` muted ink, `#fff5ef` warm hover highlights, and light `Toast` cards).
- **Unified Brand Logo & Favicon:** `frontend/public/favicon.svg`, `favicon.ico` (`16x16`/`32x32`/`48x48`), and `apple-touch-icon.png` (`180x180`) share the exact burnt-orange open-book icon rendered in the Navbar.
- **Cold-Start Resilience (`frontend/src/services/api.js`):** Configures a `60000 ms` Axios timeout and automatic 2-attempt backoff retry on idempotent `GET` requests (`502`/`503`/`504` or timeout) for smooth serverless wake-ups.
- **Technical SEO (`frontend/src/components/SeoHead.jsx`, `urls.py`, `vercel.json`):** Dynamic canonical tags, Open Graph/Twitter meta, JSON-LD structured data, `robots.txt` blocking `/cart`, `/checkout`, and `/dashboard/*`, and `/sitemap-books.xml` proxying Django's cached XML book sitemap.

---

## 4-Layer Security Hardening

1. **Layer 1 — Network, Edge & Transport:** `CORS_ALLOW_ALL_ORIGINS = False` with explicit `PRIMARY_PRODUCTION_ORIGINS` (`folio-verse-three.vercel.app`, `folioverse.bipronathsaha.workers.dev`, `folioverse.pages.dev`); `SecurityHeadersMiddleware` enforcing `script-src 'self'`, `X-Frame-Options: DENY`, `nosniff`, strict `Referrer-Policy`, `Permissions-Policy`, and 1-year HSTS in production.
2. **Layer 2 — Gateway & Auth:** `ExpiringTokenAuthentication` (`AUTH_TOKEN_TTL_DAYS=7`), login token rotation, session revocation on `/api/logout/`, `LoginCompositeRateThrottle` (`5/minute` IP+username), `AuthAnonRateThrottle` (`10/minute`), and `CheckoutAnonRateThrottle` (`10/minute`).
3. **Layer 3 — Zero-Trust Access Control:** Buyer accounts receive `403 Forbidden` on `POST /api/books/`; `/api/orders/` enforces authenticated participant/staff ownership; gateway initiation, TrxID submission, and cancellation require an HMAC-signed `payment_token` or authenticated owner/admin; client-supplied `transaction_id` at checkout creation is discarded; `PENDING_VERIFICATION` blocks proof overwrites; MFS `paid` transitions are restricted strictly to Store Admins.
4. **Layer 4 — Secrets & Automated CI Audits (`.github/workflows/security-audit.yml`):** Mandatory `SECRET_KEY` when `DEBUG=False`, SSRF protection with `# nosec B104` on explicit validation rules, `pip-audit`, `bandit -ll`, `manage.py check --deploy --fail-level WARNING`, and `npm audit --audit-level=high`.

---

## Storefront & Dashboard Features

### 1. Store Operations Dashboard (`/dashboard/admin` & `/dashboard/seller`)
Unified executive portal powered by `/api/orders/admin-summary/` and `/api/orders/pending-count/`:
- **Overview & Metrics:** Gross volume, cleared revenue, order backlog, catalog stock health, low-stock ($\le 3$) and out-of-stock counters, active buyer count, payment method settlement breakdown (`COD`, `bKash`, `Nagad`, `Rocket`), and 5-genre breakdown bars.
- **Send Money Verification Queue:** Live alert banner and action queue showing buyer details, sender phone, submitted `TrxID`, and merchant reference `01305491964`, with one-click **Approve Payment** or **Reject & Restore Stock**.
- **Inventory & Fulfillment:** Quick `+5 Restock`, Edit/Delete listings, full `confirmed` $\rightarrow$ `processing` $\rightarrow$ `shipped` $\rightarrow$ `delivered` controls, and customer inquiry review.

### 2. Buyer Experience & Checkout (`/`, `/books/:id`, `/cart`, `/checkout`, `/dashboard/buyer`)
- 2,000+ categorized books across **Literature & Novel** (*Bengali Literature*, *English Literature*, *World Classics*, *Poetry & Plays*), **Science**, **Technology**, **Fiction**, and **Music**, paginated at 10 per page with Grid and List layouts.
- Persistent shopping cart drawer and full `/cart` page, atomic instant buy (`/api/books/<id>/buy/`), and `/checkout` flow supporting **bKash**, **Nagad**, **Rocket** (Send Money to `01305491964` with `TrxID` verification), and **COD**.
- **Buyer Dashboard (`/dashboard/buyer`):** Order receipts, live fulfillment/verification status tracking, and category spend breakdown.

---

## Repository Directory Structure

```text
FolioVerse/
├── .github/workflows/security-audit.yml    # Automated pip-audit, bandit, check --deploy, npm audit
├── .env.example                            # Root environment reference
├── README.md                               # Project documentation
├── render.yaml                             # Render backend service & Gunicorn config
├── doc/                                    # Complete engineering specifications & guides
│   ├── CLAUDE.md                           # Coding agent architecture & invariant guide
│   ├── backend.md
│   ├── deployment_guide.md
│   ├── frontend.md
│   ├── paymentGatwayGuide.md
│   ├── prd.md
│   ├── seller_guide.md
│   ├── system.md
│   └── trd.md
├── backend/
│   ├── build.sh                            # Render install, collectstatic, migrate & seed pipeline
│   ├── manage.py
│   ├── requirements.txt
│   ├── folioverse_api/                     # Settings, DB router, CSP middleware, Celery, root URLs/sitemap
│   ├── accounts/                           # Single-vendor RBAC, ExpiringTokenAuth, throttles, auth views
│   └── books/                              # Catalog, Redis Lua inventory, Celery tasks, MFS gateway, tests
└── frontend/
    ├── index.html                          # SEO metadata & cache-busted favicons
    ├── package.json                        # React 19, Router v7, Tailwind v4, Vite 8, oxlint
    ├── vercel.json                         # Vercel SPA + /sitemap-books.xml rewrite
    ├── wrangler.jsonc                      # Cloudflare Workers Static Assets deployment config
    ├── public/                             # Unified favicon.svg, favicon.ico, apple-touch-icon, robots, sitemap
    └── src/
        ├── App.jsx                         # React Router v7 lazy routes & global state wiring
        ├── index.css                       # Booklab storefront theme & WCAG AA contrast styles
        ├── services/api.js                 # Axios client (60s timeout + 2x GET retry)
        ├── context/                        # AuthContext & CartContext
        ├── pages/                          # Home, BookDetail, Cart, Checkout, Buyer/Admin/Seller dashboards
        └── components/                     # Navbar, Sidebar, FilterBar, Cards, SeoHead, Modals, Toast
```

---

## Local Setup & Running the Project

### Prerequisites
- Python 3.11+
- Node.js 20+ and npm
- PostgreSQL 16 (or SQLite fallback when running automated tests)
- Redis (optional locally; falls back cleanly to in-process cache locking)

### 1. Backend Setup
```bash
cd backend

python -m venv venv
.\venv\Scripts\Activate.ps1    # Windows PowerShell
# source venv/bin/activate     # Linux / macOS

pip install -r requirements.txt
cp .env.example .env

python manage.py migrate
python manage.py create_demo_accounts
python manage.py seed_bookstore --target 2000
python manage.py runserver 127.0.0.1:8000
```
API Root: `http://127.0.0.1:8000/api/`

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Storefront UI: `http://localhost:5173/`

### Test Account Provisioning (CLI Only)
Public storefront forms do not expose demo credentials or one-click admin shortcuts. For local or staging QA, run:
```bash
cd backend
python manage.py create_demo_accounts
```
This provisions `admin` (Administrator), `seller_demo` (Store Manager / Admin), and `buyer_demo` (Book Buyer) and prints their configured local credentials to the terminal (`create_demo_accounts.py`).

---

## API Endpoints Reference

| Method | Endpoint | Description | Access & Throttling |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/` & `/api/health/` | API index and DB/cache health probe | Public (`AllowAny`) |
| `GET` | `/sitemap.xml` & `/robots.txt` | Cached dynamic book sitemap & crawler policy | Public (`AllowAny`) |
| `POST` | `/api/register/` | Register customer account (enforces `buyer`) | Public (`10/minute`) |
| `POST` | `/api/login/` | Authenticate & rotate expiring token | Public (`5/minute` composite) |
| `GET` | `/api/user/` | Get authenticated user & authoritative role | Authenticated |
| `POST` | `/api/logout/` | Revoke token & flush session | Authenticated |
| `GET` | `/api/books/` | Paginated book catalog (`10/page`, max `100`) | Public (`AllowAny`) |
| `POST` | `/api/books/` | Create new catalog book | Store Admin (`seller`/`admin` role) |
| `GET/PUT/PATCH/DELETE` | `/api/books/<id>/` | Inspect, update, or remove a book | Read: Public; Mutate: Owner/Admin |
| `POST` | `/api/books/<id>/buy/` | Atomic instant purchase + signed `payment_token` | Public/Buyer (`10/minute` anon) |
| `GET` | `/api/books/taxonomy/` | Cached 5-genre & subcategory catalog counts | Public (`300s` TTL) |
| `GET` | `/api/orders/` | Scoped order history | Order Participant or Admin |
| `POST` | `/api/orders/` | Multi-item cart order + signed `payment_token` | Public/Buyer (`10/minute` anon) |
| `GET` | `/api/orders/<id>/` | Order detail and line items | Order Participant or Admin |
| `POST` | `/api/orders/<id>/update-status/` | Advance fulfillment / Admin MFS `TrxID` approval | Order Staff / Admin (MFS `paid`: Admin) |
| `GET` | `/api/orders/buyer-summary/` | Buyer order summary & genre analytics | Order Owner or Admin |
| `GET` | `/api/orders/seller-summary/` | Store operations item/order view | Store Staff / Admin |
| `GET` | `/api/orders/admin-summary/` | Executive metrics, breakdown & TrxID queue | Store Admin Only (`IsAdminUser`) |
| `GET` | `/api/orders/pending-count/` | Indexed pending Send Money badge count | Store Admin Only (`IsAdminUser`) |
| `POST` | `/api/orders/gateway-initiate/` | Start 10-min MFS session (`01305491964`) | Signed `payment_token` or Owner/Admin |
| `POST` | `/api/orders/gateway-submit-payment/` | Submit sender phone + `TrxID` (`PENDING_VERIFICATION`) | Signed `payment_token` or Owner/Admin |
| `POST` | `/api/orders/gateway-cancel/` | Cancel unpaid MFS session & restore stock | Signed `payment_token` or Owner/Admin |
| `POST` / `GET` | `/api/contact/` | Submit visitor inquiry (`POST`) / Read (`GET` Admin) | `POST`: `AllowAny`; `GET`: `IsAdminUser` |

---

## Automated Testing & Security Verification (60 Tests)

```bash
cd backend
python manage.py test books accounts
```

Verified result:
```text
Ran 60 tests in 63.403s

OK
Destroying test database for alias 'default'...
Found 60 test(s).
System check identified no issues (0 silenced).
```

- **`accounts.tests` (7 tests):** Public buyer role enforcement, duplicate username rejection, login/invalid login, authoritative role profile responses, expiring token TTL validation, token rotation/logout.
- **`books.test_security` (14 tests):** Security headers & `script-src 'self'` CSP, login 429 composite throttling, token rotation/revocation, IDOR rejection on books & orders, mass-assignment lock, XSS tag stripping without `&` corruption, SSRF validation, contact privacy.
- **`books.tests` (39 tests):** Public browsing, filtering/search/ordering, 10-per-page pagination, buyer 403 block on book creation, atomic `/buy/` + Redis Lua rollback, signed `payment_token` & `PENDING_VERIFICATION` double-submit protection, duplicate `TrxID` checks, stock restoration on cancel/reject, Celery stale order expiration, `PrimaryReplicaRouter` (`Book` on `replica`, auth/orders on `default`), cached `taxonomy()`, `/api/orders/pending-count/`, single-vendor `seller_demo` Store Admin merge, and `/sitemap.xml` + `/robots.txt`.

Frontend linting & bundling:
```bash
cd frontend
npm run lint   # oxlint: 0 errors
npm run build  # Vite production bundle
```

---

## Production Deployment (Neon + Redis + Render + Vercel + Cloudflare)

1. **PostgreSQL:** [Neon](https://neon.tech/) Serverless PostgreSQL 16 (pooled `DATABASE_URL` + optional `DATABASE_REPLICA_URL`).
2. **Cache & Task Broker:** [Upstash Redis](https://upstash.com/) or Render Redis (`REDIS_URL` using `redis://` or `rediss://`).
3. **Backend API:** [Render](https://render.com/) Web Service (`rootDir: backend`, `build.sh`, Gunicorn `--workers 2 --threads 4 --timeout 90 --preload`).
4. **Frontend Storefront:** [Vercel](https://vercel.com/) (`rootDir: frontend`, `vercel.json`) and/or [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) (`frontend/wrangler.jsonc` via `npx wrangler deploy`).

Full walkthrough: [doc/deployment_guide.md](doc/deployment_guide.md).

---

## Documentation Directory

- [Developer & AI Guide](doc/CLAUDE.md): Architectural invariants, verified commands, security & SEO rules.
- [Backend Architecture](doc/backend.md): DRF views, DB router, Redis Lua engine, indexes & tests.
- [Frontend Architecture](doc/frontend.md): React 19, Router v7, Booklab UI, WCAG AA contrast & SEO.
- [System Architecture](doc/system.md): High-level architecture diagrams, scaling, and ERD.
- [Store Operations Guide](doc/seller_guide.md): Single-vendor Store Operations manual (merged Seller + Admin dashboard).
- [Payment Gateway Guide](doc/paymentGatwayGuide.md): Hardened Manual Send Money (`01305491964`) MFS workflow & architecture.
- [Product Requirements (PRD)](doc/prd.md): Product personas, requirements, and Booklab/SEO goals.
- [Technical Requirements (TRD)](doc/trd.md): REST API contracts, constraints, and acceptance matrix.
- [Deployment Guide](doc/deployment_guide.md): Neon, Redis, Render, Vercel & Cloudflare deployment manual.

---

## License

Licensed under the **Apache License, Version 2.0**. See [LICENSE](LICENSE).

```text
Copyright 2026 Bipronath Saha (bipronathsaha@gmail.com)
```
