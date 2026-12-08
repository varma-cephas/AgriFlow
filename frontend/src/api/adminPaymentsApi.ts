import axiosClient from './axiosClient';
import type { AdminPaymentRow, AdminPaymentsResponse, AdminPaymentStatusFilter } from '../types/adminPayments';

export const adminPaymentsApi = {
  getPayments: async (status: AdminPaymentStatusFilter, page: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<AdminPaymentsResponse>('/admin/payments', {
      params: { status, page, pageSize: 20 },
      signal,
    });
    return data;
  },

  // Marks the invoice paid
  confirm: async (id: number) => {
    const { data } = await axiosClient.post<AdminPaymentRow>(`/admin/payments/${id}/confirm`);
    return data;
  },

  // The invoice stays unpaid; the buyer is told the reason
  reject: async (id: number, reason: string) => {
    const { data } = await axiosClient.post<AdminPaymentRow>(`/admin/payments/${id}/reject`, { reason });
    return data;
  },
};
