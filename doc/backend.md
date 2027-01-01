# FolioVerse — Backend DRF, PostgreSQL & Redis Architecture Guide

**Document Version:** 3.0.0  
**Status:** Single-Vendor Production Backend Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Backend Architecture Overview

The FolioVerse backend is engineered using **Django 5** and **Django REST Framework** atop **PostgreSQL 16 (Neon Serverless)**, **Redis**, and **Celery**. It consists of two core modular Django applications plus project-level security, routing, and SEO infrastructure:
1. `backend/accounts/`: Customer registration (locked to `buyer` in single-vendor mode), Expiring Token Authentication (`AUTH_TOKEN_TTL_DAYS`), login token rotation, composite throttling, and Role-Based Access Control (`UserProfile.Role`).
2. `backend/books/`: High-performance catalog browsing, read/write DB splitting, pooled Redis Lua inventory reservation with sorted `select_for_update()` row locks, Celery stale-order cleanup, Manual Send Money MFS gateway (`01305491964`), and SQL-pushdown analytics dashboards.

```text
backend/
├── build.sh                                # Render build: pip install, collectstatic, migrate, demo/catalog seed
├── requirements.txt                        # Django>=5.0,<6.0, DRF>=3.15, django-redis, celery, whitenoise, gunicorn
├── accounts/
│   ├── authentication.py                   # ExpiringTokenAuthentication (AUTH_TOKEN_TTL_DAYS=7)
│   ├── migrations/0002_merge_seller_demo_to_store_admin.py
│   ├── models.py                           # UserProfile with Role enum (admin, seller, buyer) + staff signal sync
│   ├── serializers.py                      # RegisterSerializer enforces role='buyer' (min_length=8 password)
│   ├── throttles.py                        # AuthAnon (10/m), CheckoutAnon (10/m), LoginIp (5/m), LoginComposite (5/m)
│   ├── urls.py                             # /api/register/, /api/login/, /api/user/, /api/logout/
│   ├── views.py                            # RegisterView, LoginView (token rotation), UserProfileView, LogoutView
│   └── tests.py                            # 7 account & single-vendor RBAC unit tests
├── books/
│   ├── management/commands/
│   │   ├── create_demo_accounts.py         # Provisions admin, seller_demo (Store Admin), buyer_demo + sample orders
│   │   ├── seed_bookstore.py               # Bulk generator for 2,000 categorized books
│   │   └── seed_books.py                   # Base seed script
│   ├── migrations/0010_order_..._trgm.py   # Composite Order/OrderItem indexes + PostgreSQL pg_trgm GIN indexes
│   ├── filters.py                          # BookFilter (genre, subcategory, language, condition, status, price, stock)
│   ├── models.py                           # Book, Order, OrderItem, ContactInquiry, PaymentTransaction
│   ├── pagination.py                       # BookPagination (page_size=10, max_page_size=100)
│   ├── payment_gateway.py                  # SimulatorGatewayProvider (Send Money 01305491964 + stock restore)
│   ├── permissions.py                      # IsOwnerOrReadOnly, IsOrderParticipantOrAdmin, IsContactManagerOrSubmitOnly
│   ├── redis_inventory.py                  # Pooled Redis Lua stock decrement/rollback & thread-locked fallback
│   ├── serializers.py                      # sanitize_text() HTML stripping & validate_safe_url() SSRF protection
│   ├── tasks.py                            # expire_stale_unpaid_mfs_orders (20-min TTL) & sync_inventory_from_redis_to_db
│   ├── test_security.py                    # 14 security tests (CSP, HSTS, throttling, IDOR, XSS, SSRF)
│   ├── tests.py                            # 39 catalog, concurrency, payment_token, DB router, SEO & optimization tests
│   ├── urls.py                             # DefaultRouter for books, orders, contact
│   └── views.py                            # BookViewSet, OrderViewSet, ContactViewSet + SQL-pushdown summaries
├── folioverse_api/
│   ├── celery.py                           # Celery app & Beat schedule registration
│   ├── db_router.py                        # PrimaryReplicaRouter (Book reads -> replica, auth/orders -> default)
│   ├── middleware.py                       # SecurityHeadersMiddleware (CSP, HSTS, X-Frame-Options, nosniff)
│   ├── settings.py                         # CORS (PRIMARY_PRODUCTION_ORIGINS), caches, throttles, DB config
│   ├── urls.py                             # /health/, /healthz/, /sitemap.xml, /robots.txt, /seed-database/, /api/*
│   └── wsgi.py / asgi.py
└── manage.py
```

---

## 2. Horizontal Scaling & Data Layer

