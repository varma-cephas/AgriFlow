import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { MfaVerifyPage } from './pages/auth/MfaVerifyPage';
import { PendingVerificationPage } from './pages/auth/PendingVerificationPage';
import { FarmerDashboard } from './pages/farmer/FarmerDashboard';
import { FarmerListingsPage } from './pages/farmer/FarmerListings';
import { FarmerOrdersPage } from './pages/farmer/FarmerOrders';
import { FarmerWorkspace } from './pages/farmer/FarmerWorkspace';
import { FarmerInvoicesPage } from './pages/farmer/FarmerInvoices';
import { SeedStockPage } from './pages/farmer/SeedStockPage';
import { PlantingBatchesPage } from './pages/farmer/PlantingBatchesPage';
import { RecordPlantingPage } from './pages/farmer/RecordPlantingPage';
import { BuyerDashboard } from './pages/buyer/BuyerDashboard';
import { BuyerOrdersPage } from './pages/buyer/BuyerOrdersPage';
import { BuyerOrderDetailsPage } from './pages/buyer/BuyerOrderDetailsPage';
import { BuyerInvoicesPage } from './pages/buyer/BuyerInvoicesPage';
import { InvoiceDocumentPage } from './pages/InvoiceDocumentPage';
import { AgentDashboard } from './pages/agent/AgentDashboard';
import { NotFoundPage } from './pages/NotFoundPage';
import { AgentFarmerSeedStockPage } from './pages/agent/AgentFarmerSeedStockPage';
import { AgentFarmVisitsPage } from './pages/agent/AgentVisitsFarmPage';
import { AgentRegisterFarmerPage } from './pages/agent/AgentRegisterFarmerPage';
import { AgentAuditLogPage } from './pages/agent/AgentAuditLogPage';
import { AdminVerificationPage } from './pages/admin/AdminVerificationPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminAssignmentsPage } from './pages/admin/AdminAssignmentsPage';
import { AdminOrdersDisputesPage } from './pages/admin/AdminOrdersDisputesPage';
import { AdminModerationPage } from './pages/admin/AdminModerationPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import MarketplacePage from './pages/buyer/MarketplacePage';
import { ListingDetailsPage } from './pages/buyer/ListingDetailsPage';
import { AdminAuditLogsPage } from './pages/admin/AdminAuditLogsPage';


export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/mfa" element={<MfaVerifyPage />} />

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
            path="/admin/moderation"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminModerationPage />
              </ProtectedRoute>
            }
          />

          <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;