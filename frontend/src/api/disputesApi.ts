import { isAxiosError } from 'axios';
import axiosClient from './axiosClient';
import type {
  AdminDisputesResponse,
  BuyerOrderDispute,
  DisputeCreated,
  DisputeOutcome,
  DisputeStatusFilter,
  FarmerDisputableItem,
  ResolveDisputeResult,
} from '../types/dispute';

export const disputesApi = {
  // Farmer (or agent with farmerId): delivered items with a rejected quantity + their latest dispute
  getFarmerDisputes: async (farmerId?: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<FarmerDisputableItem[]>('/farmer/disputes', { params: { farmerId }, signal });
    return data;
  },

  // Farmer (or agent with farmerId) raises a dispute on a rejected quantity
  raise: async (orderItemId: number, farmerStatement: string, farmerId?: number) => {
    const { data } = await axiosClient.post<DisputeCreated>('/disputes', { orderItemId, farmerStatement, farmerId });
    return data;
  },

  // Buyer: disputes on one of the business's orders
  getBuyerOrderDisputes: async (orderId: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<BuyerOrderDispute[]>(`/buyer/orders/${orderId}/disputes`, { signal });
    return data;
  },

  // Buyer adds (or edits) their side while the dispute is open
  addBuyerStatement: async (disputeId: number, statement: string) => {
    const { data } = await axiosClient.put<DisputeCreated>(`/disputes/${disputeId}/buyer-statement`, { statement });
    return data;
  },

  // Admin
  getAdminDisputes: async (status: DisputeStatusFilter, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<AdminDisputesResponse>('/admin/disputes', { params: { status }, signal });
    return data;
  },

  resolve: async (disputeId: number, outcome: DisputeOutcome, note: string) => {
    const { data } = await axiosClient.post<ResolveDisputeResult>(`/admin/disputes/${disputeId}/resolve`, { outcome, note });
    return data;
  },
};

// Server error bodies are { message }; fall back to a plain sentence.
export function disputeError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return 'Your session has expired. Sign in again to continue.';
    const message = error.response?.data?.message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}
