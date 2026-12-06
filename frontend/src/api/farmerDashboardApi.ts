import { isAxiosError } from 'axios';
import client from './axiosClient';
import type { VerificationStatus } from '../types/auth';

export interface FarmDashboardData {
  farmer: {
    id: number;
    name: string;
    farm: string;
    district: string;
    province: string;
    fieldCount: number;
    verificationStatus: VerificationStatus;
  };
  kpis: {
    activeBatches: number;
    batchesReadyWithin14Days: number;
    newBatchesThisMonth: number;
    reservedTonnes: number;
    reservedListings: number;
    salesThisMonthRwf: number;
    salesChangePercent: number | null;
    deliveredOrdersThisMonth: number;
    lowSeedCount: number;
    lowSeedCrops: string[];
  };
  supplyPipeline: {
    weekStart: string;
    weekEnd: string;
    expectedTonnes: number;
    reservedTonnes: number;
  }[];
  needsAttention: {
    ordersToConfirm: { count: number; totalValueRwf: number; buyers: string[] };
    batchesReadyToHarvest: { count: number; crops: string[] };
    lowSeedStocks: { count: number; items: string[] };
    deliveriesAwaitingBuyerCheck: {
      count: number;
      first: { orderNumber: string; crop: string; quantity: number; unit: string } | null;
    };
  };
  upcomingHarvests: {
    batchId: number;
    batchCode: string;
    crop: string | null;
    variety: string | null;
    listingCode: string | null;
    plantingDate: string;
    grade: string | null;
    fieldName: string | null;
    expectedHarvestDate: string;
    estimatedQty: number | null;
    estimatedTonnes: number | null;
    reservedQty: number;
    reservedTonnes: number | null;
    unit: string | null;
    unitSizeKg: number | null;
    status: 'Ready' | 'Growing';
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
