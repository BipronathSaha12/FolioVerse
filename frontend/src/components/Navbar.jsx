import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { orderService } from '../services/api';
import folioverseLogo from '../assets/projects/folioverse_logo.webp';
import {
  BookOpen,
  PlusCircle,
  LogIn,
  LogOut,
  Menu,
  X,
  ChevronDown,
  ShoppingBag,
  Tag,
  CheckCircle2,
  Mail,
  Shield,
  Store,
  Search,
  User,
} from 'lucide-react';

export const Navbar = ({
  onOpenAuth,
  onOpenSellBook,
  onOpenContact,
  onOpenDashboard,
  onOpenBuyerDashboard,
  onOpenSellerDashboard,
  onSelectCategory,
  onSelectSubcategory,
  selectedCategory,
  selectedSubcategory,
  bookCount,
  searchQuery = '',
  onSearchChange,
}) => {
  const { user, isAuthenticated, isAdmin, isSeller, logout } = useAuth();
  const { totalItems, subtotal, openCart } = useCart();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [literatureMenuOpen, setLiteratureMenuOpen] = useState(false);
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);

  // Poll lightweight pending Send Money verification count for Store Administrators
  useEffect(() => {
    if (!isAuthenticated || !isAdmin) {
      setPendingApprovalCount(0);
      return;
    }
    let active = true;
    const fetchPendingCount = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      try {
        const res = await orderService.getPendingCount();
        if (active) {
          setPendingApprovalCount(res.data?.count || 0);
        }
      } catch {
        // Ignore silent badge refresh errors
      }
    };
    fetchPendingCount();
    const timer = setInterval(fetchPendingCount, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setCategoryDropdownOpen(false);
        setLiteratureMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [mobileMenuOpen]);

  const categories = [
    {
      name: 'Literature & Novel',
      icon: '📖',
      subcategories: ['Bengali Literature', 'English Literature', 'World Classics', 'Poetry & Plays'],
    },
    {
      name: 'Science',
      icon: '🔬',
      subcategories: ['Physics', 'Astronomy & Cosmology', 'Biology & Genetics', 'Computer Science'],
    },
    {
      name: 'Technology',
      icon: '💻',
      subcategories: ['Artificial Intelligence & ML', 'Software Architecture', 'Web & Cloud Engineering'],
    },
    {
      name: 'Fiction',
      icon: '✨',
      subcategories: ['Fantasy & Magic', 'Science Fiction', 'Mystery & Detective', 'Psychological Thriller'],
    },
    {
      name: 'Music',
      icon: '🎵',
      subcategories: ['Music Theory & Composition', 'Biographies & Memoirs', 'Instruments & Performance'],
    },
  ];

  const handleCategoryClick = (catName, subcat = '') => {
    if (onSelectCategory) onSelectCategory(catName);
    if (onSelectSubcategory) onSelectSubcategory(subcat);
    setCategoryDropdownOpen(false);
    setMobileMenuOpen(false);
  };

  const handleClearFilters = (e) => {
    e.stopPropagation();
    if (onSelectCategory) onSelectCategory('');
    if (onSelectSubcategory) onSelectSubcategory('');
  };

  const handleNavSearchSubmit = (e) => {
    e.preventDefault();
    navigate('/');
    const catalogEl = document.getElementById('catalog');
    if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-b border-[#e5e5e5] shadow-2xs">
      {/* Tier 1: Booklab White Header (Catalog Highlight Left | Logo Center | Account & Cart Right) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-4">
          {/* Left: Store Catalog Highlight (Desktop) */}
          <div className="hidden lg:flex items-center gap-3 min-w-[200px]">
            <div className="w-10 h-10 rounded-full bg-[#f5f5f5] border border-[#e5e5e5] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-[#b93f0a]" />
            </div>
            <div>
              <div className="text-xs font-bold text-[#1e1e1e]">
                {bookCount ? bookCount.toLocaleString() : '2,000'}+ Books
              </div>
              <div className="text-[11px] text-[#595959]">Curated Digital Catalog</div>
            </div>
          </div>

          {/* Center / Mobile-Left: FolioVerse Brand */}
          <Link
            to="/"
            className="flex items-center gap-2.5 group focus:outline-none rounded-lg p-1 shrink-0"
          >
            <div className="relative h-9 w-9 sm:h-10 sm:w-10 rounded-lg overflow-hidden border border-[#e5e5e5] shrink-0">
              <img
                src={folioverseLogo}
                alt="FolioVerse Bookshop Logo"
                width={40}
                height={40}
                decoding="async"
                className="w-full h-full object-cover object-[center_35%]"
              />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-serif font-bold text-xl sm:text-2xl tracking-tight text-[#111111]">
                FolioVerse
              </span>
              <span className="hidden sm:inline text-[11px] font-bold uppercase tracking-wider text-[#b93f0a]">
                Bookshop
              </span>
            </div>
          </Link>

          {/* Right: Your Account & Your Cart (Desktop) */}
          <div className="hidden lg:flex items-center justify-end gap-5 min-w-[260px]">
            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={isAdmin ? onOpenDashboard : isSeller ? onOpenSellerDashboard : onOpenBuyerDashboard}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-[#fff5ef] transition-colors text-left"
                  title={isAdmin ? 'Open Admin Dashboard' : isSeller ? 'Open Seller Portal' : 'Open Buyer Dashboard'}
                >
                  <div className="w-8 h-8 rounded-full bg-[#fff3ec] text-[#b93f0a] flex items-center justify-center shrink-0">
                    {isAdmin ? <Shield className="w-4 h-4" /> : isSeller ? <Store className="w-4 h-4" /> : <User className="w-4 h-4" />}
                  </div>
                  <div className="leading-tight">
                    <div className="text-xs font-bold text-[#1e1e1e] truncate max-w-[110px]">
                      {user?.username}
                    </div>
                    <div className="text-[11px] text-[#b93f0a] font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      <span>{isAdmin ? 'Admin' : isSeller ? 'Seller' : 'Buyer'}</span>
                    </div>
                  </div>
                </button>
                <button
                  onClick={logout}
                  className="p-2 text-[#595959] hover:text-[#be123c] hover:bg-[#fde8e8] rounded-md transition-colors"
                  title="Logout"
                  aria-label="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#f5f5f5] border border-[#e5e5e5] flex items-center justify-center text-[#333333]">
                  <User className="w-4 h-4" />
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-[#1e1e1e]">Your Account</div>
                  <div className="flex items-center gap-1 text-[11px] text-[#595959]">
                    <button
                      onClick={() => onOpenAuth && onOpenAuth('login', 'buyer')}
                      className="hover:text-[#b93f0a] font-semibold transition-colors"
                    >
                      Sign In
                    </button>
                    <span>•</span>
                    <button
                      onClick={() => onOpenAuth && onOpenAuth('register', 'buyer')}
                      className="hover:text-[#b93f0a] font-semibold transition-colors"
                    >
                      Register
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Your Cart Widget */}
            <button
              onClick={() => navigate('/cart')}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-[#fff5ef] transition-colors group"
              aria-label="View Shopping Cart"
            >
              <div className="relative">
                <ShoppingBag className="w-6 h-6 text-[#222222] group-hover:text-[#b93f0a] transition-colors" />
                <span className="booklab-orange-badge absolute -top-1.5 -right-2 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full text-[10px] font-bold">
                  {totalItems > 9 ? '9+' : totalItems}
                </span>
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs font-bold text-[#1e1e1e]">Your Cart</div>
                <div className="text-[11px] font-semibold text-[#595959]">
                  ৳ {subtotal.toFixed(2)}
                </div>
              </div>
            </button>
          </div>

          {/* Mobile Controls (< 1024px) */}
          <div className="lg:hidden flex items-center gap-2">
            <button
              onClick={openCart}
              className="relative p-2 rounded-md border border-[#e5e5e5] bg-white text-[#222222] hover:border-[#b93f0a]"
              aria-label="Open Cart"
            >
              <ShoppingBag className="w-4 h-4" />
              {totalItems > 0 && (
                <span className="booklab-orange-badge absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full text-[9px] font-bold">
                  {totalItems > 9 ? '9+' : totalItems}
                </span>
              )}
            </button>

            <button
              onClick={onOpenSellBook}
              className="btn-orange-cta flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-sm transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Sell</span>
            </button>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-md border border-[#e5e5e5] bg-white text-[#222222] hover:border-[#b93f0a]"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5 text-[#b93f0a]" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Tier 2: Full-Width Booklab Burnt-Orange Navigation Bar (#b93f0a) */}
      <div className="booklab-nav-bar hidden lg:block">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-12 gap-4">
            <nav aria-label="Primary bookstore navigation" className="flex items-center gap-1">
              <Link
                to="/"
                onClick={() => handleCategoryClick('', '')}
                className="booklab-nav-link px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
              >
                Home
              </Link>

              {/* Genres Mega Dropdown */}
              <div className="relative">
                <button
                  onClick={() => {
                    setCategoryDropdownOpen(!categoryDropdownOpen);
                    setLiteratureMenuOpen(false);
                  }}
                  className="booklab-nav-link flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
                >
                  <span>{selectedSubcategory || selectedCategory || 'Genres'}</span>
                  {selectedCategory || selectedSubcategory ? (
                    <span
                      onClick={handleClearFilters}
                      className="p-0.5 rounded hover:bg-black/20"
                      title="Clear filter"
                    >
                      <X className="w-3 h-3" />
                    </span>
                  ) : (
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${categoryDropdownOpen ? 'rotate-180' : ''}`} />
                  )}
                </button>

                {categoryDropdownOpen && (
                  <div className="booklab-dropdown absolute left-0 mt-1.5 w-[500px] rounded-md bg-white border border-[#e5e5e5] shadow-xl p-4 z-50">
                    <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#eeeeee] text-xs font-bold text-[#1e1e1e]">
                      <span className="flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-[#b93f0a]" />
                        <span>Browse by Genre &amp; Subcategory</span>
                      </span>
                      <button
                        onClick={() => handleCategoryClick('', '')}
                        className="text-[11px] text-[#b93f0a] hover:underline"
                      >
                        Show All Books
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {categories.map((cat) => (
                        <div key={cat.name} className="p-2.5 rounded-md bg-[#fafafa] border border-[#eeeeee]">
                          <button
                            onClick={() => handleCategoryClick(cat.name, '')}
                            className="w-full text-left font-bold text-xs text-[#1e1e1e] hover:text-[#b93f0a] flex items-center gap-1.5 mb-1.5"
                          >
                            <span>{cat.icon}</span>
                            <span>{cat.name}</span>
                          </button>
                          <div className="space-y-1 pl-4 border-l border-[#e5e5e5]">
                            {cat.subcategories.map((sub) => (
                              <button
                                key={sub}
                                onClick={() => handleCategoryClick(cat.name, sub)}
                                className={`w-full text-left text-[11px] block py-0.5 ${
                                  selectedSubcategory === sub
                                    ? 'text-[#b93f0a] font-bold'
                                    : 'text-[#555555] hover:text-[#b93f0a]'
                                }`}
                              >
                                {sub}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Literature Submenu */}
              <div className="relative">
                <button
                  onClick={() => {
                    setLiteratureMenuOpen(!literatureMenuOpen);
                    setCategoryDropdownOpen(false);
                  }}
                  className="booklab-nav-link flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
                >
                  <span>Literature</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${literatureMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {literatureMenuOpen && (
                  <div className="booklab-dropdown absolute left-0 mt-1.5 w-56 rounded-md bg-white border border-[#e5e5e5] shadow-xl p-1.5 z-50">
                    <button
                      onClick={() => {
                        handleCategoryClick('Literature & Novel', '');
                        setLiteratureMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-sm text-xs font-semibold hover:bg-[#fff5ef] hover:text-[#b93f0a]"
                    >
                      All Literature &amp; Novels
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick('Literature & Novel', 'Bengali Literature');
                        setLiteratureMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-sm text-xs font-medium hover:bg-[#fff5ef] hover:text-[#b93f0a]"
                    >
                      🇧🇩 Bengali Literature
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick('Literature & Novel', 'English Literature');
                        setLiteratureMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-sm text-xs font-medium hover:bg-[#fff5ef] hover:text-[#b93f0a]"
                    >
                      🇬🇧 English Literature
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={onOpenSellBook}
                className="booklab-nav-link px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
              >
                Sell a Book
              </button>

              {isAuthenticated && (
                <button
                  onClick={() => {
                    if (isAdmin) navigate('/dashboard/admin');
                    else if (isSeller) navigate('/dashboard/seller');
                    else navigate('/dashboard/buyer');
                  }}
                  className="booklab-nav-link flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
                >
                  <span>
                    {isAdmin ? 'Admin Dashboard' : isSeller ? 'Seller Dashboard' : 'Buyer Dashboard'}
                  </span>
                  {isAdmin && pendingApprovalCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white text-[#b93f0a] text-[10px] font-black leading-none">
                      {pendingApprovalCount}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={onOpenContact}
                className="booklab-nav-link px-3.5 py-2 text-xs font-bold tracking-wide rounded-sm transition-colors"
              >
                Contact
              </button>
            </nav>

            {/* Right: Inline White Search Bar Inside Orange Nav Strip */}
            <form onSubmit={handleNavSearchSubmit} className="flex items-center w-72 xl:w-80">
              <div className="relative flex w-full">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                  placeholder="Search books, authors, ISBN..."
                  aria-label="Search books by title, author, or ISBN"
                  className="w-full pl-3 pr-9 py-1.5 rounded-sm bg-white text-xs text-[#1e1e1e] placeholder-[#595959] border-0 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Search catalog"
                  className="px-2.5 bg-[#111111] hover:bg-[#333333] text-white rounded-r-sm flex items-center justify-center transition-colors"
                >
                  <Search className="w-3.5 h-3.5 text-white" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Mobile Drawer (< 1024px) */}
      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 top-16 sm:top-20 bg-slate-950/85 backdrop-blur-xs z-40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-x-0 top-16 sm:top-20 z-50 lg:hidden border-b border-[#e5e5e5] bg-white shadow-2xl overflow-y-auto max-h-[calc(100dvh-4rem)] p-4 sm:p-6">
            <div className="max-w-lg mx-auto space-y-4">
              {/* Mobile Search */}
              <form
                onSubmit={(e) => {
                  handleNavSearchSubmit(e);
                  setMobileMenuOpen(false);
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                  placeholder="Search books, authors, ISBN..."
                  className="flex-1 px-3 py-2 rounded-md border border-[#dddddd] text-xs"
                />
                <button type="submit" className="btn-orange-cta px-3 py-2 rounded-md text-xs font-bold">
                  Search
                </button>
              </form>

              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  openCart();
                }}
                className="w-full flex items-center justify-between p-3 rounded-md bg-[#fafafa] border border-[#e5e5e5]"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#1e1e1e]">
                  <ShoppingBag className="w-4 h-4 text-[#b93f0a]" />
                  <span>View Shopping Cart ({totalItems})</span>
                </div>
                <span className="text-xs font-bold text-[#b93f0a]">৳ {subtotal.toFixed(2)}</span>
              </button>

              {isAuthenticated && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (isAdmin) {
                      navigate('/dashboard/admin');
                      if (onOpenDashboard) onOpenDashboard();
                    } else if (isSeller) {
                      navigate('/dashboard/seller');
                      if (onOpenSellerDashboard) onOpenSellerDashboard();
                    } else {
                      navigate('/dashboard/buyer');
                      if (onOpenBuyerDashboard) onOpenBuyerDashboard();
                    }
                  }}
                  className="w-full flex items-center justify-center gap-2 p-2.5 rounded-md bg-[#fff5ef] border border-[#d97a4a] text-[#b93f0a] font-bold text-xs"
                >
                  {isAdmin ? <Shield className="w-4 h-4" /> : isSeller ? <Store className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
                  <span>{isAdmin ? 'Admin Dashboard' : isSeller ? 'Seller Dashboard' : 'Buyer Dashboard'}</span>
                </button>
              )}

              {/* Genres List */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#1e1e1e] uppercase tracking-wider">Browse Genres</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat.name}
                      onClick={() => handleCategoryClick(cat.name, '')}
                      className={`p-2.5 rounded-md border text-left text-xs font-semibold ${
                        selectedCategory === cat.name
                          ? 'bg-[#fff5ef] border-[#b93f0a] text-[#b93f0a]'
                          : 'bg-white border-[#e5e5e5] text-[#333333]'
                      }`}
                    >
                      {cat.icon} {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#eeeeee]">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenContact();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-md border border-[#dddddd] text-xs font-semibold text-[#333333]"
                >
                  <Mail className="w-3.5 h-3.5 text-[#b93f0a]" /> Contact
                </button>

                {isAuthenticated ? (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-md border border-[#f3b5b5] text-xs font-semibold text-[#be123c]"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Logout
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth('login', 'buyer');
                    }}
                    className="btn-dark-cta flex items-center justify-center gap-1.5 py-2.5 rounded-md text-xs font-bold"
                  >
                    <LogIn className="w-3.5 h-3.5" /> Sign In / Join
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </header>
  );
};
