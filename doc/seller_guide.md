# FolioVerse — Store Operations & Admin Fulfillment Guide

**Document Version:** 3.0.0  
**Target Audience:** Single-Vendor Store Administrators & Fulfillment Operators  
**Authority / Engineering Lead:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Executive Summary (Single-Vendor Unification)

FolioVerse operates as a streamlined **Single-Vendor Digital Bookshop**. Store Administration and Store Selling have been merged into a single authoritative role (**Store Operations / Admin**, `UserProfile.Role.ADMIN` + `is_staff=True`).

- **Unified Operations Dashboard:** Both `/dashboard/admin` and `/dashboard/seller` load the unified **`AdminDashboardModal` (`Store Operations Dashboard`)**.
- **Shared Permissions (`admin` & `seller_demo`):** Legacy `seller_demo` has been promoted to Store Admin privileges (`accounts/migrations/0002_merge_seller_demo_to_store_admin.py` and `create_demo_accounts.py`), so store operators share identical capabilities across catalog creation, inventory replenishment, order fulfillment, customer inquiry management, and **bKash / Nagad / Rocket Send Money (`01305491964`) payment verification**.
- **Customer Boundary:** Public registration (`POST /api/register/`) creates `buyer` accounts only; buyers cannot list books (`403 Forbidden`) and see only **Buyer Dashboard** (`/dashboard/buyer`).

---

## 2. Store Operator Access

Storefront authentication dialogs do **not** expose test credentials or 1-click admin buttons. Operator accounts are provisioned exclusively via CLI (`backend/books/management/commands/create_demo_accounts.py`):

```bash
cd backend
python manage.py create_demo_accounts
```

Sign in via **Sign In** using a provisioned Store Admin account (`admin` or `seller_demo`). Once signed in:
- The Top Bar displays your username with a verified **Store Admin** badge.
- The burnt-orange Booklab navigation bar (`#b93f0a`) displays **Add Book** and **Store Dashboard** (alongside an automatic live count badge of pending Send Money verifications polled from `/api/orders/pending-count/`).
- On mobile (`< 1024px`), tap **Add** in the header or open the slide-out drawer and tap **Store Admin Dashboard**.

---

## 3. Store Operations Dashboard (`AdminDashboardModal`)

The dashboard exposes four operational tabs powered by `/api/orders/admin-summary/`:

### 3.1 Tab 1: Overview & Metrics
- **Send Money Verification Queue (Pinned Top Alert):** Displays every submitted bKash/Nagad/Rocket order containing a customer `TrxID` awaiting check against official merchant number **`01305491964`**, with 1-click **Approve Payment** and **Reject & Restore Stock** actions.
- **Revenue & Orders:** Gross Platform Volume, Cleared Revenue (`paid` MFS + `delivered` COD), Marketplace Orders, and Catalog & Stock totals.
- **Catalog Health & Store Summary:** Low Stock Alert ($\le 3$ units), Out of Stock ($0$ units), Active Buyers count, **Store Operations** (`Single Store • Unified Seller & Admin Panel`), **Payment Method Settlement Breakdown** (`COD`, `BKASH`, `NAGAD`, `ROCKET`), and 5-genre catalog distribution bars.

### 3.2 Tab 2: Inventory Management
- Live catalog search by title or author and stock status filter (`Available In-Stock`, `Low Stock (<= 3)`, `Sold Out`).
- **Quick `+5 Restock`:** Adds 5 units directly to PostgreSQL stock and invalidates cached `taxonomy()` totals.
- **Edit & Delete Controls:** Modify title, price (minimum **৳180.00** DB check constraint), category/subcategory, condition, description, stock, or safe HTTPS cover image URL, or delete discontinued titles.

### 3.3 Tab 3: Orders & Transactions
Displays real-time customer orders retrieved from PostgreSQL:
1. **Customer & Delivery Info:** `order_number`, customer full name, email, contact phone, and delivery address.
2. **Payment Method & `TrxID` Status:** Method badge (`bkash`, `nagad`, `rocket`, `cod`), clearance badge (`PAID` vs `PENDING` vs `FAILED`), and buyer-submitted `transaction_id`.
3. **Line Items:** Ordered books, quantities, unit prices, and subtotals.

#### Fulfillment & Payment Moderation Lifecycle

```mermaid
graph LR
    PendingMFS["Confirmed + Pending MFS (TrxID Submitted)"] -->|Admin: Approve Payment| ProcessingPaid["Processing + Paid"]
    PendingMFS -->|Admin: Reject Payment| Cancelled["Cancelled (Stock Restored)"]
    COD["Confirmed + COD"] -->|Mark Processing| ProcessingCOD["Processing"]
    ProcessingPaid -->|Mark Shipped| Shipped["Shipped"]
    ProcessingCOD -->|Mark Shipped| Shipped
    Shipped -->|Mark Delivered| Delivered["Delivered (Revenue Cleared)"]
```

- Order state guards (`OrderViewSet.update_status()`) prevent re-opening `cancelled` orders or downgrading `paid` payments back to `pending`.
- Only Store Admins (`is_staff` / `is_superuser`) can confirm MFS `paid` settlements or reject pending MFS orders with automatic PostgreSQL + Redis stock restoration.

### 3.4 Tab 4: Messages & Inquiries
- Lists customer inquiries submitted through the storefront **ContactModal** (`GET /api/contact/`, restricted to `IsAdminUser`), with sender contact details and reply links.
