import React from 'react';
import { BookOpen, PlusCircle } from 'lucide-react';

export const HeroSection = ({
  totalBooks,
  canManageBooks = false,
  onOpenSellBook,
}) => {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden bg-[#f5f3ee] border border-[#e5e2da] rounded-md px-6 py-7 sm:px-9 sm:py-8 mb-6"
    >
      <div className="flex flex-col md:flex-row items-center justify-between gap-6">
        {/* Left: Booklab Promotional Typography (Single-Vendor Storefront) */}
        <div className="max-w-xl text-center md:text-left">
          <div className="text-xl sm:text-2xl font-bold text-[#b93f0a] tracking-tight">
            {totalBooks ? totalBooks.toLocaleString() : '2,000'}+ Books In Stock
          </div>
          <h1
            id="hero-heading"
            className="text-2xl sm:text-3xl font-light text-[#222222] tracking-tight mt-1 leading-snug"
          >
            Best Book Collection &amp; Online Bookshop
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-[#4a4a4a] leading-relaxed">
            Explore verified Bengali &amp; English Literature, Science, Technology, Fiction, and Music editions.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
            <a
              href="#catalog"
              className="btn-dark-cta inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-sm transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Browse Collection</span>
            </a>
            {canManageBooks && onOpenSellBook && (
              <button
                type="button"
                onClick={onOpenSellBook}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1e1e1e] bg-white hover:bg-[#fff5ef] hover:text-[#b93f0a] border border-[#d9d9d9] hover:border-[#b93f0a] rounded-sm transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5 text-[#b93f0a]" />
                <span>Add New Book</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Minimalist Wooden Shelf Book Illustration */}
        <div className="hidden sm:flex flex-col items-center shrink-0 pr-2" aria-hidden="true">
          <div className="flex items-end gap-1.5 px-3 pt-2">
            <div className="w-5 h-20 bg-[#1e1e1e] rounded-t-xs shadow-xs" />
            <div className="w-6 h-24 bg-[#b93f0a] rounded-t-xs shadow-xs" />
            <div className="w-4 h-16 bg-[#9a3408] rounded-t-xs shadow-xs" />
            <div className="w-7 h-22 bg-[#34495e] rounded-t-xs shadow-xs" />
            <div className="w-5 h-18 bg-[#d9822b] rounded-t-xs shadow-xs" />
            <div className="w-6 h-24 bg-[#222222] rounded-t-xs shadow-xs" />
          </div>
          <div className="w-44 h-2.5 bg-[#c59b6d] rounded-xs shadow-sm" />
        </div>
      </div>
    </section>
  );
};
