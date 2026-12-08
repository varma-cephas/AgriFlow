// AGRI-35 – invoices for buyers and farmers. Amounts are RWF.

export type InvoiceStatus = 'Unpaid' | 'Overdue' | 'Paid';
export type InvoiceStatusFilter = 'Unpaid' | 'Paid' | 'All';

export interface InvoiceStatusCounts {
  all: number;
  unpaid: number; // includes overdue
  paid: number;
}

// ---------- Buyer ----------

export interface BuyerInvoice {
  id: number;
  invoiceNumber: string;
  issuedAt: string;
  orderId: number;
  orderNumber: string;
  farmName: string;
  cropName: string;
  qtyAccepted: number;
  qtyRejected: number;
  unit: string;
  amount: number;
  dueDate: string; // yyyy-MM-dd
  status: InvoiceStatus;
  paidAt: string | null;
  paymentPending: boolean; // a reported payment is waiting for an admin
}

export interface BuyerInvoiceTotals {
  unpaidCount: number;
  unpaidTotal: number;
  dueThisWeekCount: number;
  dueThisWeek: number;
  nextDueInvoiceNumber: string | null;
  nextDueDate: string | null;
  paidThisMonthCount: number;
  paidThisMonth: number;
  overdueCount: number;
  overdueTotal: number;
}

export interface BuyerInvoicesResponse {
  totals: BuyerInvoiceTotals;
  counts: InvoiceStatusCounts;
  invoices: BuyerInvoice[];
}

// ---------- Farmer ----------

export interface FarmerInvoice {
  id: number;
  invoiceNumber: string;
  issuedAt: string;
  buyerBusiness: string;
  buyerCity: string;
  orderId: number;
  orderNumber: string;
  qtyAccepted: number;
  qtyRejected: number;
  unit: string;
  amount: number;
  dueDate: string;
  status: InvoiceStatus;
  paidAt: string | null;
  paymentPending: boolean;
}

export interface FarmerInvoiceTotals {
  paidThisMonthCount: number;
  paidThisMonth: number;
  waitingCount: number;
  waitingForPayment: number;
  overdueCount: number;
  overdue: number;
}

export interface FarmerInvoicesResponse {
  totals: FarmerInvoiceTotals;
  counts: InvoiceStatusCounts;
  invoices: FarmerInvoice[];
}

// ---------- Details / payment ----------

export interface InvoiceLine {
  orderItemId: number;
  listingCode: string;
  cropName: string;
  grade: string;
  unit: string;
  unitPrice: number;
  qtyDispatched: number | null;
  qtyAccepted: number;
  qtyRejected: number;
  rejectReason: string | null;
  lineTotal: number;
}

export interface InvoiceDetails {
  id: number;
  invoiceNumber: string;
  status: InvoiceStatus;
  issuedAt: string;
  dueDate: string;
  amount: number;
  paidAt: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  orderId: number;
  orderNumber: string;
  deliveryAddress: string;
  buyerBusinessId: number;
  buyerBusiness: string;
  farmerId: number;
  farmName: string;
  lines: InvoiceLine[];
  payments: Payment[]; // newest first
}

// ---------- Payments ----------

export type PaymentMethod = 'MobileMoney' | 'BankTransfer' | 'Cash';
export type PaymentStatus = 'Pending' | 'Confirmed' | 'Rejected';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  MobileMoney: 'Mobile money',
  BankTransfer: 'Bank transfer',
  Cash: 'Cash',
};

export interface Payment {
  id: number;
  invoiceId: number;
  amount: number;
  method: PaymentMethod;
  reference: string;
  paidOn: string; // yyyy-MM-dd
  status: PaymentStatus;
  submittedAt: string;
  reviewedAt: string | null; // confirmed or rejected at
  rejectReason: string | null;
  receiptNumber: string | null; // set when confirmed, e.g. RCT-00042
}

export interface ReportPaymentRequest {
  paymentMethod: PaymentMethod;
  reference: string;
  paidOn: string; // yyyy-MM-dd
}
