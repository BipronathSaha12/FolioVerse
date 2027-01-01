import React from 'react';
import { BookCard } from './BookCard';
import { BookX, RotateCcw, Sparkles } from 'lucide-react';

export const BookGrid = ({
  books,
  loading,
  onViewBook,
  onBuyBook,
  onEditBook,
  onDeleteBook,
  isAuthenticated,
  isAdmin = false,
  apiConnected = true,
  onRequireAuth,
  onResetFilters,
  onRetryConnection,
  onSeedDatabase,
  isSeeding,
  viewMode = 'grid',
}) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <div
            key={idx}
            className="bg-white rounded-sm overflow-hidden border border-[#e5e5e5] animate-pulse flex flex-col justify-between"
          >
            <div className="aspect-[3/4] bg-[#f5f5f5] w-full" />
            <div className="p-4 space-y-2.5">
              <div className="h-4 bg-[#eeeeee] rounded w-3/4" />
              <div className="h-3.5 bg-[#f2f2f2] rounded w-1/2" />
              <div className="pt-3 border-t border-[#eeeeee] flex gap-2">
                <div className="h-8 bg-[#f0f0f0] rounded-sm flex-1" />
                <div className="h-8 bg-[#f5f5f5] rounded-sm w-14" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!books || books.length === 0) {
    if (!apiConnected) {
      return (
        <div className="bg-white py-14 px-6 text-center rounded-sm border border-[#f0b9b9] my-6">
          <div className="w-14 h-14 rounded-full bg-[#fdecec] flex items-center justify-center mx-auto text-[#be123c] mb-4">
            <BookX className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[#1e1e1e]">Backend API Unavailable</h3>
          <p className="text-xs sm:text-sm text-[#666666] mt-2 max-w-md mx-auto leading-relaxed">
            Unable to load books from the backend server right now. If the Render server is waking up from sleep, click Retry Connection.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {onRetryConnection && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="btn-orange-cta inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-sm transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-white py-14 px-6 text-center rounded-sm border border-[#e5e5e5] my-6">
        <div className="w-14 h-14 rounded-full bg-[#fff3ec] flex items-center justify-center mx-auto text-[#b93f0a] mb-4">
          <BookX className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-[#1e1e1e]">No Books Found in Catalog</h3>
        <p className="text-xs sm:text-sm text-[#595959] mt-2 max-w-md mx-auto leading-relaxed">
          No books matched your active search query, category, or subcategory filter.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#1e1e1e] bg-white hover:bg-[#fff5ef] hover:text-[#b93f0a] border border-[#dddddd] hover:border-[#b93f0a] rounded-sm transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Filters</span>
          </button>

          {isAdmin && onSeedDatabase && (
            <button
              type="button"
              onClick={onSeedDatabase}
              disabled={isSeeding}
              className="btn-orange-cta inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold disabled:opacity-50 rounded-sm transition-colors"
            >
              <Sparkles className={`w-4 h-4 ${isSeeding ? 'animate-spin' : ''}`} />
              <span>{isSeeding ? 'Populating Catalog...' : 'Seed 2,000 Books'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        viewMode === 'list'
          ? 'flex flex-col gap-4'
          : 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch'
      }
    >
      {books.map((book) => (
        <BookCard
          key={book.id}
          book={book}
          onView={onViewBook}
          onBuy={onBuyBook}
          onEdit={onEditBook}
          onDelete={onDeleteBook}
          isAuthenticated={isAuthenticated}
          onRequireAuth={onRequireAuth}
          viewMode={viewMode}
        />
      ))}
    </div>
  );
};
