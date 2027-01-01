import React from 'react';
import { LayoutGrid, List, Search, X, ArrowUpDown } from 'lucide-react';

export const FilterBar = ({
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryChange,
  subcategoryFilter,
  onSubcategoryChange,
  inStockOnly,
  onInStockToggle,
  ordering,
  onOrderingChange,
  onResetFilters,
  totalResults,
  viewMode = 'grid',
  onViewModeChange,
}) => {
  const categoryTaxonomy = {
    'Literature & Novel': [
      'Bengali Literature',
      'English Literature',
      'World Classics',
      'Poetry & Plays',
    ],
    'Science': [
      'Physics',
      'Astronomy & Cosmology',
      'Biology & Genetics',
      'Computer Science',
    ],
    'Technology': [
      'Artificial Intelligence & ML',
      'Software Architecture',
      'Web & Cloud Engineering',
    ],
    'Fiction': [
      'Fantasy & Magic',
      'Science Fiction',
      'Mystery & Detective',
    ],
    'Music': [
      'Music Theory & Composition',
      'Biographies & Memoirs',
      'Instruments & Performance',
    ],
  };

  const quickPills =
    categoryFilter && categoryTaxonomy[categoryFilter]
      ? categoryTaxonomy[categoryFilter].map((sub) => ({ label: sub, cat: categoryFilter, sub }))
      : [
          { label: 'Bengali Literature', cat: 'Literature & Novel', sub: 'Bengali Literature' },
          { label: 'English Literature', cat: 'Literature & Novel', sub: 'English Literature' },
          { label: 'Physics', cat: 'Science', sub: 'Physics' },
          { label: 'Artificial Intelligence & ML', cat: 'Technology', sub: 'Artificial Intelligence & ML' },
        ];

  const hasActiveFilters = searchQuery || categoryFilter || subcategoryFilter || inStockOnly || ordering;

  return (
    <div className="space-y-4 mb-6">
      {/* Mobile Quick Genre Selector (< 1024px when sidebar is hidden below/collapsed) */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          onClick={() => {
            onCategoryChange('');
            onSubcategoryChange('');
          }}
          className={`shrink-0 px-3 py-1.5 rounded-sm text-xs font-bold border transition-colors ${
            !categoryFilter
              ? 'bg-[#e35d1e] border-[#e35d1e] text-white'
              : 'bg-white border-[#e5e5e5] text-[#444444]'
          }`}
        >
          All Genres
        </button>
        {Object.keys(categoryTaxonomy).map((cat) => (
          <button
            key={cat}
            onClick={() => {
              onCategoryChange(cat);
              onSubcategoryChange('');
            }}
            className={`shrink-0 px-3 py-1.5 rounded-sm text-xs font-bold border transition-colors ${
              categoryFilter === cat
                ? 'bg-[#e35d1e] border-[#e35d1e] text-white'
                : 'bg-white border-[#e5e5e5] text-[#444444]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Booklab Refine Search Subcategory Chips */}
      <div>
        <div className="text-xs font-bold text-[#222222] mb-2.5">Refine Search</div>
        <div className="flex flex-wrap items-center gap-2">
          {quickPills.map((pill) => {
            const active = subcategoryFilter === pill.sub;
            return (
              <button
                key={pill.label}
                type="button"
                onClick={() => {
                  onCategoryChange(pill.cat);
                  onSubcategoryChange(active ? '' : pill.sub);
                }}
                className={`px-3 py-1.5 rounded-sm text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#e35d1e] border-[#e35d1e] text-white font-semibold'
                    : 'bg-white border-[#e0e0e0] text-[#555555] hover:border-[#e35d1e] hover:text-[#e35d1e] hover:bg-[#fff5ef]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3 py-1.5 rounded-sm text-xs font-semibold border border-[#f0a783] bg-[#fff5ef] text-[#e35d1e] hover:bg-[#e35d1e] hover:text-white transition-colors flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Booklab Catalog Toolbar (Grid/List Switcher + Search + Sort By) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2.5 px-3.5 bg-[#fafafa] border border-[#e8e8e8] rounded-sm">
        {/* Left: Grid / List Icons + Total Results */}
        <div className="flex items-center gap-3">
          {onViewModeChange && (
            <div className="flex items-center gap-1 border-r border-[#e5e5e5] pr-3">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                aria-label="Grid view"
                title="Grid view"
                className={`p-1.5 rounded-sm border transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-[#e35d1e] border-[#e35d1e] text-white'
                    : 'bg-white border-[#dddddd] text-[#555555] hover:border-[#e35d1e] hover:text-[#e35d1e]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('list')}
                aria-label="List view"
                title="List view"
                className={`p-1.5 rounded-sm border transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[#e35d1e] border-[#e35d1e] text-white'
                    : 'bg-white border-[#dddddd] text-[#555555] hover:border-[#e35d1e] hover:text-[#e35d1e]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          )}

          <span className="text-xs font-medium text-[#555555]">
            <strong className="text-[#1e1e1e]">{totalResults ? totalResults.toLocaleString() : 0}</strong> Books Found
          </span>
        </div>

        {/* Right: Quick Search Filter + Stock Toggle + Sort By */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 text-[#888888] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter results..."
              className="w-full pl-8 pr-7 py-1.5 rounded-sm border border-[#dddddd] bg-white text-xs text-[#222222] focus:outline-none focus:border-[#e35d1e]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#888888] hover:text-[#e35d1e]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onInStockToggle(!inStockOnly)}
            className={`lg:hidden px-2.5 py-1.5 rounded-sm border text-xs font-semibold transition-colors ${
              inStockOnly
                ? 'bg-[#e35d1e] border-[#e35d1e] text-white'
                : 'bg-white border-[#dddddd] text-[#555555]'
            }`}
          >
            In Stock
          </button>

          <div className="flex items-center gap-1.5">
            <label htmlFor="book-ordering-select" className="text-xs font-semibold text-[#555555] hidden sm:inline">
              Sort By:
            </label>
            <div className="relative">
              <select
                id="book-ordering-select"
                name="ordering"
                aria-label="Sort and order books"
                value={ordering}
                onChange={(e) => onOrderingChange(e.target.value)}
                className="pl-2.5 pr-7 py-1.5 rounded-sm border border-[#dddddd] bg-white text-xs text-[#222222] focus:outline-none focus:border-[#e35d1e] appearance-none cursor-pointer"
              >
                <option value="">Default</option>
                <option value="price">Price: Low to High</option>
                <option value="-price">Price: High to Low</option>
                <option value="title">Title: A to Z</option>
                <option value="-stock">Highest Stock</option>
              </select>
              <ArrowUpDown className="w-3 h-3 text-[#777777] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
