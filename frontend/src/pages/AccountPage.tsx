import React from 'react';
import { AccountSettings } from '../components/AccountSettings';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AgentLayout } from '../components/agent/AgentLayout';
import { BuyerLayout } from '../components/buyer/BuyerLayout';

// The Account page inside each workspace's layout. The farmer workspace renders AccountSettings in its own outlet.

export const AdminAccountPage: React.FC = () => (
  <AdminLayout breadcrumb={['Account']}>
    <AccountSettings />
  </AdminLayout>
);

export const AgentAccountPage: React.FC = () => (
  <AgentLayout breadcrumb="Account">
    <AccountSettings />
  </AgentLayout>
);

export const BuyerAccountPage: React.FC = () => (
  <BuyerLayout breadcrumb="Account">
    <AccountSettings />
  </BuyerLayout>
);
