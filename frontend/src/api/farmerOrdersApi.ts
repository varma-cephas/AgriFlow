import { isAxiosError } from 'axios';
import client from './axiosClient';

export type OrderStatus = 'Placed' | 'Reserved' | 'Confirmed' | 'Dispatched' | 'Delivered' | 'Cancelled';
export type OrderFilter = 'All' | 'ToConfirm' | Exclude<OrderStatus, 'Placed'>;

export interface FarmerOrder {
  itemId: number;
  orderNumber: string;
  buyer: { business: string; city: string };
  item: { listingId: number; listingCode: string; cropId: number; cropName: string; grade: string; unit: string };
  requestedQty: number;
  confirmedQty: number | null;
  dispatchedQty: number | null;
  valueRwf: number;
  unitPriceRwf: number;
  deliverBy: string | null;
  createdAt: string;
  reservedAt: string | null;
  status: OrderStatus;
  vehicleInfo: string | null;
}

interface FarmerOrdersResponse {
  orders: FarmerOrder[];
  counts: Record<'total' | 'toConfirm' | 'reserved' | 'confirmed' | 'dispatched' | 'delivered' | 'cancelled', number>;
  totals: { toConfirmValueRwf: number; paidThisMonthRwf: number; paidInvoicesThisMonth: number };
}

export type OrderChange =
  | { action: 'confirm'; body: { quantityToSupply: number; deliveryDate: string } }
  | { action: 'dispatch'; body: { vehicleInfo?: string } }
  | { action: 'cancel'; body: { reason: string } };

const path = '/farmer/orders';

export const farmerOrdersApi = {
  list: (filter: OrderFilter, farmerId: number | undefined, signal: AbortSignal) =>
    client.get<FarmerOrdersResponse>(path, { params: { status: filter === 'All' ? undefined : filter, farmerId }, signal })
      .then(response => response.data),
  update: (itemId: number, change: OrderChange, farmerId?: number) =>
    client.post(`${path}/${itemId}/${change.action}`, change.body, { params: { farmerId } }),
};

export function farmerOrdersError(error: unknown) {
  if (isAxiosError(error)) {
    const response = error.response;
    if (response?.status === 401) return 'Your session has expired. Sign in again to continue.';
    if (response?.status === 403) return response.data?.message ?? 'You do not have access to these orders.';
    if (response?.status === 404) return 'This order item could not be found.';
    if (response?.status === 409) return response.data?.message ?? 'The order status has changed. Refresh and try again.';
    const validation = Object.values(response?.data?.errors ?? {}).flat().find(message => typeof message === 'string');
    return response?.data?.message ?? validation ?? 'AgriFlow could not load or save the order information. Try again.';
  }
  return 'Something went wrong. Try again.';
}
