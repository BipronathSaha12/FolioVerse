import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminDashboardModal } from '../components/AdminDashboardModal';
import { SeoHead } from '../components/SeoHead';

export const SellerDashboardPage = ({ onOpenAddBook, onEditBook, onDeleteBook, onRefreshCatalog }) => {
  const navigate = useNavigate();

  // Single-vendor store: Seller and Store Administrator share the unified Store Operations Dashboard
  return (
    <>
      <SeoHead
        title="Store Operations Dashboard | FolioVerse Bookshop"
        description="FolioVerse store management, inventory control, and payment verification panel."
        canonicalPath="/dashboard/admin"
        robots="noindex, nofollow"
      />
      <AdminDashboardModal
        isOpen={true}
        onClose={() => navigate('/')}
        onOpenAddBook={onOpenAddBook}
        onEditBook={onEditBook}
        onDeleteBook={onDeleteBook}
        onRefreshCatalog={onRefreshCatalog}
      />
    </>
  );
};
