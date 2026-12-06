// AGRI-37 – disputes and admin orders

export type DisputeStatus = 'Open' | 'Resolved';
export type DisputeStatusFilter = DisputeStatus | 'All';
export type DisputeOutcome = 'BuyerCheck' | 'FarmSide' | 'Split';

export interface DisputeSummary {
  id: number;
  status: DisputeStatus;
  farmerStatement: string | null;
  buyerStatement: string | null;
  outcome: DisputeOutcome | null;
  billedQty: number | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface DisputeCreated {
  id: number;
  orderItemId: number;
  status: DisputeStatus;
  farmerStatement: string | null;
  buyerStatement: string | null;
  createdAt: string;
}

// Delivered item of the farmer's with a rejected quantity, plus its latest dispute (if any)
export interface FarmerDisputableItem {
  orderItemId: number;
  orderId: number;
  orderNumber: string;
  buyerBusiness: string;
  cropName: string;
  grade: string;
  unit: string;
  unitPrice: number;
  qtyDispatched: number | null;
  qtyAccepted: number | null;
  qtyRejected: number | null;
  rejectReason: string | null;
  dispute: DisputeSummary | null;
}

export interface BuyerOrderDispute {
  orderItemId: number;
  farmName: string;
  cropName: string;
  grade: string;
  unit: string;
  unitPrice: number;
  qtyDispatched: number | null;
  qtyAccepted: number | null;
  qtyRejected: number | null;
  rejectReason: string | null;
  dispute: DisputeSummary;
}

export interface AdminDisputeRow {
  id: number;
  status: DisputeStatus;
  createdAt: string;
  orderId: number;
  orderNumber: string;
  buyerBusinessId: number;
  buyerBusiness: string;
  farmerId: number;
  farmName: string;
  orderItemId: number;
  listingCode: string;
  cropName: string;
  unit: string;
  unitPrice: number;
  qtyDispatched: number | null;
  qtyAccepted: number | null;
  qtyRejected: number | null;
  rejectReason: string | null;
  farmerStatement: string | null;
  buyerStatement: string | null;
  outcome: DisputeOutcome | null;
  billedQty: number | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  invoiceAmount: number | null;
  invoiceStatus: string | null;
}

export interface AdminDisputesResponse {
  counts: { all: number; open: number; resolved: number };
  disputes: AdminDisputeRow[];
}

export interface ResolveDisputeResult {
  id: number;
  status: DisputeStatus;
  outcome: DisputeOutcome;
  billedQty: number;
  resolutionNote: string;
  resolvedAt: string;
  invoiceId: number;
  invoiceNumber: string;
  previousInvoiceAmount: number;
  invoiceAmount: number;
}

// ---------- Admin orders ----------

export type AdminOrderStatus =
  | 'Reserved'
  | 'Placed'
  | 'Confirmed'
  | 'Dispatched'
  | 'Delivered'
  | 'Invoiced'
  | 'Paid'
  | 'Cancelled';

export interface AdminOrdersQuery {
  status?: AdminOrderStatus | '';
  buyer?: string;
  farm?: string;
  from?: string; // yyyy-MM-dd
  to?: string;
  search?: string;
  page?: number;
}

export interface AdminOrderRow {
  id: number;
  orderNumber: string;
  createdAt: string;
  buyerBusinessId: number;
  buyerBusiness: string;
  farmName: string;
  item: string;
  quantity: number;
  unit: string;
  totalAmount: number;
  status: AdminOrderStatus;
}

export interface AdminOrdersKpis {
  ordersThisMonth: number;
  ordersThisMonthValue: number;
  openDisputes: number;
  cancelledThisMonth: number;
  unpaidInvoicesCount: number;
  unpaidInvoicesTotal: number;
}

export interface AdminOrdersResponse {
  kpis: AdminOrdersKpis;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  orders: AdminOrderRow[];
}

// What an outcome would bill, mirroring the server rule.
export function billedQtyFor(
  outcome: DisputeOutcome,
  q: { qtyDispatched: number | null; qtyAccepted: number | null; qtyRejected: number | null }
): number {
  const accepted = q.qtyAccepted ?? 0;
  const rejected = q.qtyRejected ?? 0;
  if (outcome === 'BuyerCheck') return accepted;
  if (outcome === 'FarmSide') return q.qtyDispatched ?? accepted + rejected;
  return accepted + Math.floor(rejected / 2);
}

export const OUTCOME_LABELS: Record<DisputeOutcome, string> = {
  BuyerCheck: 'Kept the buyer’s check',
  FarmSide: 'Sided with the farm',
  Split: 'Split the difference',
};
