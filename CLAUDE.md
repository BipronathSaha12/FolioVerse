# CLAUDE.md

Guidance for coding agents and contributors working in the **FolioVerse** repository.

## Project Identity & Architecture

FolioVerse is a **Single-Vendor Digital Bookshop** and full-stack REST platform built with **Django 5 / Django REST Framework**, **PostgreSQL 16 (Neon)**, **Redis**, **Celery**, **React 19**, **React Router v7**, **Vite 8**, and **Tailwind CSS v4**.

- **Production Frontend (Vercel):** `https://folio-verse-three.vercel.app` (`frontend/vercel.json`)
- **Production Edge Static Assets (Cloudflare Workers):** `https://folioverse.bipronathsaha.workers.dev` (`frontend/wrangler.jsonc`)
- **Production API (Render):** `https://folioverse-api.onrender.com/api` (`render.yaml`, rootDir `backend`)

> [!IMPORTANT]
> FolioVerse previously supported multi-vendor sellers (`seller` vs `admin`). It is now a **single-vendor storefront**: Store Administration and Catalog Selling are unified under the **Store Operations (`admin`)** role, while public self-registration strictly creates customer **Buyer (`buyer`)** accounts. Do not reintroduce separate public Seller registration flows, multi-vendor commission splits, or UI demo-login shortcuts.

---

## Repository Map

```text
FolioVerse/
├── .github/workflows/security-audit.yml   # CI: pip-audit, bandit, manage.py check --deploy, npm audit
├── render.yaml                            # Render Gunicorn config (2 workers, 4 threads, 90s timeout)
├── README.md                              # Primary repository documentation
├── CLAUDE.md                              # This architectural and operational guide
├── doc/                                   # Architecture, PRD, TRD, API, Frontend, Gateway, Deploy specs
├── backend/
│   ├── build.sh                           # Render build: pip install, collectstatic, migrate, seed
│   ├── manage.py
│   ├── requirements.txt
│   ├── folioverse_api/
│   │   ├── settings.py                    # Hardened CORS, Redis cache, Celery, DB router, DRF config
│   │   ├── middleware.py                  # SecurityHeadersMiddleware (CSP, HSTS, X-Frame-Options)
│   │   ├── db_router.py                   # PrimaryReplicaRouter (catalog reads -> replica, auth/orders -> default)
│   │   ├── celery.py                      # Celery app & Beat task registration
│   │   └── urls.py                        # /health/, /healthz/, /sitemap.xml, /robots.txt, /seed-database/, /api/*
│   ├── accounts/
│   │   ├── models.py                      # UserProfile (Role enum: admin, seller, buyer) & staff signal sync
│   │   ├── migrations/0002_merge_seller_demo_to_store_admin.py
│   │   ├── authentication.py              # ExpiringTokenAuthentication (AUTH_TOKEN_TTL_DAYS=7)
│   │   ├── throttles.py                   # AuthAnonRateThrottle, CheckoutAnonRateThrottle, LoginCompositeRateThrottle
│   │   ├── serializers.py                 # RegisterSerializer forces role=buyer on public signup
│   │   ├── views.py                       # Register, Login (token rotation), Profile, Logout
│   │   └── tests.py                       # 7 account & RBAC unit tests
│   └── books/
│       ├── models.py                      # Book (price >= 180, stock >= 0), Order, OrderItem, PaymentTransaction, ContactInquiry
│       ├── migrations/0010_...py          # Composite Order/OrderItem indexes + PostgreSQL pg_trgm GIN indexes
│       ├── pagination.py                  # BookPagination (10/page, max 100)
│       ├── filters.py                     # BookFilter (genre, subcategory, language, condition, stock, price range)
│       ├── permissions.py                 # IsOwnerOrReadOnly, IsOrderParticipantOrAdmin, IsContactManagerOrSubmitOnly
│       ├── serializers.py                 # sanitize_text() HTML stripping & validate_safe_url() SSRF protection
│       ├── redis_inventory.py             # Pooled Redis Lua atomic decrement/rollback & _decrement_fallback() lock
│       ├── payment_gateway.py             # Manual Send Money MFS Gateway (01305491964) for bKash, Nagad, Rocket
│       ├── tasks.py                       # Celery task expire_stale_unpaid_mfs_orders (20-min TTL)
│       ├── views.py                       # BookViewSet, OrderViewSet, ContactViewSet + SQL-pushdown summaries
│       ├── tests.py                       # 39 catalog, concurrency, gateway, SEO & optimization tests
│       ├── test_security.py               # 14 security hardening & IDOR/XSS/CSP/throttle tests
│       └── management/commands/           # create_demo_accounts.py, seed_bookstore.py, seed_books.py
└── frontend/
    ├── index.html                         # SEO meta fallback, BookStore JSON-LD, cache-busted favicons (?v=2)
    ├── package.json                       # React 19, Router v7, Tailwind v4, Axios, Vite 8, oxlint
    ├── vercel.json                        # /sitemap-books.xml proxy to Render + SPA fallback rewrite
    ├── wrangler.jsonc                     # Cloudflare Workers Static Assets (./dist, SPA handling)
    ├── public/
    │   ├── favicon.svg                    # Primary open-book icon on #b93f0a tile (also Navbar brand logo)
    │   ├── favicon.ico                    # Multi-size binary ICO (16x16, 32x32, 48x48)
    │   ├── apple-touch-icon.png           # 180x180 touch icon
    │   ├── robots.txt                     # Allows / and /books/, disallows /cart, /checkout, /dashboard/
    │   └── sitemap.xml                    # Static storefront & genre URLs
    └── src/
        ├── App.jsx                        # React Router v7 routes, lazy modals, route-aware initial fetch
        ├── index.css                      # Booklab light storefront theme & WCAG AA contrast overrides
        ├── services/api.js                # Axios client (60s timeout + 2x GET cold-start retry)
        ├── context/                       # AuthContext (merged isAdmin/isSeller/canManageBooks) & CartContext
        ├── pages/                         # HomePage, BookDetailPage, CartPage, CheckoutPage, Dashboard pages
        └── components/                    # Navbar, CategorySidebar, FilterBar, BookGrid, BookCard, Pagination, SeoHead,
                                           # AdminDashboardModal, BuyerDashboardModal, CartDrawer, MfsGatewayModal, Toast, etc.
```

