import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import {
  User,
  Edit3,
  Trash2,
  Eye,
  BookOpen,
  ShoppingCart,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Check,
} from 'lucide-react';

export const BookCard = ({
  book,
  onView,
  onEdit,
  onDelete,
}) => {
  const [imageError, setImageError] = useState(false);
  const [addedAnimation, setAddedAnimation] = useState(false);
  const { addToCart, openCart } = useCart();
  const { canManageBooks } = useAuth();

  const isAvailable = book.stock > 0 && book.status !== 'sold';

  const handleAddToCart = (e) => {
    e.stopPropagation();
    if (!isAvailable) return;
    const success = addToCart(book, 1);
    if (success) {
      setAddedAnimation(true);
      setTimeout(() => setAddedAnimation(false), 1500);
    }
  };

  const handleInstantBuy = (e) => {
    e.stopPropagation();
    if (!isAvailable) return;
    addToCart(book, 1);
    openCart();
  };

  return (
    <article
      onClick={() => onView(book)}
      className="glass-card rounded-xl overflow-hidden flex flex-col justify-between group cursor-pointer border border-slate-800/80 transition-all duration-300 h-full"
    >
      {/* Book Cover Container - Portrait Aspect Ratio (3:4) with explicit dimensions to minimize CLS */}
      <div className="relative aspect-[3/4] w-full bg-slate-900 overflow-hidden">
        {book.cover_image && !imageError ? (
          <img
            src={book.cover_image}
            alt={`${book.title} by ${book.author} — ${book.category} book cover`}
            width={300}
            height={400}
            decoding="async"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 p-4 text-center border-b border-slate-800/60">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 mb-2.5 group-hover:scale-105 transition-transform">
              <BookOpen className="w-8 h-8 text-emerald-400" />
            </div>
            <span className="font-serif text-xs font-bold text-slate-200 line-clamp-2 max-w-[180px]">
              {book.title}
            </span>
            <span className="text-[11px] text-emerald-400 mt-1">{book.author}</span>
          </div>
        )}

        {/* Subtle Bottom Contrast Vignette */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15 pointer-events-none" />

        {/* Price Badge in BDT */}
        <div className="cover-pill-price absolute top-3 right-3 px-2.5 py-1 rounded-full border font-bold text-xs sm:text-sm shadow-sm">
          ৳ {parseFloat(book.price).toFixed(2)}
        </div>

        {/* Clean Department Pill */}
        <div className="cover-pill-dark absolute top-3 left-3 max-w-[62%] px-2.5 py-0.5 rounded-md border text-[10px] font-semibold tracking-wide truncate shadow-sm">
          {book.subcategory === 'Bengali Literature'
            ? 'Bengali Lit.'
            : book.subcategory === 'English Literature'
            ? 'English Lit.'
            : book.category}
        </div>
      </div>

      {/* Book Information Section */}
      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between">
        <div>
          <h3
            className="font-serif font-bold text-sm sm:text-base text-white group-hover:text-emerald-400 transition-colors line-clamp-2 min-h-[2.5rem]"
            title={book.title}
          >
            <Link
              to={`/books/${book.id}`}
              onClick={(e) => e.stopPropagation()}
              className="hover:underline focus:outline-none"
            >
              {book.title}
            </Link>
          </h3>

          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
            <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate font-medium">{book.author}</span>
          </div>

          {/* Stock & Availability Indicator */}
          <div className="mt-2.5 flex items-center justify-between text-xs font-semibold">
            {book.stock > 3 ? (
              <span className="flex items-center gap-1 text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>In Stock ({book.stock})</span>
              </span>
            ) : book.stock > 0 ? (
              <span className="flex items-center gap-1 text-amber-300 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Only {book.stock} left</span>
              </span>
            ) : (
              <span className="flex items-center gap-1 text-rose-400">
                <XCircle className="w-3.5 h-3.5" />
                <span>Sold Out</span>
              </span>
            )}
            {book.language && (
              <span className="text-[10px] font-medium text-slate-400">{book.language}</span>
            )}
          </div>
        </div>

        {/* Card Footer Actions */}
        <div className="mt-3.5 pt-3 border-t border-slate-800/80 space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!isAvailable}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all active:scale-95 border ${
                addedAnimation
                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                  : isAvailable
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200 hover:text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed opacity-60'
              }`}
              title="Add 1 copy to your shopping cart"
            >
              {addedAnimation ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Added!</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Add to Cart</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleInstantBuy}
              disabled={!isAvailable}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all active:scale-95 shadow-xs ${
                isAvailable
                  ? 'bg-emerald-800 hover:bg-emerald-700 text-white'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
              title="Direct buy with bKash, Nagad, Rocket or Cash on Delivery (COD)"
            >
              Buy
            </button>

            <Link
              to={`/books/${book.id}`}
              onClick={(e) => e.stopPropagation()}
              className="p-2 rounded-lg text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-colors shrink-0"
              title={`Inspect ${book.title}`}
              aria-label={`View details for ${book.title}`}
            >
              <Eye className="w-4 h-4" />
            </Link>

            {canManageBooks && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(book);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                  title="Edit Book Details"
                  aria-label={`Edit ${book.title}`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(book);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Remove from Store"
                  aria-label={`Delete ${book.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
