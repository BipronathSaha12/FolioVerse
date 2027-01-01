import React from 'react';
import { useNavigate } from 'react-router-dom';
import { BuyerDashboardModal } from '../components/BuyerDashboardModal';
import { SeoHead } from '../components/SeoHead';

export const BuyerDashboardPage = () => {
  const navigate = useNavigate();

  return (
    <>
      <SeoHead
        title="Buyer Dashboard | FolioVerse Bookshop"
        description="Manage your FolioVerse book orders and payment history."
        canonicalPath="/dashboard/buyer"
        robots="noindex, nofollow"
      />
      <BuyerDashboardModal
        isOpen={true}
        onClose={() => navigate('/')}
      />
    </>
  );
};
