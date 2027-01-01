# FolioVerse — Technical Requirements Document (TRD)

**Document Version:** 3.0.0  
**Status:** Single-Vendor REST API & Data Contract Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Scope & Technical Objectives
Defines exact REST API contracts, database constraints, authentication/throttling policies, read/write routing, MFS gateway contracts, and automated test acceptance criteria for FolioVerse.

---

## 2. REST API Specification

### Base URLs
- **Local Dev:** `http://127.0.0.1:8000/api`
- **Production (Render):** `https://folioverse-api.onrender.com/api`

---

### 2.1 Authentication & Single-Vendor RBAC Endpoints (`/accounts/`)

#### `POST /api/register/`
- **Access:** Public (`AuthAnonRateThrottle: 10/minute`)
- **Behavior:** Forces `UserProfile.role = 'buyer'` regardless of any client-submitted `role`. Requires matching passwords (`min_length=8`).
- **Response `201 Created`:**
  ```json
  {
    "token": "<drf-token>",
    "user": {
      "id": 14,
      "username": "buyer_jane",
      "email": "jane@example.com",
      "is_staff": false,
      "is_superuser": false,
      "role": "buyer"
    }
  }
  ```

#### `POST /api/login/`
- **Access:** Public (`LoginIpRateThrottle: 5/minute`, `LoginCompositeRateThrottle: 5/minute` on `ip:username`)
- **Behavior:** Validates credentials, rotates token cleanly, and returns authoritative `user.role` (`admin` or `buyer`).

#### `GET /api/user/` & `POST /api/logout/`
- **Access:** Authenticated via `Authorization: Token <key>` (`ExpiringTokenAuthentication`, default TTL `AUTH_TOKEN_TTL_DAYS=7`).
- **`/api/logout/`:** Deletes token and flushes Django session.

---

### 2.2 Catalog Endpoints (`/api/books/`)

#### `GET /api/books/`
- **Access:** Public (`AllowAny`, routed to `'replica'` via `PrimaryReplicaRouter` when configured)
- **Pagination (`BookPagination`):** Default `page_size=10`, max `100`.
- **Filters (`BookFilter` + Search + Ordering):**
  - `category`, `subcategory` (`icontains`), `language` (`iexact`), `condition` (`iexact`), `status` (`iexact`), `author` (`icontains`), `title` (`icontains`), `in_stock` (`true`/`false`), `min_price`, `max_price`, `seller`.
  - `search`: `title`, `author`, `subcategory`, `language`, `isbn` (`pg_trgm` GIN indexed in PostgreSQL).
  - `ordering`: `price`, `-price`, `title`, `-created_at`, `published_date`, `stock`.

#### `POST /api/books/` & `PUT/PATCH/DELETE /api/books/<id>/`
- **Access:** `IsOwnerOrReadOnly` — requires authenticated `admin` or `seller` role / `is_staff` / `is_superuser` (`buyer` receives `403 Forbidden`); mutations require object ownership or `is_staff`/`is_superuser`.
- **Sanitization:** `title`, `author`, `description` strip HTML tags via `sanitize_text()`; `cover_image` enforces safe public `http`/`https` URLs via `validate_safe_url()`.

#### `POST /api/books/<id>/buy/`
- **Access:** Public / Authenticated Buyer (`CheckoutAnonRateThrottle: 10/minute` when unauthenticated)
- **Behavior:** Reserves stock via Redis Lua + sorted `select_for_update()` inside `transaction.atomic()`, creates `Order` + `OrderItem` with `payment_status='pending'` (discarding client `transaction_id`), and returns `{ order, payment_token }`.

#### `GET /api/books/taxonomy/`
- **Access:** Public (cached 300s under `TAXONOMY_CACHE_KEY`, auto-invalidated on `Book` changes).

---

### 2.3 Order & Payment Gateway Endpoints (`/api/orders/`)

