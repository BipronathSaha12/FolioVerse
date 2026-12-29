# FolioVerse — Backend DRF, PostgreSQL & Redis Architecture Guide

**Document Version:** 2.0.0  
**Status:** Enterprise Backend Architecture Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Backend Architecture Overview

The FolioVerse backend is engineered using **Django 5.2** and **Django REST Framework 3.16** atop **PostgreSQL 16 (Neon Serverless)** and **Redis**. It is structured into two core modular applications:
1. `backend/accounts/`: User registration, Token Authentication, Profile management, and explicit **Role-Based Access Control (RBAC)** enum (`ADMIN`, `SELLER`, `BUYER`).
2. `backend/books/`: High-performance catalog browsing, read/write splitting, Redis-powered flash-sale inventory management, atomic checkout, mobile banking gateway suite, and SQL-pushdown dashboards for buyers, sellers, and administrators.

```text
backend/
├── accounts/
│   ├── authentication.py      # ExpiringTokenAuthentication (AUTH_TOKEN_TTL_DAYS)
│   ├── models.py              # UserProfile with first-class Role enum (ADMIN, SELLER, BUYER)
│   ├── serializers.py         # User & registration serializers (min 8-char password, role assignment)
│   ├── throttles.py           # Composite IP+Username (5/min) & checkout burst (10/min) throttles
│   ├── urls.py                # Auth routing (/api/register/, /api/login/, /api/user/, /api/logout/)
│   ├── views.py               # Auth API views with token rotation & session termination
│   └── tests.py               # Auth, RBAC, and token expiry unit tests
├── books/
│   ├── management/
│   │   └── commands/
│   │       ├── create_demo_accounts.py # Provisions admin, buyer, seller demo accounts & sample orders
│   │       ├── seed_bookstore.py       # High-speed bulk generator for 2,000 categorized books
│   │       └── seed_books.py           # Base seed script
│   ├── filters.py             # Custom django-filter FilterSet
│   ├── models.py              # Book, Order, OrderItem, ContactInquiry, PaymentTransaction + indexes
│   ├── pagination.py          # 10-item PageNumberPagination
│   ├── payment_gateway.py     # Manual Send Money MFS gateway (01305491964) & stock restore
│   ├── permissions.py         # IsOwnerOrReadOnly, IsOrderParticipantOrAdmin, IsContactManagerOrSubmitOnly
│   ├── redis_inventory.py     # Pooled Redis Lua atomic stock decrement engine & fallback lock
│   ├── serializers.py         # XSS tag-stripping serializers with locked fields
│   ├── tasks.py               # Celery beat task expiring abandoned unpaid MFS orders
│   ├── test_security.py       # Security Hardening test suite (CORS, CSP, IDOR, Throttling)
│   ├── tests.py               # Bookstore, concurrency, payment_token, and optimization test suite
│   ├── urls.py                # REST router for books, orders, payments, taxonomy, and contact
│   └── views.py               # BookViewSet, OrderViewSet, ContactViewSet with SQL-pushdown summaries
├── folioverse_api/
│   ├── db_router.py           # PrimaryReplicaRouter for read/write splitting
│   ├── settings.py            # Hardened settings (CORS, CSP, Transport, Redis cache, Multi-DB)
│   ├── middleware.py          # SecurityHeadersMiddleware (CSP, HSTS, X-Frame-Options)
│   ├── urls.py                # Root URL dispatcher
│   └── wsgi.py / asgi.py
└── manage.py
```

---

## 2. Horizontal Scaling & Data Layer

### 2.1 Read/Write Database Splitting (`db_router.py`)
To enable horizontal scalability across read replicas while guaranteeing read-your-own-writes consistency for authentication and checkout:
- **`default` (Primary Write Master)**: Handles all `INSERT`, `UPDATE`, `DELETE`, schema migrations, `select_for_update()` transactional locks, plus all reads on `auth`, `authtoken`, `accounts`, `sessions`, `Order`, `OrderItem`, `PaymentTransaction`, and `ContactInquiry`.
- **`replica` (Read Replica Pool)**: Handles read-only `Book` catalog browsing and search when `DATABASE_REPLICA_URL` is configured.
- **`PrimaryReplicaRouter`**:
  ```python
  class PrimaryReplicaRouter:
      def db_for_read(self, model, **hints):
          if hints.get('force_primary'):
              return 'default'
          is_catalog_read = (
              model._meta.app_label == 'books'
              and model._meta.model_name == 'book'
          )
          if is_catalog_read and 'replica' in settings.DATABASES:
              return 'replica'
          return 'default'

      def db_for_write(self, model, **hints):
          return 'default'

      def allow_relation(self, obj1, obj2, **hints):
          return True

      def allow_migrate(self, db, app_label, model_name=None, **hints):
          return db == 'default'
  ```

