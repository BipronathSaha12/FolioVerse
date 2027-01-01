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
  Check,
} from 'lucide-react';

export const BookCard = ({
  book,
  onView,
  onEdit,
  onDelete,
  viewMode = 'grid',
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

  const stockBadgeText =
    book.stock > 3 ? 'In Stock' : book.stock > 0 ? `Only ${book.stock} Left` : 'Sold Out';

  if (viewMode === 'list') {
    return (
      <article
        onClick={() => onView(book)}
        className="glass-card rounded-sm overflow-hidden flex flex-col sm:flex-row gap-5 p-4 cursor-pointer border border-[#e5e5e5]"
      >
        {/* Left Cover */}
        <div className="relative w-full sm:w-40 aspect-[3/4] bg-[#fafafa] border border-[#eeeeee] rounded-xs overflow-hidden shrink-0">
          {book.cover_image && !imageError ? (
            <img
              src={book.cover_image}
              alt={`${book.title} by ${book.author} — ${book.category} book cover`}
              width={240}
              height={320}
              decoding="async"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-[#fafafa]">
              <BookOpen className="w-8 h-8 text-[#e35d1e] mb-2" />
              <span className="font-serif text-xs font-bold text-[#222222] line-clamp-2">{book.title}</span>
            </div>
          )}

          <div className="booklab-orange-badge absolute top-2 right-2 px-2 py-0.5 rounded-xs text-[10px] font-bold uppercase tracking-wide">
            {stockBadgeText}
          </div>
        </div>

        {/* Right Details (Matches Booklab Product Row) */}
        <div className="flex-1 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#777777]">
              <span className="text-[#e35d1e]">{book.category}</span>
              {book.subcategory && (
                <>
                  <span>•</span>
                  <span>{book.subcategory}</span>
                </>
              )}
              {book.language && (
                <>
                  <span>•</span>
                  <span>{book.language}</span>
                </>
              )}
            </div>

            <h3 className="font-serif font-bold text-lg text-[#1e1e1e] hover:text-[#e35d1e] transition-colors">
              <Link to={`/books/${book.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                {book.title}
              </Link>
            </h3>

            <div className="flex items-center gap-1.5 text-xs text-[#666666]">
              <User className="w-3.5 h-3.5 text-[#e35d1e]" />
              <span className="font-medium">{book.author}</span>
            </div>

            <div className="flex items-baseline gap-2 pt-1">
              <span className="text-lg font-extrabold text-[#111111]">৳ {parseFloat(book.price).toFixed(2)}</span>
              <span className="text-xs text-[#777777]">({book.stock} in stock)</span>
            </div>

            <p className="text-xs text-[#666666] leading-relaxed line-clamp-2">
              {book.description || `Explore ${book.title} by ${book.author} in ${book.category}.`}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[#eeeeee] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!isAvailable}
              className={`px-4 py-2 rounded-sm text-xs font-bold transition-colors ${
                addedAnimation
                  ? 'btn-orange-cta'
                  : isAvailable
                  ? 'btn-dark-cta'
                  : 'bg-[#eeeeee] text-[#999999] cursor-not-allowed'
              }`}
            >
              {addedAnimation ? 'Added To Cart!' : 'Add To Cart'}
            </button>

            <button
              type="button"
              onClick={handleInstantBuy}
              disabled={!isAvailable}
              className={`px-3.5 py-2 rounded-sm text-xs font-bold border transition-colors ${
                isAvailable
                  ? 'bg-white border-[#dddddd] text-[#222222] hover:border-[#e35d1e] hover:text-[#e35d1e] hover:bg-[#fff5ef]'
                  : 'bg-[#f5f5f5] border-[#eeeeee] text-[#999999] cursor-not-allowed'
              }`}
            >
              Buy Now
            </button>

            <Link
              to={`/books/${book.id}`}
              onClick={(e) => e.stopPropagation()}
              className="p-2 rounded-sm border border-[#dddddd] bg-white text-[#555555] hover:border-[#e35d1e] hover:text-[#e35d1e] hover:bg-[#fff5ef] transition-colors"
              aria-label={`View details for ${book.title}`}
            >
              <Eye className="w-4 h-4" />
            </Link>

            {canManageBooks && (
              <div className="flex items-center gap-1 ml-auto">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(book);
                  }}
                  className="p-2 rounded-sm text-[#555555] hover:text-[#e35d1e] hover:bg-[#fff5ef] transition-colors"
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
                  className="p-2 rounded-sm text-[#555555] hover:text-[#be123c] hover:bg-[#fde8e8] transition-colors"
                  aria-label={`Delete ${book.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onView(book)}
      className="glass-card rounded-sm overflow-hidden flex flex-col justify-between group cursor-pointer h-full"
    >
      {/* Book Cover Container */}
      <div className="relative aspect-[3/4] w-full bg-[#fafafa] border-b border-[#eeeeee] overflow-hidden">
        {book.cover_image && !imageError ? (
          <img
            src={book.cover_image}
            alt={`${book.title} by ${book.author} — ${book.category} book cover`}
            width={300}
            height={400}
            decoding="async"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#fafafa] p-4 text-center">
            <div className="p-3 rounded-full bg-[#fff3ec] mb-2.5">
              <BookOpen className="w-8 h-8 text-[#e35d1e]" />
            </div>
            <span className="font-serif text-xs font-bold text-[#222222] line-clamp-2 max-w-[180px]">
              {book.title}
            </span>
            <span className="text-[11px] text-[#e35d1e] mt-1">{book.author}</span>
          </div>
        )}

        {/* Booklab Orange Stock Badge Top-Right */}
        <div className="booklab-orange-badge absolute top-2.5 right-2.5 px-2 py-0.5 rounded-xs text-[10px] font-bold uppercase tracking-wide shadow-2xs">
          {stockBadgeText}
        </div>

        {/* Category Pill Top-Left */}
        <div className="cover-pill-dark absolute top-2.5 left-2.5 max-w-[58%] px-2 py-0.5 rounded-xs text-[10px] font-semibold truncate">
          {book.subcategory === 'Bengali Literature'
            ? 'Bengali Lit.'
            : book.subcategory === 'English Literature'
            ? 'English Lit.'
            : book.category}
        </div>
      </div>

      {/* Book Info */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <h3
            className="font-serif font-bold text-sm sm:text-[15px] text-[#1e1e1e] group-hover:text-[#e35d1e] transition-colors line-clamp-2 min-h-[2.4rem]"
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

          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#666666]">
            <User className="w-3.5 h-3.5 text-[#e35d1e] shrink-0" />
            <span className="truncate">{book.author}</span>
          </div>

          {/* Bold Price + Stock Count */}
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="text-base font-extrabold text-[#111111]">
              ৳ {parseFloat(book.price).toFixed(2)}
            </span>
            <span className="text-[11px] font-medium text-[#777777]">
              {book.stock > 0 ? `${book.stock} left` : 'Out of stock'}
            </span>
          </div>
        </div>

        {/* Booklab Action Footer: Solid Black Add To Cart + Clean Secondary Actions */}
        <div className="mt-3.5 pt-3 border-t border-[#eeeeee]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!isAvailable}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-sm text-xs font-bold transition-colors ${
                addedAnimation
                  ? 'btn-orange-cta'
                  : isAvailable
                  ? 'btn-dark-cta'
                  : 'bg-[#eeeeee] text-[#999999] cursor-not-allowed'
              }`}
              title="Add 1 copy to your shopping cart"
            >
              {addedAnimation ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Added!</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Add To Cart</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleInstantBuy}
              disabled={!isAvailable}
              className={`py-2 px-2.5 rounded-sm text-xs font-bold border transition-colors ${
                isAvailable
                  ? 'bg-white border-[#dddddd] text-[#1e1e1e] hover:border-[#e35d1e] hover:text-[#e35d1e] hover:bg-[#fff5ef]'
                  : 'bg-[#f5f5f5] border-[#eeeeee] text-[#999999] cursor-not-allowed'
              }`}
              title="Quick Buy"
            >
              Buy
            </button>

            <Link
              to={`/books/${book.id}`}
              onClick={(e) => e.stopPropagation()}
              className="p-2 rounded-sm text-[#555555] hover:text-[#e35d1e] bg-white hover:bg-[#fff5ef] border border-[#dddddd] hover:border-[#e35d1e] transition-colors shrink-0"
              title={`Inspect ${book.title}`}
              aria-label={`View details for ${book.title}`}
            >
              <Eye className="w-4 h-4" />
            </Link>

            {canManageBooks && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(book);
                  }}
                  className="p-1.5 rounded-sm text-[#555555] hover:text-[#e35d1e] hover:bg-[#fff5ef] transition-colors"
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
                  className="p-1.5 rounded-sm text-[#555555] hover:text-[#be123c] hover:bg-[#fde8e8] transition-colors"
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