| Endpoint | Method | Access & Security | Contract Highlights |
| :--- | :--- | :--- | :--- |
| `/api/orders/` | `GET` | `IsOrderParticipantOrAdmin` | Scoped cleanly via indexed subqueries (`user` or seller's books, full list for Store Admin). |
| `/api/orders/` | `POST` | Public / Buyer (`CheckoutAnonRateThrottle: 10/m`) | Multi-item `in_bulk` + sorted `select_for_update()` + `bulk_create()`; returns `{ order, payment_token }`. |
| `/api/orders/<id>/update-status/` | `POST` | Store Admin (`is_staff` for MFS `paid`) | Blocks reviving `cancelled` orders or downgrading `paid` orders; rejection restores stock. |
| `/api/orders/admin-summary/` | `GET` | Store Admin Only (`IsAdminUser`) | SQL pushdown metrics, payment breakdown (`COD`, `bKash`, `Nagad`, `Rocket`), and `pending_verifications` queue. |
| `/api/orders/pending-count/` | `GET` | Store Admin Only (`IsAdminUser`) | Returns `{"count": <int>}` from indexed `COUNT(*)` for navbar badge polling. |
| `/api/orders/seller-summary/` | `GET` | Authenticated Store Staff/Seller | Itemized order stream (merged with Store Operations). |
| `/api/orders/buyer-summary/` | `GET` | Authenticated Buyer/Admin | Scoped customer spend & genre history. |
| `/api/orders/gateway-initiate/` | `POST` | Signed `payment_token` or Owner/Admin | Enforces DB `order.total_amount`, creates 10-min MFS session for `01305491964`. |
| `/api/orders/gateway-submit-payment/` | `POST` | Signed `payment_token` or Owner/Admin | Validates 11-digit BD mobile + unique `TrxID`; sets `PENDING_VERIFICATION` lock. |
| `/api/orders/gateway-cancel/` | `POST` | Signed `payment_token` or Owner/Admin | Cancels unpaid session and restores PostgreSQL + Redis stock. |

---

### 2.4 Health, Contact & SEO Endpoints
- `GET /api/health/` & `/healthz/`: Database (`SELECT 1`) + cache verification (`200` / `503`).
- `GET /sitemap.xml` & `GET /robots.txt`: Cached XML sitemap (`SITEMAP_CACHE_KEY`, 3600s) and crawler directives.
- `POST /api/contact/`: Public inquiry submission (`contact_burst: 5/minute`); `GET /api/contact/`: Store Admin Only.

---

## 3. Data Integrity & Validation Rules

1. **PostgreSQL Check Constraints (`books/models.py`):**
   - `book_price_min_180`: `price >= 180` BDT.
   - `book_stock_non_negative`: `stock >= 0`.
2. **Automatic Stock Status Transitions:**
   - `stock == 0` $\rightarrow$ `'sold'`; `1 <= stock <= 3` $\rightarrow$ `'low_stock'`; `stock > 3` $\rightarrow$ `'available'`.
3. **Throttling Matrix (`settings.py`):**
   - `anon`: `30/minute` | `user`: `60/minute` | `auth_anon`: `10/minute` | `auth_login`: `5/minute` | `auth_login_composite`: `5/minute` | `checkout_anon`: `10/minute` | `contact_burst`: `5/minute`.

---

## 4. Automated Test Acceptance Verification (`60 Tests`)

Command: `python manage.py test books accounts` (`backend/`)

| Suite | Count | Verified Coverage | Status |
| :--- | :---: | :--- | :---: |
| **`accounts.tests`** | 7 | Public registration `buyer` lock, duplicate username `400`, login/invalid login, authoritative `UserProfile` roles, 7-day token expiry & rotation. | **OK** |
| **`books.test_security`** | 14 | CSP (`script-src 'self'`) & HSTS/frame headers, composite IP+Username `429` throttle, token rotation/logout, IDOR rejection on books/orders, mass-assignment block, XSS tag stripping, contact privacy. | **OK** |
| **`books.tests`** | 39 | Catalog filters/search/ordering, 10-per-page pagination, buyer `403` book-create block, Redis Lua + `select_for_update()` atomic stock & rollback, signed `payment_token`, `PENDING_VERIFICATION` immutability, unique `TrxID`, Admin approval/reject stock restore, Celery stale MFS cleanup, `PrimaryReplicaRouter`, cached `taxonomy()`, `pending-count`, single-vendor `seller_demo` merge, `/sitemap.xml` & `/robots.txt`. | **OK** |
| **Total Run** | **60** | **`Ran 60 tests in 63.403s — OK (0 failures, 0 skipped)`** | **PASSED** |