### 2.2 Redis Lua Inventory Engine & Row-Lock Consistency (`redis_inventory.py`)
To prevent lock contention and overselling during high-volume flash sales:
- **Pooled Connection (Zero-`PING` Overhead)**: `get_raw_redis_client()` reuses pooled connections directly without an extra `PING` round-trip per call.
- **Atomic Lua Script**:
  ```lua
  local current = redis.call('GET', KEYS[1])
  if not current then return -1 end
  current = tonumber(current)
  local requested = tonumber(ARGV[1])
  if current < requested then return -2 end
  return redis.call('DECRBY', KEYS[1], requested)
  ```
- **Two-Phase Reservation & Sorted `select_for_update()`**:
  1. **Phase 1 (Redis / Thread-Locked Fallback)**: Atomic stock decrement is verified in memory via Lua (or `_fallback_lock` when offline).
  2. **Phase 2 (PostgreSQL Row Guard)**: Inside `transaction.atomic()`, `Book.objects.select_for_update()` locks rows in sorted `book_id` order and decrements stock with `_skip_redis_warm = True`, preventing deadlocks and out-of-order overwrites.
  3. **Compensating Rollback & TTL**: Failed DB persistence or session cancellation rolls back stock immediately, and `expire_stale_unpaid_mfs_orders` expires abandoned unpaid MFS orders after 20 minutes.

---

## 3. First-Class Role-Based Access Control (RBAC)

FolioVerse deprecates client-side username guessing in favor of an explicit, authoritative role enum stored in the database:

```python
class UserProfile(models.Model):
    class Role(models.TextChoices):
        ADMIN = 'admin', 'Administrator'
        SELLER = 'seller', 'Book Seller'
        BUYER = 'buyer', 'Book Buyer'

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.BUYER)
    phone = models.CharField(max_length=20, blank=True, default='')
    address = models.TextField(blank=True, default='')
```

### Role Capabilities & Hierarchy:
- **`Administrator` (`admin`)**: Storewide governance, executive revenue analytics, complete order lifecycle moderation, user management, and contact message review.
- **`Book Seller` (`seller`)**: Dedicated merchant portal, catalog listing management, price floor moderation (minimum ৳180), stock replenishments, and incoming order fulfillment (`confirmed` $\rightarrow$ `processing` $\rightarrow$ `shipped` $\rightarrow$ `delivered`).
- **`Book Buyer` (`buyer`)**: Catalog browsing, multi-item persistent cart, instant buy, simulated mobile banking checkout, and personal order history.

---

## 4. Models & Database Engineering (`models.py`)

### 4.1 The `Book` Model
- Enriched with catalog taxonomy, stock constraints, pricing validation, and composite B-Tree + PostgreSQL `pg_trgm` GIN indexes (`title`, `author`, `subcategory` via migration `0010`):
  - `(category, subcategory)`
  - `(status, stock)`
  - `(author, title)`
  - `(price)`
  - `(language)`
- Automatic status recalculation upon save:
  - `stock == 0` $\rightarrow$ `sold`
  - `stock <= 3` $\rightarrow$ `low_stock`
  - `stock > 3` $\rightarrow$ `available`
- Database-level check constraints: `price >= 180` (`book_price_min_180`), `stock >= 0` (`book_stock_non_negative`).
- Signal-invalidated `taxonomy()` response caching (`TAXONOMY_CACHE_KEY`, 300s TTL).

### 4.2 The `Order` and `OrderItem` Models
- **`Order`**:
  - `order_number`: Unique business tracking identifier (`FV-ORD-<timestamp>-<rand>`).
  - `user`: Foreign key to `auth.User` (resolved strictly from `request.user` when authenticated; `None` for guest checkout).
  - Composite indexes on `(status, payment_status)`, `(payment_method, payment_status)`, `(user, -id)`, `transaction_id`, and `customer_email`.
  - State guards in `update_status()` reject reactivating `cancelled` orders or downgrading `paid` orders.
- **`OrderItem`**:
  - Captures historical pricing, book reference, quantity, line subtotal, title, author, category, cover image, with indexes on `(book, order)` and `category`.

### 4.3 The `PaymentTransaction` Model
- Session-based state machine for the Manual Send Money MFS Gateway (`01305491964`).
- Tracks `session_id` (UUID), `provider` (bKash/Nagad/Rocket), `status` (`INITIATED`, `PENDING_VERIFICATION`, `PAID`, `EXPIRED`, `FAILED`, `CANCELLED`), sender mobile (`customer_phone`), and unique `transaction_id`.