### 2.1 Read/Write Database Splitting (`db_router.py`)
`PrimaryReplicaRouter` separates catalog reads from transactional consistency:
- **`default` (Primary Write Master):** Executes all `INSERT`, `UPDATE`, `DELETE`, schema migrations, `select_for_update()` row locks, and reads for `auth`, `authtoken`, `accounts`, `sessions`, `Order`, `OrderItem`, `PaymentTransaction`, and `ContactInquiry` so login tokens and freshly placed orders are never hit by replication lag.
- **`replica` (Read Replica Pool):** Serves read-only `books.Book` catalog browsing and search when `DATABASE_REPLICA_URL` is configured (unless `force_primary=True` hint is supplied).

### 2.2 Redis Lua Inventory Engine & Sorted Row Locks (`redis_inventory.py`, `views.py`)
To prevent overselling and deadlocks under concurrent orders:
1. **Pooled Lua Decrement:** `get_raw_redis_client()` reuses `django_redis` connection pools directly without per-call `PING` latency overhead. If Redis is unavailable, `_decrement_fallback()` uses an in-process threading lock.
2. **Sorted PostgreSQL Row Locking:** Inside `transaction.atomic()`, `Book.objects.select_for_update()` locks ordered `Book` rows in ascending ID order and sets `book._skip_redis_warm = True` before `.save()` so out-of-order commits never overwrite Redis inventory back to stale numbers.
3. **Compensating Rollback & Periodic Stale Cleanup:** Failed database writes or explicit `gateway-cancel` calls restore both DB and Redis inventory immediately. Celery Beat invokes `books.tasks.expire_stale_unpaid_mfs_orders` every 10 minutes to cancel unpaid MFS orders older than 20 minutes that lack a submitted `PENDING_VERIFICATION` `TrxID`, restoring stock cleanly.

---

## 3. Single-Vendor RBAC & Permissions (`accounts/`, `books/permissions.py`)

`UserProfile.Role` defines `ADMIN = 'admin'`, `SELLER = 'seller'`, and `BUYER = 'buyer'`, synchronized automatically when `User.is_staff` or `User.is_superuser` is enabled.

Under FolioVerse's **single-vendor store consolidation**:
- **Store Operations (`admin`, `is_staff=True`):** Both `admin` (`is_superuser=True`) and `seller_demo` (`is_staff=True`, updated via `accounts/migrations/0002_merge_seller_demo_to_store_admin.py` and `create_demo_accounts.py`) hold `role='admin'` and operate the same unified **Store Operations Dashboard** (`/dashboard/admin` and `/dashboard/seller`).
- **Customers (`buyer`):** Public registration (`POST /api/register/` via `RegisterSerializer`) ignores any client-submitted `role` field and strictly assigns `UserProfile.Role.BUYER` with `min_length=8` passwords.
- **`IsOwnerOrReadOnly`:** Allows safe `GET`/`HEAD`/`OPTIONS` publicly, requires `user.is_staff`, `user.is_superuser`, or `profile.role in ('seller', 'admin')` for `POST /api/books/`, and restricts object mutations to the owner or Store Admin (`403 Forbidden` for buyers and cross-user tampering).

---

## 4. Models, Indexes & Search (`books/models.py`, `migrations/0010`)

### 4.1 `Book` Model & Catalog Optimization
- **Database Constraints:** `book_price_min_180` (`price >= 180` BDT) and `book_stock_non_negative` (`stock >= 0`).
- **Automatic Stock Status:** `stock == 0` $\rightarrow$ `sold`; `1 <= stock <= 3` $\rightarrow$ `low_stock`; `stock > 3` $\rightarrow$ `available`.
- **Indexes:** B-Tree composite indexes on `(category, subcategory)`, `(status, stock)`, `(author, title)`, `price`, and `language`, plus PostgreSQL `pg_trgm` GIN trigram indexes (`books_book_title_trgm_idx`, `books_book_author_trgm_idx`, `books_book_subcat_trgm_idx` in migration `0010`) to accelerate wildcard searches. `description` is intentionally excluded from live `SearchFilter` to avoid unindexed text scans.
- **Taxonomy Cache:** `BookViewSet.taxonomy()` caches the 5-genre breakdown under `TAXONOMY_CACHE_KEY` (`300s` TTL) and automatically invalidates on `Book` `post_save`/`post_delete`.

### 4.2 `Order`, `OrderItem`, `PaymentTransaction` & `ContactInquiry`
- **`Order`:** Indexed on `(status, payment_status)`, `(payment_method, payment_status)`, `(user, -id)`, `transaction_id`, and `customer_email`. `OrderViewSet.create()` strips any client-supplied `transaction_id` at creation time and resolves `Order.user` strictly from `request.user` when authenticated (`None` for guest checkout).
- **`OrderItem`:** Indexed on `(book, order)` and `category`; captures historical pricing and metadata using `bulk_create()`.
- **`PaymentTransaction`:** UUID `session_id`, 10-minute session expiry, states `INITIATED`, `PENDING_VERIFICATION`, `PAID`, `EXPIRED`, `FAILED`, `CANCELLED` (with legacy OTP state choices preserved for schema compatibility).