---

## Development, Build & Test Commands

### Backend (Django / DRF)

```bash
cd backend
# Windows PowerShell virtual environment:
.\venv\Scripts\Activate.ps1
# Linux / macOS:
# source venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py create_demo_accounts
python manage.py seed_bookstore --target 2000
python manage.py runserver 127.0.0.1:8000
```

- **Run full backend test suite (60 tests: 7 accounts, 14 security, 39 books/concurrency/SEO):**
  ```bash
  cd backend
  python manage.py test books accounts
  ```
- **Verify migrations are clean (no unmigrated model changes):**
  ```bash
  cd backend
  python manage.py makemigrations --check --dry-run
  ```
- **Verify production Django configuration:**
  ```bash
  cd backend
  # Requires DEBUG=False, SECRET_KEY, ALLOWED_HOSTS, DATABASE_URL in env
  python manage.py check --deploy --fail-level WARNING
  ```

### Frontend (Vite / React / Cloudflare)

```bash
cd frontend
npm install
npm run dev       # http://localhost:5173 (proxies/targets http://127.0.0.1:8000/api in dev)
npm run lint      # Runs oxlint (must finish with 0 errors)
npm run build     # Outputs production bundle to frontend/dist/
npm run preview   # Preview dist/
npx wrangler deploy  # Deploy frontend/dist/ via frontend/wrangler.jsonc to Cloudflare Workers
```

### CI Security Audits (`.github/workflows/security-audit.yml`)

