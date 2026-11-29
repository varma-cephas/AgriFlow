import { isAxiosError } from 'axios';
import client from './axiosClient';

export interface BuyerOrderItem {
  itemId: number;
  status: string;
  farm: string | null;
  item: string | null;
  unitPriceRwf: number;
  orderedQty: number;
  confirmedQty: number | null;
  dispatchedQty: number | null;
  acceptedQty: number | null;
  rejectedQty: number | null;
  rejectionReason: string | null;
  vehicle: string | null;
  activityTimeline: { eventName: string; at: string }[];
}

export interface BuyerInvoice {
  invoiceNumber: string;
  amount: number;
  status: string;
  dueDate: string;
}

export interface BuyerOrder {
  orderId: number;
  orderNumber: string;
  status: string;
  deliveryDate: string | null;
  deliveryAddress: string | null;
  totalAmountRwf: number;
  invoice: BuyerInvoice | null;
  items: BuyerOrderItem[];
}

interface DeliveryCheck {
  itemId: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string;
  note?: string;
}

export interface DeliveryCheckResult {
  itemId: number;
  status: string;
  acceptedQty: number;
  rejectedQty: number;
  invoiceNumber: string;
  amountRwf: number;
  invoiceStatus: string;
  dueDate: string;
}

export function isBuyerOrderId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647;
}

export const buyerOrdersApi = {
  details: (orderId: string, signal: AbortSignal) =>
    client.get<BuyerOrder>(`/buyer/orders/${orderId}`, { signal }).then(response => response.data),
  deliveryCheck: (orderId: string, body: DeliveryCheck) =>
    client.post<DeliveryCheckResult>(`/buyer/orders/${orderId}/delivery-check`, body).then(response => response.data),
};

export function buyerOrdersError(error: unknown, fallback: string) {
  if (isAxiosError(error)) {
    const response = error.response;
    if (response?.status === 401) return 'Your session has expired. Sign in again to continue.';
    if (response?.status === 403) return 'You do not have access to buyer orders.';
    if (response?.status === 404) return 'This order or item could not be found for your business.';
    const data = response?.data;
    if (typeof data?.message === 'string') return data.message;
    const validation = Object.values(data?.errors ?? {}).flat().find(message => typeof message === 'string');
    if (typeof validation === 'string') return validation;
  }
  return fallback;
}
