# FolioVerse — System Architecture & Scalability Document

**Document Version:** 3.0.0  
**Status:** Single-Vendor Enterprise System Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. High-Level Architecture Overview

FolioVerse is a **Single-Vendor Digital Bookshop** built on a decoupled, defense-in-depth cloud architecture:
- **Client Presentation Layer:** React 19 + React Router v7 + Vite 8 + Tailwind CSS v4 SPA deployed on Vercel (`https://folio-verse-three.vercel.app`) and Cloudflare Workers Static Assets (`https://folioverse.bipronathsaha.workers.dev`), featuring the Booklab WCAG AA editorial UI, lazy code splitting, unified favicon/logo assets, Technical SEO (`<SeoHead />` + JSON-LD), and cold-start resilient Axios retries (`60s` timeout + 2x `GET` retry).
- **Edge & Transport Security:** Strict `CORS_ALLOWED_ORIGINS` with guaranteed `PRIMARY_PRODUCTION_ORIGINS` preservation in production; `SecurityHeadersMiddleware` (`script-src 'self'` CSP, 1-year HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`).
- **API Gateway & Throttling:** Django 5 / DRF hosted on Render (`https://folioverse-api.onrender.com/api`) using multi-worker Gunicorn (`--workers 2 --threads 4 --timeout 90 --preload`), `ExpiringTokenAuthentication` (7-day TTL), login token rotation, composite IP+Username brute-force throttling (`5/minute`), and checkout burst protection (`10/minute`).
- **Single-Vendor RBAC & Zero-Trust:** Authoritative `UserProfile.Role` enum uniting Store Administration and Book Selling under **Store Operations (`admin`, `is_staff=True`)**, locking public `/api/register/` strictly to `buyer`, and protecting MFS sessions with HMAC-signed `payment_token` credentials.
- **High-Concurrency Caching & Async Workers:** Pooled Redis (zero-`PING`) Lua stock decrement/rollback, sorted `Book.objects.select_for_update()` row locks, Celery Beat task `expire_stale_unpaid_mfs_orders` (20-minute TTL), signal-invalidated `taxonomy()` caching, and 1-hour XML sitemap caching.
- **Data Layer with Read/Write Splitting:** PostgreSQL 16 (Neon Serverless) with composite `Order`/`OrderItem` indexes, PostgreSQL `pg_trgm` GIN trigram search indexes (`0010`), and `PrimaryReplicaRouter` sending read-only `Book` catalog queries to `'replica'` while keeping auth tokens, profiles, and orders on `'default'`.

```mermaid
graph TD
    Client["Shoppers & Store Operations (Mobile / Tablet / Desktop)"]
    EdgeCDN["Vercel & Cloudflare Workers SPA + Technical SEO"]
    SecurityEdge["Render / Django Edge (Strict CORS + CSP + HSTS + Throttling)"]
    DRF["Django REST Framework Gateway (Gunicorn 2w x 4t)"]
    AuthRBAC["ExpiringTokenAuth & Single-Vendor RBAC (Admin / Buyer)"]
    RedisEngine["Pooled Redis Lua Inventory + Taxonomy/Sitemap Cache"]
    CeleryWorker["Celery Worker / Beat (20-min Stale MFS Expiration)"]
    DBRouter["PrimaryReplicaRouter (db_router.py)"]
    PrimaryDB[("PostgreSQL 16 Primary (Writes, Auth, Orders, Row Locks)")]
    ReplicaDB[("PostgreSQL 16 Read Replica (Catalog Book Browsing)")]

    Client -->|HTTPS / Deep Links| EdgeCDN
    EdgeCDN -->|Axios 60s + 2x GET Retry| SecurityEdge
    SecurityEdge --> DRF
    DRF --> AuthRBAC
    AuthRBAC -->|Lua Atomic Stock Reserve| RedisEngine
    AuthRBAC --> DBRouter
    CeleryWorker -->|Restore Abandoned MFS Stock| PrimaryDB
    CeleryWorker -->|Sync/Restore Cache| RedisEngine
    DBRouter -->|Writes, Tokens, Profiles, Orders| PrimaryDB
    DBRouter -->|Book Catalog SELECT & GIN Search| ReplicaDB
```

---

## 2. Technology Stack & Verified Versions

| Layer | Technology | Repository Constraint / Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | `^19.3.1` | Component UI & state management |
| **Client Routing** | React Router | `^7.18.5` | Deep-linkable routes & lazy page loading |
| **Build & Lint Tooling** | Vite / oxlint | `vite ^8.3.4` / `oxlint ^1.88.0` | Fast bundling & zero-error static checks |
| **Styling & UI Theme** | Tailwind CSS | `^4.3.3` | Single Booklab WCAG AA storefront theme |
| **HTTP Client** | Axios | `^1.20.0` | Token auth, `60s` timeout & 2x `GET` cold-start retry |
| **Backend Framework** | Django | `>=5.0,<6.0` | ORM, migrations (`5.2.x`), security & WSGI |
| **API Framework** | Django REST Framework | `>=3.15.0` | ViewSets, serializers, throttling & pagination |
| **Cache & Lua Engine** | Redis (`django-redis`) | `redis>=5.0.0`, `django-redis>=5.4.0` | Flash-sale stock reservation & endpoint caching |
| **Background Jobs** | Celery | `>=5.4.0` | Stale unpaid MFS order cleanup & stock sync |
| **Database Engine** | PostgreSQL (Neon) | `psycopg2-binary>=2.9.9` | ACID persistence + `pg_trgm` GIN indexes |
| **App Server & Static** | Gunicorn / WhiteNoise | `gunicorn>=23.0.0`, `whitenoise>=6.8.0` | Multi-worker WSGI serving on Render |

---

## 3. High-Concurrency Flash-Sale Scaling Pattern

To eliminate connection-pool exhaustion and lock contention under heavy checkout bursts, FolioVerse combines **Redis Lua Reservation**, **Sorted Row Locking**, and **Automated Expiration**:

### Phase 1: Pooled Redis Lua Reservation
1. Checkout (`/api/orders/` or `/api/books/<id>/buy/`) resolves requested book IDs and runs `RedisInventoryManager.decrement_stock()` via atomic Lua `DECRBY` on a pooled Redis connection (without per-call `PING` round-trips).
2. If Redis is unavailable, `_decrement_fallback()` executes under an in-process `threading.Lock` before reaching the transactional PostgreSQL row lock.

### Phase 2: Sorted `select_for_update()` Row Lock
1. Inside `transaction.atomic()`, `Book` records are sorted by ascending `id` before calling `select_for_update()`, eliminating lock-order deadlocks on multi-item carts.
2. Decremented `Book` rows are saved with `book._skip_redis_warm = True` so concurrent requests finishing out of order cannot overwrite Redis stock with stale counts.
3. Failed persistence triggers `RedisInventoryManager.rollback_stock()` immediately, while Celery Beat runs `expire_stale_unpaid_mfs_orders` every 10 minutes to expire unsubmitted MFS orders older than 20 minutes and restore inventory.

---

## 4. Database Schema & Entity Relationships

```mermaid
erDiagram
    User ||--o| UserProfile : "has role profile"
    User ||--o{ Book : "manages catalog"
    User ||--o{ Order : "places order"
    Book ||--o{ OrderItem : "referenced in"
    Order ||--|{ OrderItem : "contains"
    Order ||--o{ PaymentTransaction : "tracks MFS session"

    UserProfile {
        enum role "admin | seller (legacy merged) | buyer"
        string phone
        text address
    }

    Book {
        bigserial id PK
        string title
        string author
        numeric price "CHECK price >= 180"
        date published_date
        string category
        string subcategory
        string language
        string condition
        integer stock "CHECK stock >= 0"
        string status "available | low_stock | sold"
        string isbn
        text description
        string cover_image
        integer seller_id FK
    }

    Order {
        bigserial id PK
        string order_number UK
        integer user_id FK
        string customer_name
        string customer_email
        string customer_phone
        text shipping_address
        string payment_method "bkash | nagad | rocket | cod"
        string payment_status "pending | paid | failed"
        string transaction_id
        numeric total_amount
        string status "confirmed | processing | shipped | delivered | cancelled"
    }

    OrderItem {
        bigserial id PK
        integer order_id FK
        integer book_id FK
        string title
        string author
        string category
        string cover_image
        numeric unit_price
        integer quantity
        numeric subtotal
    }

    PaymentTransaction {
        uuid session_id PK
        integer order_id FK
        string provider "bkash | nagad | rocket"
        numeric amount
        string customer_phone
        string status "INITIATED | PENDING_VERIFICATION | PAID | EXPIRED | FAILED | CANCELLED"
        string transaction_id
        datetime expires_at
    }
```

---

## 5. Defense-in-Depth & SEO Infrastructure

1. **Layer 1 — Network & Edge:** Strict `CORS_ALLOWED_ORIGINS` (`PRIMARY_PRODUCTION_ORIGINS` preserved on Render even alongside custom env overrides), `script-src 'self'` CSP, `X-Frame-Options: DENY`, `nosniff`, and 1-year HSTS.
2. **Layer 2 — Gateway & Auth:** `ExpiringTokenAuthentication` (7-day TTL), token rotation on login, logout revocation, composite IP+Username login throttling (`5/minute`), and anon/checkout throttles (`30/min`, `10/min`).
3. **Layer 3 — Single-Vendor Zero-Trust:** Public signup enforces `buyer`; `buyer` receives `403 Forbidden` on `POST /api/books/`; `/api/orders/` enforces participant/staff ownership; Send Money gateway calls require HMAC-signed `payment_token` or owner auth and enforce `PENDING_VERIFICATION` immutability; Store Admins alone approve MFS payments.
4. **Layer 4 — CI Supply-Chain & SAST:** `.github/workflows/security-audit.yml` runs `pip-audit`, `bandit`, `manage.py check --deploy --fail-level WARNING`, and `npm audit --audit-level=high`.
5. **SEO & Crawling:** Frontend `<SeoHead />` injects dynamic Schema.org JSON-LD and `robots` directives (`noindex` on transactional/dashboard views), while Vercel proxies `/sitemap-books.xml` to Django's cached `/sitemap.xml`.
