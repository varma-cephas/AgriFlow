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