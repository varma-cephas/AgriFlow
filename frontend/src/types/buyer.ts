export interface BuyerDashboardKpis {
  openOrders: number;
  openOrdersArrivingThisWeek: number;
  reservationCount: number;
  reservedValue: number;
  reservedKg: number;
  reservedFarms: number;
  reservedCrops: number;
  spendThisMonth: number;
  unpaidInvoices: number;
  unpaidInvoicesAmount: number;
  amountDueThisWeek: number;
}

export interface BuyerIncomingWeek {
  week: number;
  from: string;
  to: string;
  confirmedKg: number;
  reservedKg: number;
}

export type BuyerAttentionKind = 'DeliveryCheck' | 'InvoiceDue' | 'PartlyFilled' | 'NewSupply';

export interface BuyerAttentionItem {
  kind: BuyerAttentionKind;
  title: string;
  detail: string;
  orderId: number | null;
  listingId: number | null;
}

export interface BuyerNeedsAttention {
  deliveriesToCheck: number;
  invoicesDueSoon: number;
  partlyFilledReservations: number;
  newUpcomingSupply: number;
  items: BuyerAttentionItem[];
}

export interface BuyerRecentOrder {
  id: number;
  orderNumber: string;
  status: string;
  statusNote: string;
  totalAmount: number;
  deliveryDate: string | null;
  createdAt: string;
  itemName: string;
  listingCode: string;
  farmName: string;
  quantityText: string;
  itemCount: number;
}

export interface BuyerDashboardResponse {
  businessName: string;
  verificationStatus: string;
  userName: string;
  kpis: BuyerDashboardKpis;
  incomingSupply: BuyerIncomingWeek[];
  needsAttention: BuyerNeedsAttention;
  recentOrders: BuyerRecentOrder[];
  upcomingHarvestsAvailable: number;
}
// AGRI-25 – Buyer orders (GET /api/buyer/orders, POST /api/buyer/orders/{id}/cancel)

export type BuyerOrderStatus = 'Reserved' | 'Placed' | 'Confirmed' | 'Dispatched' | 'Delivered' | 'Cancelled';

export type BuyerOrderStatusFilter = 'All' | BuyerOrderStatus;

export interface BuyerOrder {
  id: number;
  orderNumber: string;
  createdAt: string;
  cropName: string;
  grade: string;
  listingCode: string;
  farmName: string;
  qtyRequested: number;
  qtyConfirmed: number | null;
  unit: string;
  total: number;
  status: BuyerOrderStatus;
  statusNote: string;
  canCancel: boolean;
  canCheckDelivery: boolean;
  canViewInvoice: boolean;
}

export interface BuyerOrderStatusCounts {
  all: number;
  reserved: number;
  placed: number;
  confirmed: number;
  dispatched: number;
  delivered: number;
  cancelled: number;
}

export interface BuyerOrdersResponse {
  items: BuyerOrder[];
  page: number;
  pageSize: number;
  totalCount: number;
  counts: BuyerOrderStatusCounts;
  farms: string[];
}

export interface BuyerOrderFilters {
  status: BuyerOrderStatusFilter;
  search: string;
  farm: string;
  from?: string; // yyyy-MM-dd
  to?: string; // yyyy-MM-dd
}

// AGRI-34 – Order details & delivery check
// (GET /api/buyer/orders/{id}, POST /api/buyer/orders/{id}/delivery-check)

export interface BuyerOrderFarm {
  name: string;
  farmer: string;
  district: string;
  phone: string | null;
}

export interface BuyerOrderItemDetail {
  orderItemId: number;
  cropName: string;
  grade: string;
  unit: string;
  unitPrice: number;
  qtyRequested: number;
  qtyConfirmed: number | null;
  qtyDispatched: number | null;
  qtyAccepted: number | null;
  qtyRejected: number | null;
  rejectReason: string | null;
  vehicleInfo: string | null;
  status: BuyerOrderStatus;
}

export interface BuyerOrderTimeline {
  placedAt: string;
  confirmedAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
}

export interface BuyerInvoiceSummary {
  invoiceNumber: string;
  amount: number;
  status: 'Unpaid' | 'Paid';
  dueDate: string; // yyyy-MM-dd
}

export interface BuyerOrderDetails {
  id: number;
  orderNumber: string;
  status: BuyerOrderStatus;
  totalAmount: number;
  farm: BuyerOrderFarm | null;
  items: BuyerOrderItemDetail[];
  deliveryDate: string | null; // yyyy-MM-dd
  deliveryAddress: string;
  vehicleInfo: string | null;
  timeline: BuyerOrderTimeline;
  invoice: BuyerInvoiceSummary | null;
  canCheckDelivery: boolean;
}

export interface DeliveryCheckLine {
  orderItemId: number;
  qtyAccepted: number;
  qtyRejected: number;
  rejectReason?: string;
  note?: string;
}

export interface DeliveryCheckResult {
  invoiceNumber: string;
  amount: number;
  dueDate: string; // yyyy-MM-dd
}