- `pip-audit -r backend/requirements.txt`
- `bandit -r backend/ -x backend/venv/,backend/staticfiles/ -ll`
- `cd frontend && npm audit --audit-level=high`

---

## Critical Engineering Invariants

### 1. Single-Vendor RBAC & Security Controls
- **Authoritative Role Checks:** `UserProfile.role` (`admin`, `seller`, `buyer`) + `is_staff`/`is_superuser`. `accounts.serializers.RegisterSerializer` locks public `POST /api/register/` to `role='buyer'` regardless of request payload.
- **Book Permissions (`books/permissions.py`):** `IsOwnerOrReadOnly` only permits `POST` book creation when `user.is_staff`, `user.is_superuser`, or `profile.role in ('seller', 'admin')`. Store Admins (`is_staff`/`is_superuser`) can manage all store inventory.
- **No Exposed UI Demo Credentials:** Never render plaintext demo passwords or `"1-Click Demo Login"` buttons in `AuthModal.jsx`, `HeroSection.jsx`, or `Navbar.jsx`. Local/staging test accounts (`admin`, `seller_demo` as Store Admin, `buyer_demo`) are provisioned exclusively via `python manage.py create_demo_accounts` (or admin-authenticated `POST /api/seed-database/`).
- **Dashboard Routing:** Both `/dashboard/admin` (`AdminDashboardPage.jsx`) and `/dashboard/seller` (`SellerDashboardPage.jsx`) render the unified `AdminDashboardModal` (`Store Operations Dashboard`) so Store Operations work identically from either URL. Buyers are routed to `/dashboard/buyer`.

### 2. Concurrency, Redis Inventory & DB Router
- **Read/Write Splitting (`folioverse_api/db_router.py`):** Only read queries for `books.Book` route to `'replica'` when `DATABASE_REPLICA_URL` is set. Auth tokens (`authtoken`), profiles (`accounts`), `Order`, `OrderItem`, `PaymentTransaction`, and `ContactInquiry` MUST read from `'default'` to preserve read-your-own-writes consistency.
- **Two-Phase Stock Reservation:**
  1. `RedisInventoryManager.decrement_stock()` executes an atomic Lua `DECRBY` script using pooled Redis connections (no `PING` per call) or `_decrement_fallback()` threading lock.
  2. Inside `transaction.atomic()`, `Book.objects.select_for_update()` locks rows in **sorted `book_id` order** (avoiding deadlocks) and sets `book._skip_redis_warm = True` before `.save()` so concurrent commits never overwrite Redis with stale stock.
- **Stale MFS Auto-Expiration:** Celery Beat runs `books.tasks.expire_stale_unpaid_mfs_orders` every 10 minutes, cancelling unsubmitted unpaid MFS orders older than 20 minutes and restoring PostgreSQL + Redis stock.

### 3. Manual Send Money MFS State Machine & Signed Tokens
- **Authoritative Merchant Number:** `SimulatorGatewayProvider.MERCHANT_NUMBER = '01305491964'` (`bKash`, `Nagad`, `Rocket`).
- **Signed `payment_token`:** `OrderViewSet.create()` and `BookViewSet.buy()` strip any client-submitted `transaction_id`, keep `payment_status='pending'`, and return an HMAC-signed `payment_token` (`django.core.signing`, 30-minute max age) alongside `order`.
- **Gateway Endpoints (`gateway-initiate`, `gateway-submit-payment`, `gateway-cancel`):** Must verify either the valid `payment_token` for that order or authenticated ownership (`order.user == request.user` or staff/admin).
- **Double-Submission Lock:** `TERMINAL_STATUSES` includes `'PENDING_VERIFICATION'` to block re-initiation or overwriting `transaction_id` / `customer_phone` once proof is submitted.
- **Admin-Only MFS Settlement (`OrderViewSet.update_status`):** Only `is_staff`/`is_superuser` users can mark MFS orders `paid` or cancel pending MFS orders (`cancelled` automatically restores stock via `gateway_provider._restore_order_inventory_and_cancel`).

