import React, { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider, useCart } from './context/CartContext';
import { bookService } from './services/api';
import { Navbar } from './components/Navbar';
import { CategorySidebar } from './components/CategorySidebar';
import { HeroSection } from './components/HeroSection';
import { FilterBar } from './components/FilterBar';
import { BookGrid } from './components/BookGrid';
import { Pagination } from './components/Pagination';
import { ToastContainer } from './components/Toast';
import { SeoHead } from './components/SeoHead';
import { RefreshCw, Mail, Phone, Home, ChevronRight } from 'lucide-react';

// Lazy-loaded routes and modals for fast initial bundle delivery
const BookDetailPage = lazy(() => import('./pages/BookDetailPage').then((m) => ({ default: m.BookDetailPage })));
const CartPage = lazy(() => import('./pages/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const SellerDashboardPage = lazy(() => import('./pages/SellerDashboardPage').then((m) => ({ default: m.SellerDashboardPage })));
const BuyerDashboardPage = lazy(() => import('./pages/BuyerDashboardPage').then((m) => ({ default: m.BuyerDashboardPage })));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const BookModal = lazy(() => import('./components/BookModal').then((m) => ({ default: m.BookModal })));
const BookDetailModal = lazy(() => import('./components/BookDetailModal').then((m) => ({ default: m.BookDetailModal })));
const BuyBookModal = lazy(() => import('./components/BuyBookModal').then((m) => ({ default: m.BuyBookModal })));
const SellBookModal = lazy(() => import('./components/SellBookModal').then((m) => ({ default: m.SellBookModal })));
const ContactModal = lazy(() => import('./components/ContactModal').then((m) => ({ default: m.ContactModal })));
const DeleteConfirmModal = lazy(() => import('./components/DeleteConfirmModal').then((m) => ({ default: m.DeleteConfirmModal })));
const CartDrawer = lazy(() => import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer })));

function RouteLoadingFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-16 flex items-center justify-center">
      <div className="flex items-center gap-3 text-sm font-semibold text-slate-400">
        <RefreshCw className="w-5 h-5 animate-spin text-cyan-400" />
        <span>Loading view...</span>
      </div>
    </div>
  );
}

