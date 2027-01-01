import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminDashboardModal } from '../components/AdminDashboardModal';
import { SeoHead } from '../components/SeoHead';

export const AdminDashboardPage = ({ onOpenAddBook, onEditBook, onRefreshCatalog }) => {
  const navigate = useNavigate();

  return (
    <>
      <SeoHead
        title="Admin Operations | FolioVerse Bookshop"
        description="FolioVerse store administration and payment verification panel."
        canonicalPath="/dashboard/admin"
        robots="noindex, nofollow"
      />
      <AdminDashboardModal
        isOpen={true}
        onClose={() => navigate('/')}
        onOpenAddBook={onOpenAddBook}
        onEditBook={onEditBook}
        onRefreshCatalog={onRefreshCatalog}
      />
    </>
  );
};
