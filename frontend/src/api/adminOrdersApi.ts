import axiosClient from './axiosClient';
import type { AdminOrdersQuery, AdminOrdersResponse } from '../types/dispute';

export const adminOrdersApi = {
  // All orders with filters, paging and KPIs (Admin)
  getOrders: async (query: AdminOrdersQuery, signal?: AbortSignal) => {
    const params = Object.fromEntries(
      Object.entries(query).filter(([, value]) => value !== undefined && value !== '')
    );
    const { data } = await axiosClient.get<AdminOrdersResponse>('/admin/orders', { params, signal });
    return data;
  },
};
