import React from 'react';
import {
  Sparkles,
  BookOpen,
  PlusCircle,
  ShoppingBag,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Tag,
  Mail,
  Store,
  Users,
} from 'lucide-react';

export const HeroSection = ({
  totalBooks,
  onOpenSellBook,
  onSelectCategory,
  onSelectSubcategory,
  onOpenAuth,
  onOpenContact,
}) => {
  return (
    <section className="relative overflow-hidden pt-8 pb-10 sm:pt-14 sm:pb-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        {/* Marketplace Pill Badge */}
        <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold mb-5 shadow-sm">
          <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-slate-300">Digital Book Marketplace</span>
          <span className="text-slate-500">•</span>
          <span className="text-emerald-400 font-bold">{totalBooks ? totalBooks.toLocaleString() : '2,000'}+ Books In Stock</span>
        </div>

        {/* Main Headline */}
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white max-w-3xl mx-auto leading-[1.15]">
          Curated Books for Curious Minds,{' '}
          <span className="text-cyan-400">
            Delivered Seamlessly
          </span>
        </h1>

        {/* Subtitle */}
        <p className="mt-4 text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
          Browse verified titles across{' '}
          <span className="text-slate-200 font-semibold">
            Science, Technology, Fiction, Bengali &amp; English Literature, and Music
          </span>
          . Order with live stock tracking or list your own books for sale.
        </p>

        {/* Action Buttons */}
        <div className="mt-7 sm:mt-9 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#catalog"
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-600 hover:to-emerald-600 rounded-xl shadow-sm transition-all active:scale-95"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Browse Catalog</span>
            <ArrowRight className="w-4 h-4" />
          </a>

          <button
            onClick={onOpenSellBook}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl shadow-sm transition-all active:scale-95"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <span>List a Book</span>
          </button>

          <button
            onClick={onOpenContact}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-300 hover:text-white rounded-xl transition-colors"
          >
            <Mail className="w-4 h-4 text-cyan-400" />
            <span>Contact</span>
          </button>
        </div>

        {/* 4 Clean Bookstore Highlights */}
        <div className="mt-9 sm:mt-11 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 max-w-5xl mx-auto">
          <div className="glass-card p-4 rounded-2xl text-left">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Catalog</span>
              <BookOpen className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-white">{totalBooks ? totalBooks.toLocaleString() : '2,000'}+ Books</div>
          </div>

          <div className="glass-card p-4 rounded-2xl text-left">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Categories</span>
              <Tag className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-white">5 Main Genres</div>
          </div>

          <div className="glass-card p-4 rounded-2xl text-left">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Literature</span>
              <Sparkles className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-white">বাংলা &amp; English</div>
          </div>

          <div className="glass-card p-4 rounded-2xl text-left">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Checkout</span>
              <ShieldCheck className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-white">MFS &amp; COD</div>
          </div>
        </div>

        {/* Direct Category Quick Presets */}
        <div className="mt-6 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-slate-400 font-medium mr-1">Explore:</span>
          {[
            { label: 'Bengali Literature', cat: 'Literature & Novel', sub: 'Bengali Literature' },
            { label: 'English Literature', cat: 'Literature & Novel', sub: 'English Literature' },
            { label: 'Science', cat: 'Science', sub: '' },
            { label: 'Technology', cat: 'Technology', sub: '' },
            { label: 'Fiction', cat: 'Fiction', sub: '' },
            { label: 'Music', cat: 'Music', sub: '' },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => {
                if (onSelectCategory) onSelectCategory(item.cat);
                if (onSelectSubcategory) onSelectSubcategory(item.sub);
                const catalogEl = document.getElementById('catalog');
                if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-medium transition-colors text-xs"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
