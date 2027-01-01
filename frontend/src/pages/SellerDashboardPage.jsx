import React from 'react';
import { useNavigate } from 'react-router-dom';
import { SellerDashboardModal } from '../components/SellerDashboardModal';
import { SeoHead } from '../components/SeoHead';

export const SellerDashboardPage = ({ onOpenAddBook, onEditBook, onRefreshCatalog }) => {
  const navigate = useNavigate();

  return (
    <>
      <SeoHead
        title="Seller Portal | FolioVerse Bookshop"
        description="Manage your FolioVerse catalog listings and sales analytics."
        canonicalPath="/dashboard/seller"
        robots="noindex, nofollow"
      />
      <SellerDashboardModal
        isOpen={true}
        onClose={() => navigate('/')}
        onOpenAddBook={onOpenAddBook}
        onEditBook={onEditBook}
        onRefreshCatalog={onRefreshCatalog}
      />
    </>
  );
};