---

## 5. High-Scale SQL Pushdown & SEO Endpoints

### 5.1 Dashboard Aggregations (`OrderViewSet`)
- **`GET /api/orders/admin-summary/` (`IsAdminUser`):** Single SQL-pushdown aggregation for total revenue, cleared revenue (`payment_status='paid'` or `status='delivered'`), order totals, `pending_verifications_count` & `pending_verifications` queue (sorted non-empty MFS `TrxID` proofs awaiting verification on `01305491964`), payment method breakdown (`COD`, `bKash`, `Nagad`, `Rocket`), catalog stock health, and buyer/admin user counts.
- **`GET /api/orders/pending-count/` (`IsAdminUser`):** Lightweight indexed `COUNT(*)` query returning `{"count": <int>}` for Store Admin navbar notification polling.
- **`GET /api/orders/seller-summary/` (`IsAuthenticated`):** Filtered fulfillment metrics scoped to Store Admin/Staff operations.
- **`GET /api/orders/buyer-summary/` (`IsAuthenticated`):** Personal order history, cleared spend, and genre breakdown scoped strictly to `request.user`.

### 5.2 Dynamic XML Sitemap & Crawler Policy (`folioverse_api/urls.py`)
- **`GET /sitemap.xml`:** Cached (`SITEMAP_CACHE_KEY`, 3600s TTL) XML sitemap covering `/`, all 5 category URLs (`/?category=...`), and up to 5,000 `/books/<id>` product URLs with `<lastmod>` timestamps anchored to `FRONTEND_CANONICAL_ORIGIN`.
- **`GET /robots.txt`:** Prevents search engines from indexing raw `/api/` and Django `/admin/` paths while allowing `/sitemap.xml`.

---

## 6. Hardened Send Money MFS Gateway (`payment_gateway.py`)

FolioVerse routes **bKash**, **Nagad**, and **Rocket** orders through an HMAC-signed **Manual Send Money (`01305491964`)** approval workflow:

1. **Order Creation (`POST /api/orders/` or `POST /api/books/<id>/buy/`):** Reserves stock, leaves `payment_status='pending'`, and returns an HMAC-signed `payment_token` (30-minute TTL).
2. **`POST /api/orders/gateway-initiate/`:** Requires a valid `payment_token` or authenticated owner/admin; enforces DB `order.total_amount` (never trusts client amounts); rejects re-initiation if proof is already `PENDING_VERIFICATION` or `PAID`.
3. **`POST /api/orders/gateway-submit-payment/`:** Requires `payment_token` or owner/admin; validates 11-digit sender phone and unique `TrxID`; sets `PaymentTransaction.status = 'PENDING_VERIFICATION'` (blocking double-submission overwrites) while keeping `Order.payment_status = 'pending'`.
4. **`POST /api/orders/gateway-cancel/`:** Cancels unpaid active sessions (with `payment_token` or owner/admin auth) and restores PostgreSQL + Redis stock.
5. **Admin Verification (`POST /api/orders/<id>/update-status/`):** Only Store Admins (`is_staff`/`is_superuser`) can mark MFS payments `paid` (moving to `processing`) or reject (`cancelled` + automatic stock restoration). Legacy simulated OTP/PIN/QR endpoints are retired.

---

## 7. Security Settings & Automated Test Verification

- **CORS (`folioverse_api/settings.py`):** `CORS_ALLOW_ALL_ORIGINS = False`. When `DEBUG=False`, `PRIMARY_PRODUCTION_ORIGINS` (`https://folio-verse-three.vercel.app`, `https://folioverse.bipronathsaha.workers.dev`, `https://folioverse.pages.dev`) are preserved automatically alongside `CORS_ALLOWED_ORIGINS`.
- **Rate Throttling:** `anon: 30/min`, `user: 60/min`, `auth_anon: 10/min`, `auth_login: 5/min`, `auth_login_composite: 5/min`, `checkout_anon: 10/min`, `contact_burst: 5/min`.
- **Sanitizers (`books/serializers.py`):** `sanitize_text()` strips `<[^>]*>` and angle brackets without corrupting `&` or apostrophes; `validate_safe_url()` blocks internal/loopback/link-local SSRF URLs (`# nosec B104` retained for Bandit compliance).

Run the full verification suite:
```bash
cd backend
python manage.py test books accounts
```
Verified output: **60 tests passing (`OK`)** across `accounts.tests` (7), `books.test_security` (14), and `books.tests` (39).
