# FolioVerse — Frontend React 19, Booklab UI & Technical SEO Guide

**Document Version:** 3.0.0  
**Status:** Component, Routing, Accessibility & SEO Specification  
**Authority / Owner:** Bipronath Saha (bipronathsaha@gmail.com)

---

## 1. Frontend Architectural Overview

The FolioVerse frontend is built with **React 19 (`^19.3.1`)**, **React Router v7 (`^7.18.5`)**, **Vite 8 (`^8.3.4`)**, **Tailwind CSS v4 (`^4.3.3`)**, and **Axios (`^1.20.0`)**. It adopts the crisp white **Booklab Storefront Theme** with WCAG AA color contrast ($\ge 4.5\text{:1}$), unified open-book branding across tab favicon and navigation, dynamic **Technical SEO** (`<SeoHead />` + JSON-LD + sitemaps), lazy-loaded routes/modals, and cold-start resilient API retries.

```text
frontend/
├── index.html                          # SEO fallback meta, BookStore JSON-LD, Lora/Plus Jakarta/JetBrains fonts, ?v=2 favicons
├── package.json                        # react, react-router-dom, axios, lucide-react, tailwindcss, vite, oxlint
├── vercel.json                         # Proxies /sitemap-books.xml -> Render /sitemap.xml + SPA fallback rewrite
├── wrangler.jsonc                      # Cloudflare Workers Static Assets deployment config (./dist, SPA handling)
├── public/
│   ├── favicon.svg                     # Burnt-orange (#b93f0a) open-book mark (shared by Navbar logo)
│   ├── favicon.ico                     # Binary multi-resolution ICO (16x16, 32x32, 48x48)
│   ├── apple-touch-icon.png            # 180x180 iOS touch icon
│   ├── robots.txt                      # Allows /, /books/; disallows /cart, /checkout, /dashboard/
│   └── sitemap.xml                     # Storefront & category sitemap
└── src/
    ├── App.jsx                         # React Router v7 routes, React.lazy() modals, route-aware initial catalog fetch
    ├── index.css                       # Booklab light-theme variables, WCAG AA contrast overrides, zero grey hover system
    ├── main.jsx                        # React root mount wrapped in AuthProvider, CartProvider & BrowserRouter
    ├── context/
    │   ├── AuthContext.jsx             # Single-vendor RBAC helpers: isAdmin, isSeller, canManageBooks, login, register, logout
    │   └── CartContext.jsx             # Memoized persistent cart state (localStorage, subtotal, drawer open/close)
    ├── services/
    │   └── api.js                      # Axios client (timeout: 60000ms, 2x automatic GET retries on 502/503/504/timeout)
    ├── pages/
    │   ├── HomePage.jsx                # Storefront hero + 2-column Booklab CategorySidebar + BookGrid layout
    │   ├── BookDetailPage.jsx          # /books/:id with Book + Offer + BreadcrumbList JSON-LD & instant checkout
    │   ├── CartPage.jsx                # /cart full-page cart (noindex, nofollow)
    │   ├── CheckoutPage.jsx            # /checkout order & payment_token MFS launcher (noindex, nofollow)
    │   ├── AdminDashboardPage.jsx      # /dashboard/admin rendering unified AdminDashboardModal
    │   ├── SellerDashboardPage.jsx     # /dashboard/seller rendering unified AdminDashboardModal (single-vendor merge)
    │   └── BuyerDashboardPage.jsx      # /dashboard/buyer rendering BuyerDashboardModal
    └── components/
        ├── Navbar.jsx                  # 2-tier Booklab header (white top bar + #b93f0a nav bar + search + lightweight badge poll)
        ├── HeroSection.jsx             # Editorial Booklab bookshelf hero + Admin-only Add New Book CTA
        ├── CategorySidebar.jsx         # Left #b93f0a "All Categories" accordion + "Refine Search" stock & language filters
        ├── FilterBar.jsx               # Quick genre chips, Grid/List viewMode toggle & sort dropdown
        ├── BookGrid.jsx                # Responsive Grid/List layout with skeleton loaders & cold-start retry UI
        ├── BookCard.jsx                # Supports both 3:4 portrait Grid card and horizontal List row card
        ├── Pagination.jsx              # 10-per-page sliding window pagination & page jump
        ├── SeoHead.jsx                 # Dynamic title, meta description, robots, canonical, Open Graph, Twitter & JSON-LD
        ├── Toast.jsx                   # Crisp light notification cards (#f4fbf6/#fdf4f5/#fffaf0/#fff7f2) with #111111 text
        ├── AuthModal.jsx               # Clean Customer Registration ("Create Account") & Sign In (zero UI demo credentials)
        ├── AdminDashboardModal.jsx     # Unified Store Operations Dashboard (metrics, TrxID queue, inventory, orders, inquiries)
        ├── BuyerDashboardModal.jsx     # Buyer purchase history & genre spend breakdown
        ├── MfsGatewayModal.jsx         # Manual Send Money MFS modal (01305491964 Copy, sender phone & TrxID proof form)
        ├── CartDrawer.jsx              # Lazy slide-out cart drawer
        ├── BuyBookModal.jsx            # Atomic instant-buy dialog launching MFS gateway with signed payment_token
        ├── BookModal.jsx / SellBookModal.jsx / BookDetailModal.jsx / ContactModal.jsx / DeleteConfirmModal.jsx
```