---

## 5. High-Scale SQL Pushdown Summary Endpoints

FolioVerse rejects loading full querysets into Python memory. All dashboard analytics execute at the PostgreSQL query engine level using conditional aggregation filters:

### 5.1 Store Admin Summary (`GET /api/orders/admin-summary/`)
- Permission: `IsAdminUser`.
- Returns:
  - Gross Platform Sales Volume (`Sum('total_amount')`).
  - Cleared Revenue (`Sum('total_amount', filter=Q(payment_status='paid') | Q(status='delivered'))`).
  - `pending_verifications_count` & `pending_verifications`: Submitted MFS orders (`bKash`, `Nagad`, `Rocket`) with non-empty `transaction_id` awaiting Admin approval against `01305491964`.
- Also paired with **`GET /api/orders/pending-count/`** (`IsAdminUser`), an indexed `COUNT(*)` endpoint polled by the Admin navbar badge.
  - Total Orders, Pending Fulfillments, and Completed Orders.
  - Real-time Payment Gateway Breakdown: Order count and total revenue grouped by `bKash`, `Nagad`, `Rocket`, and `COD`.
  - Catalog Health: Total catalog size, stock units, low stock count ($\le 3$), and out-of-stock count ($= 0$).
  - User Demographics: Registered buyers vs verified sellers.
  - Recent Orders: Complete order list with line items, contact info, and payment statuses.

### 5.2 Seller Portal Summary (`GET /api/orders/seller-summary/`)
- Permission: `IsAuthenticated` (Seller or Admin).
- Returns:
  - Total listed books and active inventory units.
  - Total sold copies and gross earnings attributed to this seller.
  - Pending orders requiring fulfillment.
  - Incoming order stream containing buyer name, phone, shipping address, line items, payment method, transaction ID, and current order status.

### 5.3 Buyer Dashboard Summary (`GET /api/orders/buyer-summary/`)
- Permission: `IsAuthenticated` (Scoped strictly to current user).
- Returns:
  - Total orders placed and total spent (gross vs cleared).
  - Total books ordered and cleared.
  - Database group-by aggregations of purchased books by genre/category with percentage distributions.
  - Chronological purchase history with delivery tracking states.

---

## 6. Manual Send Money MFS Gateway (`01305491964`)

FolioVerse implements an Admin-verified **bKash**, **Nagad**, and **Rocket** Send Money workflow protected by HMAC-signed `payment_token` session binding:

| Action | Endpoint | Purpose |
| :--- | :--- | :--- |
| `initiate` | `POST /api/orders/gateway-initiate/` | Validates signed `payment_token` or owner auth, creates 10-minute gateway session enforcing DB `order.total_amount`, and returns merchant number `01305491964`. |
| `submit-payment` | `POST /api/orders/gateway-submit-payment/` | Validates buyer's 11-digit sender number and unique `TrxID`, locks session to `PENDING_VERIFICATION` (blocking double-submit overwrites), and queues order for Admin verification. |
| `cancel` | `POST /api/orders/gateway-cancel/` | Cancels active unpaid session (authorized via `payment_token` or owner) and restores PostgreSQL & Redis stock. |

---

## 7. Automated Testing & Verification Suite

The backend test suite consists of **57 automated test cases** across `books.test_security`, `books.tests`, and `accounts.tests`:

```bash
cd backend
python manage.py test books accounts
```

```text
Ran 57 tests in 120.345s

OK
Destroying test database for alias 'default'...
Found 57 test(s).
System check identified no issues (0 silenced).
```

### Coverage Highlights:
- **Security Hardening (14 tests)**: IDOR cross-tenant modification rejection, IP+Username composite login rate throttling (`HTTP 429`), token rotation, Stored XSS sanitization, CSP/HSTS header enforcement, contact message zero-trust access.
- **Bookstore, Concurrency & Gateway Operations (38 tests)**: Seller-only book creation (`403` for buyers), atomic `/buy/` and cart rollback, signed `payment_token` enforcement, `PENDING_VERIFICATION` lock, duplicate `TrxID` checks, stale MFS order expiration, `PrimaryReplicaRouter` (`Book` on `replica`, auth/orders on `default`), cached `taxonomy()` invalidation, `/api/orders/pending-count/`, and order state guards.
- **Accounts & RBAC (5 tests)**: Registration (`min_length=8`), duplicate username rejection, credential validation, explicit RBAC roles, and expired token rejection (`401`).