function CatalogHome({
  totalBooks,
  canManageBooks,
  setSellModalOpen,
  categoryFilter,
  setCategoryFilter,
  subcategoryFilter,
  setSubcategoryFilter,
  languageFilter,
  setLanguageFilter,
  viewMode,
  setViewMode,
  setCurrentPage,
  fetchBooks,
  loading,
  currentPage,
  totalPages,
  searchQuery,
  setSearchQuery,
  inStockOnly,
  setInStockOnly,
  ordering,
  setOrdering,
  handleResetFilters,
  books,
  onViewBook,
  onBuyBook,
  setBookModal,
  setDeleteModal,
  isAuthenticated,
  isAdmin,
  apiConnected,
  handleRequireAuth,
  handleSeedDatabase,
  isSeeding,
}) {
  const seoTitle = categoryFilter
    ? `${subcategoryFilter || categoryFilter} Books | FolioVerse Bookshop`
    : 'FolioVerse | Literary Bookshop & Online Book Catalog';

  const seoDescription = categoryFilter
    ? `Browse ${totalBooks || ''} curated ${subcategoryFilter || categoryFilter} books at FolioVerse Digital Bookshop with live stock and fast checkout.`
    : 'Explore 2,000+ curated books at FolioVerse Digital Bookshop across Bengali & English Literature, Science, Technology, Fiction, and Music with live stock and instant checkout.';

  const canonicalPath = categoryFilter
    ? `/?category=${encodeURIComponent(categoryFilter)}`
    : '/';

  const homeSchemas = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://folio-verse-three.vercel.app';
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'BookStore',
        name: 'FolioVerse Bookshop',
        url: `${origin}/`,
        email: 'contact@folioverse.com',
        telephone: '+8801559503222',
        priceRange: '৳৳',
        description: seoDescription,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: seoTitle,
        description: seoDescription,
        url: `${origin}${canonicalPath}`,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: books.length,
          itemListElement: books.slice(0, 10).map((b, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: `${origin}/books/${b.id}`,
            name: b.title,
          })),
        },
      },
    ];
  }, [books, seoTitle, seoDescription, canonicalPath]);

  return (
    <main className="flex-1 bg-white">
      <SeoHead
        title={seoTitle}
        description={seoDescription}
        canonicalPath={canonicalPath}
        jsonLd={homeSchemas}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-6 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Booklab Left Sidebar: All Categories + Refine Search */}
          <div className="hidden lg:block lg:col-span-3">
            <CategorySidebar
              categoryFilter={categoryFilter}
              subcategoryFilter={subcategoryFilter}
              onSelectCategory={(cat) => {
                setCategoryFilter(cat);
                setCurrentPage(1);
              }}
              onSelectSubcategory={(sub) => {
                setSubcategoryFilter(sub);
                setCurrentPage(1);
              }}
              inStockOnly={inStockOnly}
              onInStockToggle={(val) => {
                setInStockOnly(val);
                setCurrentPage(1);
              }}
              languageFilter={languageFilter}
              onLanguageChange={(lang) => {
                setLanguageFilter(lang);
                setCurrentPage(1);
              }}
              onResetFilters={handleResetFilters}
            />
          </div>

          {/* Booklab Main Content Column */}
          <div className="lg:col-span-9 min-w-0">
            {/* Breadcrumb Bar */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#666666] mb-4">
              <Link
                to="/"
                onClick={() => handleResetFilters()}
                className="hover:text-[#b93f0a] flex items-center gap-1 transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Books</span>
              </Link>
              {categoryFilter && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 opacity-50" />
                  <Link
                    to={`/?category=${encodeURIComponent(categoryFilter)}`}
                    onClick={() => {
                      setSubcategoryFilter('');
                      setCurrentPage(1);
                    }}
                    className="hover:text-[#b93f0a] font-medium transition-colors"
                  >
                    {categoryFilter}
                  </Link>
                </>
              )}
              {subcategoryFilter && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 opacity-50" />
                  <span className="text-[#b93f0a] font-semibold">{subcategoryFilter}</span>
                </>
              )}
            </nav>

            {/* Booklab Promotional Banner */}
            <HeroSection
              totalBooks={totalBooks}
              canManageBooks={canManageBooks}
              onOpenSellBook={() => setSellModalOpen(true)}
            />

            {/* Catalog Section */}
            <section id="catalog" aria-labelledby="catalog-heading">
              <div className="flex items-center justify-between border-b border-[#eeeeee] pb-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="catalog-heading" className="font-serif text-xl sm:text-2xl font-bold text-[#1e1e1e] tracking-tight">
                      {subcategoryFilter || categoryFilter || 'Books'}
                    </h2>
                    <button
                      onClick={fetchBooks}
                      disabled={loading}
                      aria-label="Refresh book catalog"
                      className="p-1.5 rounded-sm text-[#595959] hover:text-[#b93f0a] hover:bg-[#fff5ef] transition-colors"
                      title="Refresh books list"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#b93f0a]' : ''}`} />
                    </button>
                  </div>
                  <p className="text-xs text-[#595959] mt-1">
                    Curated verified books with real-time stock tracking across Bengali &amp; English editions.
                  </p>
                </div>

                <div className="text-xs text-[#595959] shrink-0">
                  Page <span className="font-bold text-[#1e1e1e]">{currentPage}</span> of{' '}
                  <span className="font-bold text-[#1e1e1e]">{totalPages || 1}</span>
                </div>
              </div>

              {/* Refine Search Chips + Grid/List View Toggle + Sort Toolbar */}
              <FilterBar
                searchQuery={searchQuery}
                onSearchChange={(val) => {
                  setSearchQuery(val);
                  setCurrentPage(1);
                }}
                categoryFilter={categoryFilter}
                onCategoryChange={(cat) => {
                  setCategoryFilter(cat);
                  setCurrentPage(1);
                }}
                subcategoryFilter={subcategoryFilter}
                onSubcategoryChange={(sub) => {
                  setSubcategoryFilter(sub);
                  setCurrentPage(1);
                }}
                inStockOnly={inStockOnly}
                onInStockToggle={(val) => {
                  setInStockOnly(val);
                  setCurrentPage(1);
                }}
                ordering={ordering}
                onOrderingChange={(val) => {
                  setOrdering(val);
                  setCurrentPage(1);
                }}
                onResetFilters={handleResetFilters}
                totalResults={totalBooks}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
              />

              {/* Book Cards Grid / List */}
              <BookGrid
                books={books}
                loading={loading}
                onViewBook={onViewBook}
                onBuyBook={onBuyBook}
                onEditBook={(book) => setBookModal({ open: true, book })}
                onDeleteBook={(book) => setDeleteModal({ open: true, book })}
                isAuthenticated={isAuthenticated}
                isAdmin={isAdmin}
                apiConnected={apiConnected}
                onRequireAuth={handleRequireAuth}
                onResetFilters={handleResetFilters}
                onRetryConnection={fetchBooks}
                onSeedDatabase={handleSeedDatabase}
                isSeeding={isSeeding}
                viewMode={viewMode}
              />

              {/* Pagination Controls */}
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalCount={totalBooks}
                pageSize={10}
                onPageChange={(page) => {
                  setCurrentPage(page);
                  window.scrollTo({ top: 220, behavior: 'smooth' });
                }}
              />
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}

