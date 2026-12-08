import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './i18n/LanguageContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PrivacyGate } from './components/PrivacyGate';

// Each page is its own chunk, downloaded the first time it is opened (keeps the first load small)
const LoginPage = lazy(() => import('./pages/auth/LoginPage').then(m => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage').then(m => ({ default: m.RegisterPage })));
const MfaVerifyPage = lazy(() => import('./pages/auth/MfaVerifyPage').then(m => ({ default: m.MfaVerifyPage })));
const PendingVerificationPage = lazy(() => import('./pages/auth/PendingVerificationPage').then(m => ({ default: m.PendingVerificationPage })));
const FarmerDashboard = lazy(() => import('./pages/farmer/FarmerDashboard').then(m => ({ default: m.FarmerDashboard })));
const FarmerListingsPage = lazy(() => import('./pages/farmer/FarmerListings').then(m => ({ default: m.FarmerListingsPage })));
const FarmerOrdersPage = lazy(() => import('./pages/farmer/FarmerOrders').then(m => ({ default: m.FarmerOrdersPage })));
const FarmerWorkspace = lazy(() => import('./pages/farmer/FarmerWorkspace').then(m => ({ default: m.FarmerWorkspace })));
const FarmerInvoicesPage = lazy(() => import('./pages/farmer/FarmerInvoices').then(m => ({ default: m.FarmerInvoicesPage })));
const SeedStockPage = lazy(() => import('./pages/farmer/SeedStockPage').then(m => ({ default: m.SeedStockPage })));
const PlantingBatchesPage = lazy(() => import('./pages/farmer/PlantingBatchesPage').then(m => ({ default: m.PlantingBatchesPage })));
const RecordPlantingPage = lazy(() => import('./pages/farmer/RecordPlantingPage').then(m => ({ default: m.RecordPlantingPage })));
const BuyerDashboard = lazy(() => import('./pages/buyer/BuyerDashboard').then(m => ({ default: m.BuyerDashboard })));
const BuyerOrdersPage = lazy(() => import('./pages/buyer/BuyerOrdersPage').then(m => ({ default: m.BuyerOrdersPage })));
const BuyerOrderDetailsPage = lazy(() => import('./pages/buyer/BuyerOrderDetailsPage').then(m => ({ default: m.BuyerOrderDetailsPage })));
const BuyerInvoicesPage = lazy(() => import('./pages/buyer/BuyerInvoicesPage').then(m => ({ default: m.BuyerInvoicesPage })));
const InvoiceDocumentPage = lazy(() => import('./pages/InvoiceDocumentPage').then(m => ({ default: m.InvoiceDocumentPage })));
const AgentDashboard = lazy(() => import('./pages/agent/AgentDashboard').then(m => ({ default: m.AgentDashboard })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then(m => ({ default: m.NotFoundPage })));
const AgentFarmerSeedStockPage = lazy(() => import('./pages/agent/AgentFarmerSeedStockPage').then(m => ({ default: m.AgentFarmerSeedStockPage })));
const AgentFarmVisitsPage = lazy(() => import('./pages/agent/AgentVisitsFarmPage').then(m => ({ default: m.AgentFarmVisitsPage })));
const AgentRegisterFarmerPage = lazy(() => import('./pages/agent/AgentRegisterFarmerPage').then(m => ({ default: m.AgentRegisterFarmerPage })));
const AgentMarketplacePage = lazy(() => import('./pages/agent/AgentMarketplacePage').then(m => ({ default: m.AgentMarketplacePage })));
const AgentAuditLogPage = lazy(() => import('./pages/agent/AgentAuditLogPage').then(m => ({ default: m.AgentAuditLogPage })));
const AdminVerificationPage = lazy(() => import('./pages/admin/AdminVerificationPage').then(m => ({ default: m.AdminVerificationPage })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })));
const AdminAssignmentsPage = lazy(() => import('./pages/admin/AdminAssignmentsPage').then(m => ({ default: m.AdminAssignmentsPage })));
const AdminOrdersDisputesPage = lazy(() => import('./pages/admin/AdminOrdersDisputesPage').then(m => ({ default: m.AdminOrdersDisputesPage })));
const AdminPaymentsPage = lazy(() => import('./pages/admin/AdminPaymentsPage').then(m => ({ default: m.AdminPaymentsPage })));
const AccountSettings = lazy(() => import('./components/AccountSettings').then(m => ({ default: m.AccountSettings })));
const AdminAccountPage = lazy(() => import('./pages/AccountPage').then(m => ({ default: m.AdminAccountPage })));
const AgentAccountPage = lazy(() => import('./pages/AccountPage').then(m => ({ default: m.AgentAccountPage })));
const BuyerAccountPage = lazy(() => import('./pages/AccountPage').then(m => ({ default: m.BuyerAccountPage })));
const AdminModerationPage = lazy(() => import('./pages/admin/AdminModerationPage').then(m => ({ default: m.AdminModerationPage })));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const MarketplacePage = lazy(() => import('./pages/buyer/MarketplacePage'));
const ListingDetailsPage = lazy(() => import('./pages/buyer/ListingDetailsPage').then(m => ({ default: m.ListingDetailsPage })));
const PrivacyNoticePage = lazy(() => import('./pages/PrivacyNoticePage').then(m => ({ default: m.PrivacyNoticePage })));
const AdminPrivacyPage = lazy(() => import('./pages/admin/AdminPrivacyPage').then(m => ({ default: m.AdminPrivacyPage })));
const AdminAuditLogsPage = lazy(() => import('./pages/admin/AdminAuditLogsPage').then(m => ({ default: m.AdminAuditLogsPage })));

function PageLoading() {
  return <p role="status" className="p-8 text-center text-sm text-[#526458]">Loading…</p>;
}

export function App() {
  return (
    <AuthProvider>
      <LanguageProvider>
      <BrowserRouter>
        <PrivacyGate />
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/mfa" element={<MfaVerifyPage />} />
          <Route path="/privacy" element={<PrivacyNoticePage />} />

          <Route
            path="/pending"
            element={
              <ProtectedRoute>
                <PendingVerificationPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/farmer"
            element={
              <ProtectedRoute allowedRoles={['Farmer']}>
                <FarmerWorkspace />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<FarmerDashboard />} />
            <Route path="listings" element={<FarmerListingsPage />} />
            <Route path="orders" element={<FarmerOrdersPage />} />
            <Route path="invoices" element={<FarmerInvoicesPage />} />
            <Route path="seed-stock" element={<SeedStockPage />} />
            <Route path="planting-batches" element={<PlantingBatchesPage />} />
            <Route path="planting-batches/new" element={<RecordPlantingPage />} />
            <Route path="account" element={<AccountSettings />} />
          </Route>
          <Route
            path="/farmer/invoices/:invoiceId/receipt"
            element={
              <ProtectedRoute allowedRoles={['Farmer']}>
                <InvoiceDocumentPage backTo="/farmer/invoices" backLabel="Back to invoices" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/buyer/dashboard"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <BuyerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/marketplace"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <MarketplacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/marketplace/:listingId"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <ListingDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/orders"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <BuyerOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/orders/:orderId"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <BuyerOrderDetailsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/invoices"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <BuyerInvoicesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/account"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <BuyerAccountPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/invoices/:invoiceId/receipt"
            element={
              <ProtectedRoute allowedRoles={['Buyer']}>
                <InvoiceDocumentPage backTo="/buyer/invoices" backLabel="Back to invoices" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/dashboard"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/agent/account"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentAccountPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/farmers/:farmerId/seed-stock"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentFarmerSeedStockPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/farm-visits"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentFarmVisitsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/register-farmer"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentRegisterFarmerPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/marketplace"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentMarketplacePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agent/audit-log"
            element={
              <ProtectedRoute allowedRoles={['Agent']}>
                <AgentAuditLogPage />
              </ProtectedRoute>
            }
          />

          {/* Admin */}
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="/admin/verification" element={<Navigate to="/admin/verification/businesses" replace />} />
          <Route
            path="/admin/verification/:tab"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminVerificationPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/users"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminUsersPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/assignments"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminAssignmentsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/orders"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminOrdersDisputesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/payments"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminPaymentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/account"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminAccountPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/invoices/:invoiceId/receipt"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <InvoiceDocumentPage backTo="/admin/payments" backLabel="Back to payments" />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/privacy"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminPrivacyPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/moderation"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminModerationPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminAuditLogsPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      </LanguageProvider>
    </AuthProvider>
  );
}

export default App;