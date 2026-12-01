import axiosClient from './axiosClient';
import type {
  BuyerOrder,
  BuyerOrderDetails,
  BuyerOrderFilters,
  BuyerOrdersResponse,
  DeliveryCheckLine,
  DeliveryCheckResult,
} from '../types/buyer';

const BASE = '/buyer/orders';

// Only send filters that are set, so the URL stays clean.
function filterParams(filters: BuyerOrderFilters) {
  return {
    status: filters.status !== 'All' ? filters.status : undefined,
    search: filters.search.trim() || undefined,
    farm: filters.farm || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
  };
}

export const buyerOrdersApi = {
  // Orders of the signed-in buyer's business, with counts per status and the farm list
  getOrders: async (filters: BuyerOrderFilters, page: number) => {
    const { data } = await axiosClient.get<BuyerOrdersResponse>(BASE, {
      params: { ...filterParams(filters), page },
    });
    return data;
  },

  // CSV of every order matching the filters (not just the current page)
  exportCsv: async (filters: BuyerOrderFilters) => {
    const { data } = await axiosClient.get<Blob>(`${BASE}/export`, {
      params: filterParams(filters),
      responseType: 'blob',
    });
    return data;
  },

  // Only while the order is Placed; the quantity goes back to the listing
  cancelOrder: async (orderId: number, reason: string) => {
    const { data } = await axiosClient.post<BuyerOrder>(`${BASE}/${orderId}/cancel`, { reason });
    return data;
  },

  // Items, farm, timeline and invoice of one order of the buyer's business
  getOrderDetails: async (orderId: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<BuyerOrderDetails>(`${BASE}/${orderId}`, { signal });
    return data;
  },

  // Accept/reject every dispatched item; creates the invoice (billed on accepted qty only)
  submitDeliveryCheck: async (orderId: number, items: DeliveryCheckLine[]) => {
    const { data } = await axiosClient.post<DeliveryCheckResult>(`${BASE}/${orderId}/delivery-check`, { items });
    return data;
  },
};
