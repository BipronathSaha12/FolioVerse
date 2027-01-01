import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  PlusCircle,
  ShoppingBag,
  ShieldCheck,
  ArrowRight,
  Tag,
  Mail,
  Award,
} from 'lucide-react';

export const HeroSection = ({
  totalBooks,
  onOpenSellBook,
  onSelectCategory,
  onSelectSubcategory,
  onOpenContact,
}) => {
  const exploreLinks = [
    { label: 'Bengali Literature', cat: 'Literature & Novel', sub: 'Bengali Literature' },
    { label: 'English Literature', cat: 'Literature & Novel', sub: 'English Literature' },
    { label: 'Science', cat: 'Science', sub: '' },
    { label: 'Technology', cat: 'Technology', sub: '' },
    { label: 'Fiction', cat: 'Fiction', sub: '' },
    { label: 'Music', cat: 'Music', sub: '' },
  ];

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative border-b border-slate-800/80 pt-8 pb-10 sm:pt-12 sm:pb-14"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        {/* Bookish Editorial Pill */}
        <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold mb-5 shadow-xs">
          <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-slate-300">Bookish Digital Library &amp; Bookstore</span>
          <span className="text-slate-500">•</span>
          <span className="text-emerald-400 font-bold">
            {totalBooks ? totalBooks.toLocaleString() : '2,000'}+ Curated Titles
          </span>
        </div>

        {/* Classic Serif Editorial Headline (Single H1 per Home Page) */}
        <h1
          id="hero-heading"
          className="font-serif text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-white max-w-3xl mx-auto leading-[1.18]"
        >
          Discover Timeless Literature &amp;{' '}
          <span className="text-emerald-400 italic">Curated Knowledge</span>
        </h1>

        {/* Concise Bookstore Summary */}
        <p className="mt-4 text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
          Your dedicated online bookshop for{' '}
          <span className="text-slate-200 font-semibold">
            Bengali &amp; English Classics, Science, Technology, Fiction, and Music
          </span>
          . Verified stock availability, instant MFS &amp; Cash on Delivery checkout, and direct independent seller listings.
        </p>

        {/* Primary Bookshop Actions */}
        <div className="mt-7 sm:mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#catalog"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-emerald-800 hover:bg-emerald-700 rounded-xl shadow-sm transition-all active:scale-95"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Browse Book Catalog</span>
            <ArrowRight className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={onOpenSellBook}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl shadow-sm transition-all active:scale-95"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <span>Sell a Book</span>
          </button>

          <button
            type="button"
            onClick={onOpenContact}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-300 hover:text-white rounded-xl transition-colors"
          >
            <Mail className="w-4 h-4 text-emerald-400" />
            <span>Bookshop Support</span>
          </button>
        </div>

        {/* 4 Classic Bookstore Trust & Quality Highlights */}
        <div className="mt-9 sm:mt-11 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 max-w-5xl mx-auto">
          <div className="glass-card p-4 rounded-xl text-left">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Collection</span>
              <BookOpen className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="font-serif text-lg sm:text-xl font-bold text-white">
              {totalBooks ? totalBooks.toLocaleString() : '2,000'}+ Books
            </div>
          </div>

          <div className="glass-card p-4 rounded-xl text-left">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Departments</span>
              <Tag className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="font-serif text-lg sm:text-xl font-bold text-white">5 Curated Genres</div>
          </div>

          <div className="glass-card p-4 rounded-xl text-left">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Editions</span>
              <Award className="w-4 h-4 text-amber-400" />
            </div>
            <div className="font-serif text-lg sm:text-xl font-bold text-white">বাংলা &amp; English</div>
          </div>

          <div className="glass-card p-4 rounded-xl text-left">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Payments</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="font-serif text-lg sm:text-xl font-bold text-white">bKash, Nagad &amp; COD</div>
          </div>
        </div>

        {/* Crawlable Semantic Genre Links */}
        <nav
          aria-label="Popular book genres"
          className="mt-6 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-2 text-xs"
        >
          <span className="text-slate-400 font-medium mr-1">Departments:</span>
          {exploreLinks.map((item) => {
            const targetUrl = item.sub
              ? `/?category=${encodeURIComponent(item.cat)}&subcategory=${encodeURIComponent(item.sub)}`
              : `/?category=${encodeURIComponent(item.cat)}`;
            return (
              <Link
                key={item.label}
                to={targetUrl}
                onClick={() => {
                  if (onSelectCategory) onSelectCategory(item.cat);
                  if (onSelectSubcategory) onSelectSubcategory(item.sub);
                  const catalogEl = document.getElementById('catalog');
                  if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth' });
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-medium transition-colors text-xs"
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
};
