# FolioVerse — Product Requirements Document (PRD)

**Document Version:** 3.0.0  
**Status:** Implemented (Single-Vendor Booklab Storefront)  
**Author:** FolioVerse Engineering Team  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Executive Summary
**FolioVerse** is a **Single-Vendor Digital Bookshop** and RESTful commerce platform built with Django REST Framework, PostgreSQL 16 (Neon), Redis, Celery, React 19, React Router v7, and Tailwind CSS v4. It delivers a high-contrast WCAG AA editorial catalog of **2,000+ books** across 5 genres, concurrency-safe checkout, Technical SEO for search indexing, unified Store Operations moderation, and Admin-verified MFS Send Money checkout (`01305491964`).

---

## 2. Product Vision & Goals
- **High-Readability Booklab Storefront:** Provide a clean `#ffffff` white catalog layout with `#b93f0a` burnt-orange brand chrome meeting WCAG AA ($\ge 4.5\text{:1}$) contrast ratios across every badge, header, sidebar, card, button, and toast alert.
- **Single-Vendor Clarity:** Consolidate store administration and book merchandising under a unified **Store Operations (`admin`)** role while keeping public customer sign-ups cleanly restricted to **Buyers (`buyer`)**.
- **Search Engine Discoverability (Technical SEO):** Expose clean canonical URLs (`/books/:id`), Schema.org JSON-LD (`BookStore`, `Book`, `ItemList`, `BreadcrumbList`), dynamic XML book sitemaps, and `noindex` isolation on cart/checkout/dashboard pages.
- **Concurrency & Inventory Accuracy:** Eliminate overselling and abandoned-checkout stock leaks via Redis Lua atomic reservations, sorted PostgreSQL `select_for_update()` row locks, and periodic Celery stale-order expiration.
- **Trustworthy Manual MFS Payment Verification:** Allow shoppers to pay via bKash, Nagad, Rocket (`01305491964`) or Cash on Delivery while guaranteeing orders only become `paid` after Store Admin verification of `TrxID`.

---

## 3. User Personas & Journeys

### Persona A: Customer / Book Buyer
- **Goal:** Browse 2,000+ books across Bengali & English Literature, Science, Technology, Fiction, and Music, add multiple items to cart, pay via MFS or COD, and track fulfillment.
- **Journey:**
  1. Visits storefront `/` (anonymous browsing supported) or signs up via **Create Account** (enforced `buyer` role).
  2. Filters by genre/subcategory via `CategorySidebar` or `FilterBar`, switches between Grid and List view, or deep-links to `/books/:id`.
  3. Checks out via `BuyBookModal`, `CartDrawer`, or `/checkout`.
  4. For bKash/Nagad/Rocket, sends money to `01305491964`, submits sender phone and `TrxID`, and tracks verification/delivery inside **Buyer Dashboard** (`/dashboard/buyer`).

### Persona B: Single-Vendor Store Operator (Admin / Manager)
- **Goal:** Maintain catalog stock and pricing, verify incoming Send Money payments, fulfill orders, and respond to customer inquiries.
- **Journey:**
  1. Signs in via standard login (no UI demo credentials shown; accounts provisioned securely via CLI `create_demo_accounts`).
  2. Opens **Store Dashboard** (`/dashboard/admin` or `/dashboard/seller`, unified into `AdminDashboardModal`) with live pending-approval badge counter.
  3. Verifies incoming `TrxID` proofs in the **Send Money Verification Queue** (**Approve Payment** or **Reject & Restore Stock**).
  4. Restocks inventory (`+5 Restock`), enforces minimum **৳180** pricing, edits/adds books via **Add Book**, and advances shipments (`processing` $\rightarrow$ `shipped` $\rightarrow$ `delivered`).

---

## 4. Functional Requirements

### 4.1 Five-Genre Book Catalog & Pagination
1. **Literature & Novel** (*Bengali Literature*, *English Literature*, *World Classics*, *Poetry & Plays*)
2. **Science** (*Physics*, *Astronomy & Cosmology*, *Biology & Genetics*, *Computer Science*)
3. **Technology** (*Artificial Intelligence & ML*, *Software Architecture*, *Web & Cloud Engineering*)
4. **Fiction** (*Fantasy & Magic*, *Science Fiction*, *Mystery & Detective*, *Psychological Thriller*)
5. **Music** (*Music Theory & Composition*, *Biographies & Memoirs*, *Instruments & Performance*)
- **10-Per-Page Sliding Window Pagination:** `BookPagination` serves 10 books per page across 200+ pages with direct page jump controls.

### 4.2 Booklab Storefront UI & Navigation
- **Two-Tier Header (`Navbar.jsx`):** White top bar with live catalog count, unified open-book `/favicon.svg?v=2` brand logo matching browser tabs, account summary, and shopping cart; full-width `#b93f0a` secondary nav bar with `Home`, `Genres`, `Literature`, Admin-only `Add Book` and `Store Dashboard`, Buyer-only `Buyer Dashboard`, `Contact`, and inline search bar.
- **No Theme Switcher or Demo Shortcuts:** Locked single white Booklab palette; zero hardcoded test credentials rendered on public UI components.
- **Responsive Drawer:** Mobile navigation `< 1024px` mirrors search, cart, role-appropriate dashboard link, and genre pills with $\ge 44\text{px}$ tap targets.

### 4.3 Technical SEO & Sitemaps
- Dynamic per-route metadata via `<SeoHead />` (`BookStore`, `WebSite`, `CollectionPage`, `ItemList`, `Book`+`Offer`, `BreadcrumbList`).
- Public `robots.txt`, static `sitemap.xml`, and Render `/sitemap.xml` proxied cleanly at `/sitemap-books.xml`.

### 4.4 Contact Inquiry Routing
- **Contact Modal (`POST /api/contact/`):** Captures customer inquiry details (throttled `5/min` burst), persisted for Admin review in the **Messages & Inquiries** dashboard tab alongside direct contact links (`+8801559503222`, `contact@folioverse.com`).

---

## 5. Non-Functional Requirements
- **Performance & Cold-Start Resilience:** Code-split lazy routes/modals, GIN trigram indexes (`pg_trgm`), `PrimaryReplicaRouter` read/write separation, `60s` Axios timeout with 2x `GET` retries for serverless wake-up tolerance.
- **Data Integrity:** PostgreSQL `CHECK` constraints (`price >= 180`, `stock >= 0`), sorted `select_for_update()` locking, HMAC-signed `payment_token`, and Celery 20-minute stale MFS cleanup.
- **Accessibility & Security:** WCAG AA contrast ratios ($\ge 4.5\text{:1}$), crisp light `Toast` cards, expiring tokens (`AUTH_TOKEN_TTL_DAYS=7`), strict CORS, `script-src 'self'` CSP, and automated CI security checks (`0` high npm/Python advisories).