---

## 2. Booklab Storefront UI & WCAG AA Standards (`index.css`, `Toast.jsx`)

FolioVerse intentionally removed legacy dark slate themes and user theme-switching controls to provide a single high-readability **Booklab Editorial Theme**:

- **Color Palette & Contrast ($\ge 4.5\text{:1}$ AA Verified):**
  - Canvas & Cards: `#ffffff` background, `#1e1e1e` primary text, `#595959` muted metadata.
  - Primary Accent & Nav Bar: `#b93f0a` (burnt orange) paired with `#ffffff` ink ($\ge 5.01\text{:1}$ contrast) and hover `#9a3408`.
  - Primary Action Buttons: `.btn-dark-cta` (`#111111` background, `#ffffff` ink, shifting to `#b93f0a` on hover).
  - Warm Hover System: Hovering light controls shifts cleanly to `#fff5ef` with `#111111` ink and `#d97a4a` borders—eliminating grey hover washouts and low-contrast orange-on-grey text.
- **Readable Toast Notifications (`Toast.jsx`):**
  - Crisp light semantic backgrounds (`#f4fbf6` success, `#fdf4f5` error, `#fffaf0` warning, `#fff7f2` info) with `#111111` titles and `#333333` body copy.
- **Unified Open-Book Logo & Favicons:**
  - `Navbar.jsx` renders `/favicon.svg?v=2` directly beside `FolioVerse BOOKSHOP`, matching the browser tab `favicon.ico?v=2` and `favicon.svg?v=2`.

---

## 3. Single-Vendor Navigation & Dashboard Unification

In accordance with the single-vendor storefront consolidation (`AuthContext.jsx`):
- `isAdmin`, `isSeller`, and `canManageBooks` evaluate to `true` whenever `user.role === 'admin' || user.role === 'seller' || user.is_staff || user.is_superuser`.
- **Store Admin Experience (`admin`, `seller_demo`):**
  - Sees **Add Book** and **Store Dashboard** (with live pending Send Money count badge) in `Navbar.jsx`, plus **Add New Book** in `HeroSection.jsx`.
  - Navigating to `/dashboard/admin` or `/dashboard/seller` loads the same unified **`AdminDashboardModal`** (`Store Operations Dashboard • Single-Vendor Live DB`), combining revenue analytics, **Send Money Verification Queue** (`01305491964`), inventory management (`+5 Restock`, Edit, Delete), order fulfillment transitions (`confirmed` $\rightarrow$ `processing` $\rightarrow$ `shipped` $\rightarrow$ `delivered`), and contact inquiry review.
- **Buyer Experience (`buyer`):**
  - Public signup (`AuthModal.jsx`) registers customer accounts only (`Create Account`).
  - No `"1-Click Demo Login"` buttons or hardcoded credentials appear in the storefront UI.
  - Buyers see **Buyer Dashboard** (`/dashboard/buyer`) and purchasing actions (`Add To Cart`, `Buy`), without book creation controls.

---

## 4. Technical SEO Architecture (`SeoHead.jsx`, `vercel.json`)

- **Indexable Storefront & Product Routes:**
  - `/` emits `BookStore` + `WebSite` (`SearchAction`) + `CollectionPage` + `ItemList` JSON-LD and updates `<title>`, `<meta name="description">`, and `<link rel="canonical">` dynamically when browsing categories (`/?category=...`).
  - `/books/:id` emits `Book` + `Offer` (`priceCurrency: "BDT"`, availability mapped to live stock) + `BreadcrumbList` JSON-LD alongside `og:type="book"` and `book:isbn` / `book:author` tags.
- **Private & Transactional Routes:** `/cart`, `/checkout`, `/dashboard/buyer`, `/dashboard/seller`, and `/dashboard/admin` set `robots="noindex, nofollow"`.
- **Crawling & Sitemaps:** `frontend/public/robots.txt` directs bots to `/sitemap.xml` and `/sitemap-books.xml` (proxied via `vercel.json` to Render's cached Django XML book sitemap).

---

## 5. Performance, Code Splitting & Cold-Start Resilience

- **Route & Modal Code Splitting:** `BookDetailPage`, `CartPage`, `CheckoutPage`, dashboard pages, and heavy modals (`AdminDashboardModal`, `CartDrawer`, `MfsGatewayModal`, `BuyBookModal`, `AuthModal`, etc.) load lazily via `React.lazy()` + `<Suspense>`.
- **Route-Aware Initial Catalog Fetch:** `App.jsx` fetches `GET /api/books/` page 1 only on `/` rather than over-fetching on deep-linked `/books/:id`, `/cart`, `/checkout`, or dashboard paths.
- **Visibility-Aware Notification Polling:** When signed in as Store Admin, `Navbar.jsx` polls lightweight `GET /api/orders/pending-count/` every `60000 ms` only when `document.visibilityState !== 'hidden'`.
- **Cold-Start Tolerance (`services/api.js`):** Configures `timeout: 60000` (60s) and automatically retries failed idempotent `GET` requests up to 2 times (`2s`, `4s` backoff) to bridge Render/Neon serverless spin-up delays without flashing premature offline errors.
