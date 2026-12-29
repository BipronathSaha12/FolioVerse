# FolioVerse — System Architecture & Scalability Document

**Document Version:** 2.0.0  
**Status:** Enterprise System Architecture Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. High-Level Architecture Overview

FolioVerse is constructed using a decoupled, defense-in-depth, highly scalable architecture:
- **Client Presentation Layer:** Single Page Application (SPA) built with React 19, React Router v7, Vite 8.4, and Tailwind CSS v4, featuring `React.lazy()` code splitting, a `3.1 KB` WebP logo, and deep linking (`/books/:id`, `/cart`, `/checkout`, `/dashboard/*`).
- **Edge & Transport Security:** Strict `CORS_ALLOWED_ORIGINS` (no wildcard regexes), `SecurityHeadersMiddleware` (`script-src 'self'`, HSTS 1-year, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`).
- **API Gateway & Throttling:** Django 5.2 and Django REST Framework (DRF) with `ExpiringTokenAuthentication` (7-day TTL), composite IP+Username login throttling (`5/min`), and checkout burst throttling (`10/min`).
- **First-Class RBAC & Zero-Trust:** Database-backed role enum (`admin`, `seller`, `buyer`), enforcing seller-only book listings, signed `payment_token` checkout sessions, and order state guards.
- **High-Concurrency Caching & Flash-Sale Engine:** Pooled Redis (zero-`PING`) Lua stock reservations paired with PostgreSQL `select_for_update()` sorted locks, Celery stale-order expiration, and signal-invalidated `taxonomy()` caching.
- **Data Layer with Read/Write Splitting:** PostgreSQL 16 (Neon Serverless) with composite `Order`/`OrderItem` indexes, `pg_trgm` GIN trigram search indexes, and `PrimaryReplicaRouter` routing catalog `Book` reads to `'replica'` while keeping auth tokens and orders on `'default'`.

```mermaid
graph TD
    Client["Client Devices (Mobile / Tablet / Desktop)"]
    ViteApp["React 19 + React Router v7 SPA (Port 5173)"]
    SecurityEdge["Edge Security (CSP / HSTS / Strict CORS)"]
    DRF["Django REST Framework API Gateway (Port 8000)"]
    Throttle["Rate Throttling (IP+Username Composite: 5/min)"]
    AuthRBAC["Token Auth & First-Class RBAC (Admin, Seller, Buyer)"]
    RedisEngine["Redis Lua Flash-Sale Inventory Engine"]
    DBRouter["Database Router (PrimaryReplicaRouter)"]
    PrimaryDB[("PostgreSQL 16 Primary (Writes & Transactions)")]
    ReplicaDB[("PostgreSQL 16 Read Replica (Catalog Browsing)")]

    Client -->|HTTPS / Deep Links| ViteApp
    ViteApp -->|REST API Requests| SecurityEdge
    SecurityEdge --> DRF
    DRF --> Throttle
    Throttle --> AuthRBAC
    AuthRBAC -->|Inventory Decrement| RedisEngine
    AuthRBAC --> DBRouter
    DBRouter -->|Transactional Writes & Orders| PrimaryDB
    DBRouter -->|Catalog SELECT & Search| ReplicaDB
    RedisEngine -.->|Compensating Rollback on Failure| PrimaryDB
```

---

## 2. Technology Stack & Enterprise Standards

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | React | 19.x | Component lifecycle & UI state management |
| **Client Routing** | React Router | 7.x | Deep-linkable routing (`/books/:id`, `/cart`, `/checkout`) |
| **Build Tooling** | Vite | 8.3.x | Lightning-fast HMR dev server & production bundling |
| **Styling** | Tailwind CSS & CSS3 | 4.x | Modern utility styling & glassmorphism tokens |
| **Icons** | Lucide React | Latest | High-fidelity, accessible iconography |
| **HTTP Client** | Axios | 1.7.x | Interceptors for token auth and unified error handling |
| **Backend Framework** | Django | 5.2.x | Core web framework, ORM, and migration engine |
| **API Framework** | Django REST Framework | 3.16.x | ModelViewSets, serializers, pagination, throttling |
| **In-Memory Cache & Lua** | Redis | 7.x+ | Flash-sale stock reservation & cache acceleration |
| **Database Engine** | PostgreSQL (Neon) | 16.x | ACID transactional storage with connection pooling |
| **Database Router** | PrimaryReplicaRouter | Custom | Read/write splitting for horizontal read scaling |
| **Python Runtime** | Python | 3.11+ | Production-grade runtime environment |

---

## 3. High-Concurrency Flash-Sale Scaling (100k+ Active Shoppers)

Traditional database updates under extreme concurrent shopping traffic cause database connection pool exhaustion and transaction lock timeouts. FolioVerse solves this with a **Two-Phase Reservation Pattern**:

### Phase 1: Redis Lua Stock Reservation
When a shopper places an order or clicks "Buy Now":
1. The backend executes an atomic Lua script in Redis.
2. If remaining stock $\ge \text{quantity}$, stock is instantly decremented in memory and the operation succeeds in $<1\text{ms}$.
3. If stock is insufficient, the request is immediately rejected with HTTP 400 without placing any load on PostgreSQL.

### Phase 2: PostgreSQL Persistence
1. Inside a PostgreSQL atomic transaction (`transaction.atomic()`):
   - The book's stock is decremented in PostgreSQL.
   - An `Order` record and corresponding `OrderItem` records are created.
   - The user and payment method are recorded.
2. **Compensating Rollback Guarantee**: If the database transaction fails (e.g. timeout or connection drop), the exception handler calls `RedisInventoryManager.rollback_stock(book_id, qty)` to immediately restore the reserved stock in Redis.

---

## 4. Database Schema & Entity Relationships

```mermaid
erDiagram
    User ||--o| UserProfile : "has profile"
    User ||--o{ Book : "lists as seller"
    User ||--o{ Order : "places as buyer"
    Book ||--o{ OrderItem : "referenced in"
    Order ||--|{ OrderItem : "contains"
    Order ||--o| PaymentTransaction : "settled via"

    UserProfile {
        enum role "admin | seller | buyer"
        string phone
        string address
    }

    Book {
        bigserial id PK
        string title
        string author
        numeric price
        date published_date
        string category
        string subcategory
        string language
        string condition
        integer stock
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
        string otp_code
        string transaction_id
    }
```

---

## 5. Security & Defense-in-Depth Specification

1. **Layer 1: Network & Edge Security**:
   - Strict `CORS_ALLOWED_ORIGINS` (no `*.vercel.app` / `*.onrender.com` wildcard regexes).
   - CSP header: `default-src 'self'; script-src 'self'` (no `'unsafe-inline'` scripts).
   - Clickjacking & MIME protection: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.
   - Transport security: Strict HTTPS redirection and 1-year HSTS header.
2. **Layer 2: API Gateway, Auth & Throttling**:
   - `ExpiringTokenAuthentication`: 7-day server-side token expiration (`AUTH_TOKEN_TTL_DAYS`), login token rotation, and logout revocation.
   - `LoginCompositeRateThrottle` (`5/minute`), `AuthAnonRateThrottle` (`10/minute`), and `CheckoutAnonRateThrottle` (`10/minute`).
3. **Layer 3: Zero-Trust Access Control & State Guards**:
   - `IsOwnerOrReadOnly`: Book mutations require authenticated `seller` or `admin` role + object ownership.
   - `IsOrderParticipantOrAdmin`: Order listings use indexed `id__in` buyer/seller subqueries; gateway sessions require HMAC-signed `payment_token` or owner auth.
   - Order state guards prevent reviving cancelled orders or downgrading paid orders; only Store Admins can verify MFS `TrxID` proofs (`01305491964`).
4. **Layer 4: CI/CD Automated Vulnerability Scanning**:
   - GitHub Actions workflow (`security-audit.yml`) runs `pip-audit`, `bandit`, `check --deploy --fail-level WARNING`, and `npm audit --audit-level=high` (`0` vulnerabilities).