### 4. Security Settings, Headers & Sanitizers
- **CORS (`folioverse_api/settings.py`):** `CORS_ALLOW_ALL_ORIGINS = False`. In production (`DEBUG=False`), `PRIMARY_PRODUCTION_ORIGINS` (`folio-verse-three.vercel.app`, `folioverse.bipronathsaha.workers.dev`, `folioverse.pages.dev`) are always merged with any `CORS_ALLOWED_ORIGINS` env override so an incomplete env list cannot break Vercel or Cloudflare frontends. Do not add wildcard `*.vercel.app` or `*.onrender.com` regexes.
- **Bandit Nosec Guard (`books/serializers.py`):** `validate_safe_url()` validates URLs against loopback/link-local targets including `'0.0.0.0'`. Keep `# nosec B104` on that line so CI `bandit -ll` passes.
- **HTML Stripping Without Corrupting Punctuation:** `sanitize_text()` strips `<[^>]*>` tags and `<`/`>` without `html.escape()`, preserving `&` and `'` cleanly inside JSON and CSV/React outputs.
- **CSP (`folioverse_api/middleware.py`):** Enforces `script-src 'self'` (never add `'unsafe-inline'` to `script-src`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and HSTS (`31536000`s) when `DEBUG=False`.
- **Token Expiration & Throttling:** `ExpiringTokenAuthentication` defaults to `AUTH_TOKEN_TTL_DAYS=7`, `/api/login/` rotates tokens, and throttles enforce `anon: 30/minute`, `user: 60/minute`, `auth_anon: 10/minute`, `auth_login: 5/minute`, `auth_login_composite: 5/minute`, `checkout_anon: 10/minute`, `contact_burst: 5/minute`.

---

## Frontend UI, WCAG AA & SEO Standards

- **Single Booklab Theme (`frontend/src/index.css`):** Pure white `#ffffff` background, primary burnt orange `#b93f0a` (>= 5.01:1 WCAG AA contrast with `#ffffff` ink), charcoal `#111111` primary CTA buttons, `#595959` muted ink, `#fff5ef` warm hover tint with `#111111` ink. Never re-enable dark-mode slate card backgrounds, grey hover states, low-contrast cyan/orange `#e35d1e` text on light backgrounds, or theme switcher toggles.
- **Toast Contrast (`frontend/src/components/Toast.jsx`):** Always keep crisp light status backgrounds (`#f4fbf6`, `#fdf4f5`, `#fffaf0`, `#fff7f2`) with `#111111` titles and `#333333` messages.
- **Unified Iconography:** Browser tab favicons (`favicon.ico?v=2`, `favicon.svg?v=2`, `apple-touch-icon.png?v=2`) and the Navbar brand image (`/favicon.svg?v=2`) share the exact same burnt-orange open-book emblem.
- **Axios Cold-Start Resilience (`frontend/src/services/api.js`):** Keeps `timeout: 60000` and retries failed idempotent `GET` requests up to 2 times (`2s`, `4s` delay) to tolerate Render/Neon serverless wake-up latency.
- **Technical SEO (`frontend/src/components/SeoHead.jsx`, `frontend/vercel.json`, `folioverse_api/urls.py`):**
  - Storefront `/` and `/books/:id` emit dynamic canonical links, Open Graph/Twitter cards, `BookStore`/`WebSite`/`CollectionPage`/`ItemList`/`Book`/`BreadcrumbList` JSON-LD, and `index, follow`.
  - Transactional and dashboard routes (`/cart`, `/checkout`, `/dashboard/*`) emit `noindex, nofollow`.
  - `frontend/vercel.json` proxies `/sitemap-books.xml` directly to `https://folioverse-api.onrender.com/sitemap.xml` (cached for 1 hour in Django via `SITEMAP_CACHE_KEY`).
