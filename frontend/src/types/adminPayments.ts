import type { PaymentMethod, PaymentStatus } from './invoice';

export type AdminPaymentStatusFilter = PaymentStatus | 'All';

export interface AdminPaymentRow {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  invoiceAmount: number; // the invoice total now
  amount: number; // the amount when the payment was reported
  invoiceStatus: 'Unpaid' | 'Paid';
  orderId: number;
  orderNumber: string;
  buyerBusiness: string;
  farmName: string;
  method: PaymentMethod;
  reference: string;
  paidOn: string;
  status: PaymentStatus;
  submittedBy: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  receiptNumber: string | null;
}

export interface AdminPaymentsResponse {
  counts: { pending: number; confirmed: number; rejected: number };
  totalCount: number;
  page: number;
  pageSize: number;
  items: AdminPaymentRow[];
}
