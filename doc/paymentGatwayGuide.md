# FolioVerse — Payment Gateway Architecture & Send Money Escrow Guide

**Document Version:** 3.0.0  
**Status:** Production Single-Vendor MFS Send Money Specification  
**Target Application:** FolioVerse Digital Bookshop (React 19 Frontend + Django REST Framework Backend)  
**Author:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Active Production Implementation (`v3.0` Manual Send Money — `01305491964`)

FolioVerse implements a hardened **Manual Send Money MFS Verification Workflow** for **bKash**, **Nagad**, and **Rocket** alongside **Cash on Delivery (COD)**. Rather than collecting sensitive banking PINs on merchant forms or allowing client-spoofed `"paid"` requests, all mobile wallet payments require a buyer-submitted Transaction ID (`TrxID`) verified by a **Store Administrator** against the official merchant number **`01305491964`**.

### 1.1 End-to-End Security & Order Lifecycle

```text
 [1. POST /api/orders/ or /api/books/<id>/buy/]
    │  • Pooled Redis Lua + sorted select_for_update() reserves stock atomically
    │  • Client-sent transaction_id discarded; payment_status forced to 'pending'
    │  • Returns order + HMAC-signed payment_token (30-min TTL)
    ▼
 [2. POST /api/orders/gateway-initiate/]  (Requires payment_token or Owner/Admin)
    │  • Enforces DB order.total_amount (blocks client price tampering)
    │  • Rejects re-initiation if PAID or PENDING_VERIFICATION
    │  • Creates 10-minute PaymentTransaction session (merchant: 01305491964)
    ▼
 [3. Buyer Sends Money to 01305491964 & Submits Proof]
    │  POST /api/orders/gateway-submit-payment/  (Requires payment_token or Owner/Admin)
    │  • Validates 11-digit BD mobile (01XXXXXXXXX) & unique alphanumeric TrxID
    │  • Sets PaymentTransaction.status = 'PENDING_VERIFICATION' (locks session)
    │  • Order.payment_status stays 'pending' (NOT falsely marked paid)
    ▼
 [4. Store Operations Dashboard Verification Queue]
    ├─► Approve Payment (Admin Only: status='processing', payment_status='paid')
    ├─► Reject Payment  (Admin Only: status='cancelled', payment_status='failed', restores stock)
    └─► Cancel / Expire (gateway-cancel OR Celery Beat 20-min TTL -> restores stock)
```

### 1.2 Security Guarantees Built Into `payment_gateway.py`, `tasks.py`, and `views.py`
1. **Zero Unauthenticated Order Enumeration or Session Hijacking:** All MFS gateway endpoints (`gateway-initiate`, `gateway-submit-payment`, `gateway-cancel`) validate either the one-time HMAC-signed `payment_token` returned on order creation or authenticated `order.user` / Store Admin (`is_staff`) ownership (`403 Forbidden` otherwise).
2. **Authoritative Database Pricing:** `initiate()` always charges `order.total_amount` from PostgreSQL and rejects tampering.
3. **`PENDING_VERIFICATION` Proof Immutability:** `TERMINAL_STATUSES` (`{'PAID', 'CANCELLED', 'FAILED', 'EXPIRED', 'PENDING_VERIFICATION'}`) prevents double-submission overwrites once a buyer's `TrxID` enters the Admin Verification Queue.
4. **Unique `TrxID` Replay Prevention:** Submitting a `transaction_id` already claimed by another `Order` or `PaymentTransaction` is rejected with `400 Bad Request`.
5. **No Stock Leaks on Cancel/Rejection/Abandonment:** Calling `gateway-cancel`, Admin rejecting a payment, or abandoning checkout without submitting a `TrxID` for $>20$ minutes (cleaned every 10 minutes by Celery task `books.tasks.expire_stale_unpaid_mfs_orders`) atomically restores both PostgreSQL and Redis stock.
6. **Legacy Simulated OTP/PIN Endpoints Retired:** Direct OTP/PIN/QR simulation routes are removed from `OrderViewSet` and `frontend/src/services/api.js`.

