import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, RotateCcw } from 'lucide-react';

export const CategorySidebar = ({
  categoryFilter,
  subcategoryFilter,
  onSelectCategory,
  onSelectSubcategory,
  inStockOnly,
  onInStockToggle,
  languageFilter,
  onLanguageChange,
  onResetFilters,
}) => {
  const categories = [
    {
      name: 'Literature & Novel',
      subcategories: ['Bengali Literature', 'English Literature', 'World Classics', 'Poetry & Plays'],
    },
    {
      name: 'Science',
      subcategories: ['Physics', 'Astronomy & Cosmology', 'Biology & Genetics', 'Computer Science'],
    },
    {
      name: 'Technology',
      subcategories: ['Artificial Intelligence & ML', 'Software Architecture', 'Web & Cloud Engineering'],
    },
    {
      name: 'Fiction',
      subcategories: ['Fantasy & Magic', 'Science Fiction', 'Mystery & Detective', 'Psychological Thriller'],
    },
    {
      name: 'Music',
      subcategories: ['Music Theory & Composition', 'Biographies & Memoirs', 'Instruments & Performance'],
    },
  ];

  const hasFilters = Boolean(categoryFilter || subcategoryFilter || inStockOnly || languageFilter);

  return (
    <aside aria-label="Bookstore categories and filters" className="space-y-6">
      {/* Booklab Orange-Header Categories Widget */}
      <div className="bg-white border border-[#e5e5e5] rounded-md overflow-hidden shadow-2xs">
        <div className="booklab-orange-bar bg-[#b93f0a] px-4 py-3 text-white font-bold text-sm tracking-wide">
          All Categories
        </div>

        <ul className="divide-y divide-[#eeeeee] text-[13px]">
          <li>
            <Link
              to="/"
              onClick={() => {
                onSelectCategory('');
                onSelectSubcategory('');
              }}
              className={`flex items-center justify-between px-4 py-2.5 transition-colors ${
                !categoryFilter
                  ? 'bg-[#fff5ef] text-[#b93f0a] font-bold'
                  : 'bg-white text-[#444444] hover:bg-[#fff5ef] hover:text-[#b93f0a]'
              }`}
            >
              <span>All Books</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-60" />
            </Link>
          </li>

          {categories.map((cat, idx) => {
            const isActive = categoryFilter === cat.name;
            return (
              <li key={cat.name}>
                <Link
                  to={`/?category=${encodeURIComponent(cat.name)}`}
                  onClick={() => {
                    onSelectCategory(cat.name);
                    onSelectSubcategory('');
                  }}
                  className={`flex items-center justify-between px-4 py-2.5 transition-colors ${
                    isActive
                      ? 'bg-[#fff5ef] text-[#b93f0a] font-bold'
                      : idx % 2 === 0
                      ? 'bg-[#fafafa] text-[#444444] hover:bg-[#fff5ef] hover:text-[#b93f0a]'
                      : 'bg-white text-[#444444] hover:bg-[#fff5ef] hover:text-[#b93f0a]'
                  }`}
                >
                  <span>{cat.name}</span>
                  <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                </Link>

                {/* Subcategories nested cleanly when active */}
                {isActive && (
                  <ul className="bg-[#fffaf7] border-t border-[#f3e5dc] divide-y divide-[#f6ece6]">
                    {cat.subcategories.map((sub) => (
                      <li key={sub}>
                        <Link
                          to={`/?category=${encodeURIComponent(cat.name)}&subcategory=${encodeURIComponent(sub)}`}
                          onClick={() => onSelectSubcategory(sub)}
                          className={`block pl-7 pr-4 py-2 text-xs transition-colors ${
                            subcategoryFilter === sub
                              ? 'text-[#b93f0a] font-bold'
                              : 'text-[#555555] hover:text-[#b93f0a]'
                          }`}
                        >
                          {sub}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Booklab Refine Search Widget */}
      <div className="bg-white border border-[#e5e5e5] rounded-md overflow-hidden shadow-2xs">
        <div className="bg-[#f3f3f3] border-b border-[#e5e5e5] px-4 py-3 text-[#222222] font-bold text-sm flex items-center justify-between">
          <span>Refine Search</span>
          {hasFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] font-semibold text-[#b93f0a] hover:underline flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>

        <div className="p-4 space-y-5 text-[13px]">
          {/* Availability Group */}
          <div>
            <h3 className="font-bold text-[#222222] text-xs uppercase tracking-wider mb-2.5">
              Availability
            </h3>
            <label className="flex items-center gap-2.5 text-[#4a4a4a] hover:text-[#b93f0a] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => onInStockToggle(e.target.checked)}
                className="w-4 h-4 accent-[#b93f0a] rounded border-[#cccccc]"
              />
              <span>In Stock Only</span>
            </label>
          </div>

          {/* Language Group */}
          <div className="pt-3 border-t border-[#eeeeee]">
            <h3 className="font-bold text-[#222222] text-xs uppercase tracking-wider mb-2.5">
              Language
            </h3>
            <div className="space-y-2">
              {[
                { label: 'All Languages', value: '' },
                { label: 'Bengali', value: 'Bengali' },
                { label: 'English', value: 'English' },
              ].map((lang) => (
                <label
                  key={lang.label}
                  className="flex items-center gap-2.5 text-[#4a4a4a] hover:text-[#b93f0a] cursor-pointer select-none"
                >
                  <input
                    type="radio"
                    name="sidebar-language"
                    checked={languageFilter === lang.value}
                    onChange={() => onLanguageChange(lang.value)}
                    className="w-3.5 h-3.5 accent-[#b93f0a]"
                  />
                  <span>{lang.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
