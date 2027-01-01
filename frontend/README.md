# FolioVerse — Frontend Web Client

[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![React Router](https://img.shields.io/badge/React_Router-v7-CA4245?style=for-the-badge&logo=react-router&logoColor=white)](https://reactrouter.com/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

The official React frontend for **FolioVerse**, a single-vendor digital bookshop powered by Django REST Framework and PostgreSQL. Features the WCAG AA **Booklab Storefront UI**, Technical SEO (`<SeoHead />` + JSON-LD + sitemaps), lazy-loaded routes and modals, unified Store Operations moderation, and Admin-verified MFS Send Money checkout (`01305491964`).

---

## Key Features

- **Booklab Single-Theme Editorial UI:** High-contrast white `#ffffff` canvas, burnt-orange `#b93f0a` two-tier navbar and category sidebar ($\ge 4.5\text{:1}$ WCAG AA contrast), warm `#fff5ef` hover states without grey washouts, Grid/List catalog views, crisp light `Toast` notifications, and unified `/favicon.svg?v=2` + `favicon.ico?v=2` branding.
- **Single-Vendor Role Routing (`AuthContext.jsx`):**
  - Store Admin (`admin`, legacy `seller_demo` merged): Opens unified **Store Operations Dashboard** across both `/dashboard/admin` and `/dashboard/seller`, with live Send Money `TrxID` verification banner and lightweight `/api/orders/pending-count/` polling.
  - Customers (`buyer`): Public signup creates buyer accounts cleanly with access to `/books/:id`, `/cart`, `/checkout`, and **Buyer Dashboard** (`/dashboard/buyer`); storefront modals never expose demo credentials or 1-click admin logins.
- **Technical SEO & Cold-Start Resilience:** Dynamic Schema.org JSON-LD (`SeoHead.jsx`), `noindex` protection on `/cart`, `/checkout`, and `/dashboard/*`, Vercel `/sitemap-books.xml` rewrite, and Axios (`timeout: 60000ms`) with 2 automatic `GET` retries for serverless wake-up tolerance.

---

## Project Structure

```text
frontend/
├── index.html                  # SEO metadata, fonts & cache-busted favicons (?v=2)
├── vercel.json                 # Vercel SPA rewrites + /sitemap-books.xml proxy
├── wrangler.jsonc              # Cloudflare Workers Static Assets deployment config
├── public/                     # Unified favicon.svg, favicon.ico, apple-touch-icon.png, robots.txt, sitemap.xml
└── src/
    ├── components/             # Navbar, HeroSection, CategorySidebar, FilterBar, BookGrid, BookCard,
    │                           # SeoHead, AdminDashboardModal, BuyerDashboardModal, MfsGatewayModal, Toast, etc.
    ├── context/                # AuthContext & CartContext
    ├── pages/                  # Lazy-loaded HomePage, BookDetailPage, CartPage, CheckoutPage, Dashboards
    ├── services/api.js         # Centralized Axios client (60s timeout + GET retries)
    ├── App.jsx                 # React Router v7 routes & lazy modal orchestrator
    ├── index.css               # Booklab UI variables & WCAG AA contrast styling
    └── main.jsx
```

---

## Local Development & Verification

```bash
cd frontend

npm install
npm run dev      # http://localhost:5173
npm run lint     # oxlint static check (0 errors)
npm run build    # Production bundle in frontend/dist/
```

Optional edge static deploy to Cloudflare Workers:
```bash
npx wrangler deploy
```

---

## Environment Variables

Create `frontend/.env` for local overrides (defaults automatically to `http://127.0.0.1:8000/api` in `npm run dev` and `https://folioverse-api.onrender.com/api` in production builds):
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api
```