function FolioVerseContent() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isAdmin, canManageBooks } = useAuth();
  const { addToCart, isCartOpen, toastMessage } = useCart();

  // Books state
  const [books, setBooks] = useState([]);
  const [totalBooks, setTotalBooks] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(() => Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1));
  const [loading, setLoading] = useState(true);

  // Search & Taxonomy Filter states initialized from URL search params for crawlability & bookmarks
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('search') || '');
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get('category') || '');
  const [subcategoryFilter, setSubcategoryFilter] = useState(() => searchParams.get('subcategory') || '');
  const [languageFilter, setLanguageFilter] = useState(() => searchParams.get('language') || '');
  const [viewMode, setViewMode] = useState('grid');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [ordering, setOrdering] = useState('');

  // Sync URL query params when user navigates via semantic <Link to="/?category=..."> links
  useEffect(() => {
    if (location.pathname !== '/') return;
    const urlCat = searchParams.get('category') || '';
    const urlSub = searchParams.get('subcategory') || '';
    const urlSearch = searchParams.get('search') || '';
    if (urlCat) setCategoryFilter(urlCat);
    if (urlSub) setSubcategoryFilter(urlSub);
    if (urlSearch) {
      setSearchQuery(urlSearch);
      setDebouncedSearch(urlSearch);
    }
  }, [location.pathname, searchParams]);

  // Health & connection state
  const [apiConnected, setApiConnected] = useState(true);

  // Modals state
  const [authModal, setAuthModal] = useState({ open: false, mode: 'login', role: 'buyer' });
  const [bookModal, setBookModal] = useState({ open: false, book: null });
  const [detailModal, setDetailModal] = useState({ open: false, book: null });
  const [buyModal, setBuyModal] = useState({ open: false, book: null });
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ open: false, book: null });

  // Toast notifications
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', title = '') => {
    const id = Date.now() + Math.random().toString(36).substring(2, 7);
    setToasts((prev) => [...prev, { id, message, type, title }]);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (toastMessage) {
      addToast(toastMessage.text, toastMessage.type || 'info');
    }
  }, [toastMessage, addToast]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch books from Django REST Framework (10 items per page)
  const fetchBooks = useCallback(async () => {
    setLoading(true);
    let wakeHintTimer = null;
    if (!import.meta.env.DEV) {
      wakeHintTimer = setTimeout(() => {
        addToast(
          'Waking up backend server on Render (first load can take 20–40 seconds)...',
          'info',
          'Connecting to Server'
        );
      }, 4500);
    }
    try {
      const params = {
        page: currentPage,
        page_size: 10,
      };

      if (debouncedSearch) {
        params.search = debouncedSearch;
      }
      if (categoryFilter) {
        params.category = categoryFilter;
      }
      if (subcategoryFilter) {
        params.subcategory = subcategoryFilter;
      }
      if (languageFilter) {
        params.language = languageFilter;
      }
      if (inStockOnly) {
        params.in_stock = true;
      }
      if (ordering) {
        params.ordering = ordering;
      }

      const res = await bookService.getBooks(params);
      const data = res.data;

      if (data && data.results) {
        setBooks(data.results);
        setTotalBooks(data.count || 0);
        setTotalPages(data.total_pages || Math.ceil((data.count || 1) / 10));
      } else if (Array.isArray(data)) {
        setBooks(data);
        setTotalBooks(data.length);
        setTotalPages(1);
      }

      setApiConnected(true);
    } catch (err) {
      console.error('Error fetching books:', err);
      if (err.response?.status === 429) {
        addToast(
          'Request rate limit exceeded. Anonymous users are limited to 30 req/min, authenticated users to 60 req/min.',
          'warning',
          'Rate Throttled (429)'
        );
      } else {
        setApiConnected(false);
        addToast(
          import.meta.env.DEV
            ? 'Unable to communicate with Django REST Framework backend. Ensure the server is running on port 8000.'
            : 'Unable to reach the backend API. If the Render server is waking up from sleep, please wait a few seconds and click Refresh.',
          'error',
          'API Offline'
        );
      }
    } finally {
      if (wakeHintTimer) clearTimeout(wakeHintTimer);
      setLoading(false);
    }
  }, [currentPage, debouncedSearch, categoryFilter, subcategoryFilter, languageFilter, inStockOnly, ordering, addToast]);

  useEffect(() => {
    if (location.pathname === '/') {
      fetchBooks();
    }
  }, [location.pathname, fetchBooks]);

  // Reset all filters
  const handleResetFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setCategoryFilter('');
    setSubcategoryFilter('');
    setLanguageFilter('');
    setInStockOnly(false);
    setOrdering('');
    setCurrentPage(1);
    if (location.search) {
      navigate('/', { replace: true });
    }
  };

  // Require Auth guard
  const handleRequireAuth = (customMsg) => {
    addToast(customMsg || 'Authentication required for this operation.', 'warning', 'Auth Required');
    setAuthModal({ open: true, mode: 'login', role: 'seller' });
  };

  // Automated Database Seeding (No paid shell needed)
  const [isSeeding, setIsSeeding] = useState(false);
  const handleSeedDatabase = async () => {
    setIsSeeding(true);
    addToast('Populating catalog books into database...', 'info', 'Seeding Started');
    try {
      const res = await bookService.seedDatabase();
      addToast(res.data?.message || 'Successfully seeded 2,000 books!', 'success', 'Catalog Ready');
      await fetchBooks();
    } catch (err) {
      console.error('Failed to seed database:', err);
      const errMsg =
        err.response?.status === 403
          ? 'Only Store Administrators can seed the database in production. Please sign in as admin first.'
          : err.response?.data?.message ||
            err.response?.data?.error ||
            'Failed to seed database. Check your backend status.';
      addToast(errMsg, 'error', 'Seeding Error');
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-cyan-500 selection:text-white">
      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Book Store Navbar with FolioVerse Logo, Dashboard, Contact & Role CTAs */}
      <Navbar
        onOpenAuth={(mode = 'login', role = 'buyer') => setAuthModal({ open: true, mode, role })}
        onOpenSellBook={() => setSellModalOpen(true)}
        onOpenContact={() => setContactModalOpen(true)}
        onOpenDashboard={() => navigate('/dashboard/admin')}
        onOpenBuyerDashboard={() => navigate('/dashboard/buyer')}
        onOpenSellerDashboard={() => navigate('/dashboard/seller')}
        onSelectCategory={(cat) => {
          setCategoryFilter(cat);
          setSubcategoryFilter('');
          setCurrentPage(1);
          navigate('/');
        }}
        onSelectSubcategory={(sub) => {
          setSubcategoryFilter(sub);
          setCurrentPage(1);
          navigate('/');
        }}
        selectedCategory={categoryFilter}
        selectedSubcategory={subcategoryFilter}
        apiConnected={apiConnected}
        bookCount={totalBooks}
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setCurrentPage(1);
        }}
      />

      {/* React Router Routes View Area */}
      <div className="flex-1">
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
          {/* Main Catalog Home */}
          <Route
            path="/"
            element={
              <CatalogHome
                totalBooks={totalBooks}
                canManageBooks={canManageBooks}
                setSellModalOpen={setSellModalOpen}
                categoryFilter={categoryFilter}
                setCategoryFilter={setCategoryFilter}
                subcategoryFilter={subcategoryFilter}
                setSubcategoryFilter={setSubcategoryFilter}
                languageFilter={languageFilter}
                setLanguageFilter={setLanguageFilter}
                viewMode={viewMode}
                setViewMode={setViewMode}
                setCurrentPage={setCurrentPage}
                fetchBooks={fetchBooks}
                loading={loading}
                currentPage={currentPage}
                totalPages={totalPages}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                inStockOnly={inStockOnly}
                setInStockOnly={setInStockOnly}
                ordering={ordering}
                setOrdering={setOrdering}
                handleResetFilters={handleResetFilters}
                books={books}
                onViewBook={(book) => navigate(`/books/${book.id}`)}
                onBuyBook={(book) => {
                  addToCart(book, 1);
                  navigate('/checkout');
                }}
                setBookModal={setBookModal}
                setDeleteModal={setDeleteModal}
                isAuthenticated={isAuthenticated}
                isAdmin={isAdmin}
                apiConnected={apiConnected}
                handleRequireAuth={handleRequireAuth}
                handleSeedDatabase={handleSeedDatabase}
                isSeeding={isSeeding}
              />
            }
          />

          {/* Dedicated Book Detail Route (/books/:id) */}
          <Route
            path="/books/:id"
            element={
              <BookDetailPage
                onEditBook={(book) => setBookModal({ open: true, book })}
                onDeleteBook={(book) => setDeleteModal({ open: true, book })}
                addToast={addToast}
              />
            }
          />

          {/* Dedicated Cart Route (/cart) */}
          <Route path="/cart" element={<CartPage />} />

          {/* Dedicated Checkout Route (/checkout) */}
          <Route
            path="/checkout"
            element={
              <CheckoutPage
                onOrderPlaced={(order) => {
                  addToast(`Order #${order.order_number} successfully placed!`, 'success', 'Order Confirmed');
                  fetchBooks();
                }}
                addToast={addToast}
              />
            }
          />

          {/* Unified Store Operations Dashboard Route (/dashboard/seller shares Store Admin panel) */}
          <Route
            path="/dashboard/seller"
            element={
              <SellerDashboardPage
                onOpenAddBook={() => setSellModalOpen(true)}
                onEditBook={(book) => setBookModal({ open: true, book })}
                onDeleteBook={(book) => setDeleteModal({ open: true, book })}
                onRefreshCatalog={fetchBooks}
              />
            }
          />

          {/* Dedicated Buyer Dashboard Route (/dashboard/buyer) */}
          <Route path="/dashboard/buyer" element={<BuyerDashboardPage />} />

          {/* Dedicated Admin Dashboard Route (/dashboard/admin) */}
          <Route
            path="/dashboard/admin"
            element={
              <AdminDashboardPage
                onOpenAddBook={() => setSellModalOpen(true)}
                onEditBook={(book) => setBookModal({ open: true, book })}
                onDeleteBook={(book) => setDeleteModal({ open: true, book })}
                onRefreshCatalog={fetchBooks}
              />
            }
          />

          {/* Fallback to Home */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </div>

      {/* Lazy-Loaded Modals & Drawers (fetched only when opened) */}
      <Suspense fallback={null}>
        {buyModal.open && (
          <BuyBookModal
            isOpen={buyModal.open}
            book={buyModal.book}
            onClose={() => setBuyModal({ open: false, book: null })}
            onSuccess={(msg) => {
              addToast(msg, 'success', 'Order Confirmed');
              fetchBooks();
            }}
          />
        )}

        {sellModalOpen && (
          <SellBookModal
            isOpen={sellModalOpen}
            onClose={() => setSellModalOpen(false)}
            onSuccess={(msg) => {
              addToast(msg, 'success', 'Book Listed for Sale');
              fetchBooks();
            }}
          />
        )}

        {contactModalOpen && (
          <ContactModal
            isOpen={contactModalOpen}
            onClose={() => setContactModalOpen(false)}
            onSuccess={(msg) => addToast(msg, 'success', 'Message Prepared')}
          />
        )}

        {detailModal.open && (
          <BookDetailModal
            isOpen={detailModal.open}
            book={detailModal.book}
            onClose={() => setDetailModal({ open: false, book: null })}
            onBuy={(book) => {
              setDetailModal({ open: false, book: null });
              addToCart(book, 1);
              navigate('/checkout');
            }}
            onEdit={(book) => {
              setDetailModal({ open: false, book: null });
              setBookModal({ open: true, book });
            }}
            onDelete={(book) => {
              setDetailModal({ open: false, book: null });
              setDeleteModal({ open: true, book });
            }}
            isAuthenticated={isAuthenticated}
            onRequireAuth={handleRequireAuth}
          />
        )}

        {bookModal.open && (
          <BookModal
            isOpen={bookModal.open}
            bookToEdit={bookModal.book}
            onClose={() => setBookModal({ open: false, book: null })}
            onSuccess={(msg) => {
              addToast(msg, 'success');
              fetchBooks();
            }}
          />
        )}

        {deleteModal.open && (
          <DeleteConfirmModal
            isOpen={deleteModal.open}
            book={deleteModal.book}
            onClose={() => setDeleteModal({ open: false, book: null })}
            onSuccess={(msg) => {
              addToast(msg, 'success', 'Book Removed');
              fetchBooks();
            }}
          />
        )}

        {authModal.open && (
          <AuthModal
            isOpen={authModal.open}
            initialMode={authModal.mode}
            initialRole={authModal.role}
            onClose={() => setAuthModal({ open: false, mode: 'login', role: 'buyer' })}
            onSuccess={(msg) => addToast(msg, 'success', 'Authenticated')}
          />
        )}

        {isCartOpen && (
          <CartDrawer
            onOrderPlaced={(order) => {
              addToast(`Order #${order.order_number} successfully placed!`, 'success', 'Order Confirmed');
              fetchBooks();
            }}
          />
        )}
      </Suspense>

      {/* Booklab Storefront Footer */}
      <footer className="booklab-footer border-t border-[#e5e5e5] pt-10 pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
            {/* Brand & Literary Mission */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Link to="/" className="font-serif font-bold text-white text-lg tracking-tight">
                  FolioVerse Bookshop
                </Link>
              </div>
              <p className="text-xs leading-relaxed opacity-80 max-w-sm">
                Curated Bengali &amp; English Literature, Science, Technology, Fiction, and Music editions with verified live inventory and fast delivery.
              </p>
            </div>

            {/* Crawlable Book Departments */}
            <div>
              <h3 className="font-serif font-bold text-sm text-white mb-3">Book Departments</h3>
              <ul className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs opacity-90">
                {[
                  { label: 'Literature & Novel', cat: 'Literature & Novel' },
                  { label: 'Science', cat: 'Science' },
                  { label: 'Technology', cat: 'Technology' },
                  { label: 'Fiction', cat: 'Fiction' },
                  { label: 'Music', cat: 'Music' },
                  { label: 'All Books', cat: '' },
                ].map((dept) => (
                  <li key={dept.label}>
                    <Link
                      to={dept.cat ? `/?category=${encodeURIComponent(dept.cat)}` : '/'}
                      onClick={() => {
                        setCategoryFilter(dept.cat);
                        setSubcategoryFilter('');
                        setCurrentPage(1);
                      }}
                      className="hover:underline"
                    >
                      {dept.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Direct Contact Info */}
            <div className="space-y-3">
              <h3 className="font-serif font-bold text-sm text-white">Customer Support</h3>
              <div className="flex flex-col gap-2.5 text-xs">
                <a
                  href="tel:+8801559503222"
                  className="flex items-center gap-2.5 hover:underline"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span className="font-mono font-semibold">+8801559503222</span>
                </a>
                <a
                  href="mailto:contact@folioverse.com"
                  className="flex items-center gap-2.5 hover:underline"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="font-mono font-semibold">contact@folioverse.com</span>
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] opacity-75 text-center">
            <p>© {new Date().getFullYear()} FolioVerse Bookshop. All rights reserved.</p>
            <p>Verified Editions • bKash, Nagad, Rocket &amp; Cash on Delivery</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <FolioVerseContent />
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  );
}
