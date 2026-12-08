import axiosClient from './axiosClient';
import type {
  BuyerInvoicesResponse,
  FarmerInvoicesResponse,
  InvoiceDetails,
  InvoiceStatusFilter,
  Payment,
  ReportPaymentRequest,
} from '../types/invoice';

export const invoicesApi = {
  // Invoices of the signed-in buyer's business, with totals and tab counts
  getBuyerInvoices: async (status: InvoiceStatusFilter, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<BuyerInvoicesResponse>('/buyer/invoices', { params: { status }, signal });
    return data;
  },

  // Invoices for orders of the farmer's listings (agents pass farmerId)
  getFarmerInvoices: async (status: InvoiceStatusFilter, farmerId?: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<FarmerInvoicesResponse>('/farmer/invoices', {
      params: { status, farmerId },
      signal,
    });
    return data;
  },

  // Buyer's business, farmer of the order, or Admin
  getInvoice: async (id: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<InvoiceDetails>(`/invoices/${id}`, { signal });
    return data;
  },

  // The buyer reports a payment made by MoMo, bank or cash; it waits for an admin to confirm it
  reportPayment: async (id: number, request: ReportPaymentRequest) => {
    const { data } = await axiosClient.post<Payment>(`/invoices/${id}/pay`, request);
    return data;
  },
};
