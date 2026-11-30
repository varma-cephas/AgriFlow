import { isAxiosError } from 'axios';
import client from './axiosClient';
import type { VerificationStatus } from '../types/auth';

export interface FarmDashboardData {
  farmer: { id: number; name: string; farm: string; district: string; verificationStatus: VerificationStatus };
  kpis: {
    activeBatches: number;
    batchesReadyWithin14Days: number;
    quantityReservedByBuyers: number;
    salesThisMonthRwf: number;
    lowSeedCount: number;
  };
  supplyPipeline: {
    weekStart: string;
    weekEnd: string;
    expectedHarvest: number;
    expectedHarvestQuantity: number;
    quantityReserved: number;
  }[];
  needsAttention: {
    ordersToConfirm: { count: number; totalValueRwf: number };
    batchesReadyToHarvest: number;
    lowSeedStocks: number;
    deliveriesAwaitingBuyerCheck: number;
  };
  upcomingHarvests: {
    batchId: number;
    batchCode: string;
    crop: string | null;
    expectedHarvestDate: string;
    quantityPlanted: number;
    status: string;
  }[];
  ordersToConfirm: {
    orderId: number;
    orderNumber: string;
    listingId: number;
    listingCode: string;
    quantity: number;
    valueRwf: number;
    deliveryDate: string | null;
    createdAt: string;
    status: string;
  }[];
}

export function getFarmerDashboard(farmerId: number | undefined, signal: AbortSignal) {
  return client.get<FarmDashboardData>('/farmer/dashboard', { params: { farmerId }, signal }).then(response => response.data);
}

export function dashboardError(error: unknown) {
  if (isAxiosError(error)) {
    const message: unknown = error.response?.data?.message;
    if (typeof message === 'string') return message;
    if (error.response?.status === 401) return 'Please sign in again to view the farm dashboard.';
    if (error.response?.status === 403) return 'You do not have access to this farm dashboard.';
  }
  return 'The farm dashboard could not load. Please try again.';
}