---

## 2. Backend & Frontend Integration Details

### 2.1 Database Model (`PaymentTransaction` in `backend/books/models.py`)
- `session_id`: UUID primary lookup key returned by `gateway-initiate`.
- `order`: FK to `Order`.
- `provider`: `'bkash'`, `'nagad'`, or `'rocket'`.
- `amount`: Authoritative BDT Decimal from `Order.total_amount`.
- `customer_phone`: Buyer's 11-digit sender mobile (`01XXXXXXXXX`).
- `status`: `'INITIATED'`, `'PENDING_VERIFICATION'`, `'PAID'`, `'EXPIRED'`, `'FAILED'`, `'CANCELLED'`.
- `transaction_id`: Submitted MFS `TrxID`.
- `expires_at`: 10-minute session deadline.

### 2.2 API Endpoints (`OrderViewSet`)

| Endpoint | Authorization | Payload | Outcome |
| :--- | :--- | :--- | :--- |
| `POST /api/orders/gateway-initiate/` | Signed `payment_token` or Owner/Admin | `{ order_id, provider, customer_phone, payment_token }` | Returns `{ session_id, merchant_number: "01305491964", amount, expires_at }`. |
| `POST /api/orders/gateway-submit-payment/` | Signed `payment_token` or Owner/Admin | `{ session_id, sender_number, transaction_id, payment_token }` | Validates format & uniqueness; marks `PENDING_VERIFICATION`; preserves `payment_status='pending'`. |
| `POST /api/orders/gateway-cancel/` | Signed `payment_token` or Owner/Admin | `{ session_id, payment_token }` | Cancels unpaid session and restores PostgreSQL + Redis stock. |
| `POST /api/orders/<id>/update-status/` | Store Admin (`is_staff` for MFS `paid`) | `{ status: "processing", payment_status: "paid" }` or `{ status: "cancelled", payment_status: "failed" }` | Approves verified MFS receipt or rejects and restores stock. |

### 2.3 Frontend Modal (`frontend/src/components/MfsGatewayModal.jsx`)
- Launches seamlessly from both `BuyBookModal.jsx` and `CheckoutPage.jsx` / `CartDrawer.jsx`, passing `{ order, paymentToken }`.
- Displays provider styling (**bKash** `#E2136E`, **Nagad** `#F7931E`, **Rocket** `#8C3494`), official **Send Money number (`01305491964`) with 1-click Copy**, payable total, countdown timer, and input form for sender mobile + `TrxID`.
- Upon submission, displays confirmation that the order is **Pending Store Admin Verification**.

---

## 3. Strategy Pattern Architectural Extensibility (`SimulatorGatewayProvider` $\rightarrow$ Direct APIs)

`backend/books/payment_gateway.py` defines an abstract `PaymentGatewayProvider` base class implemented by `SimulatorGatewayProvider`. Future upgrades to live merchant-licensed gateways—such as **SSLCommerz / AamarPay** (hosted multi-channel aggregator with IPN webhook validation) or **bKash Tokenized Checkout / Nagad Direct RSA PGW**—require only swapping in a concrete `SSLCommerzProvider` or `BKashDirectProvider` subclass implementing `initiate`, webhook verification, and `cancel`, while preserving the existing `Order`, `PaymentTransaction`, `select_for_update()`, and React UI checkout state contracts.

### Regulatory PIN Boundary
> [!CAUTION]
> **Compliance Rule:** Never build custom `<input type="password">` forms to collect a customer's mobile banking PIN on merchant servers. Real PIN/OTP verification must remain inside licensed bank-hosted pages (SSLCommerz / bKash PGW) or manual customer-initiated Send Money apps with `TrxID` reconciliation as currently implemented.
