import client from './axiosClient';

export interface HarvestReservationPreview {
  orderItemId: number;
  orderId: number;
  orderNumber: string;
  buyerName: string;
  city: string;
  reservedAt: string | null;
  reservedQty: number;
  outcome: 'Filled' | 'Partly' | 'Cancelled';
  allocated: number;
  shortfall: number;
  cancelType: 'Shortfall' | null;
}

export interface HarvestPreview {
  batchId: number;
  batchCode: string;
  cropName: string;
  variety: string;
  fieldName: string | null;
  plantingDate: string;
  listingCode: string;
  actualYield: number;
  totalReserved: number;
  totalAllocated: number;
  totalShortfall: number;
  leftToSell: number;
  listingStatus: 'Available' | 'SoldOut';
  warningMessage: string;
  reservations: HarvestReservationPreview[];
}

export interface RecordHarvestRequest {
  actualYield: number;
  yieldUnit: string;
  harvestDate: string;
  grade: string;
}

export interface RecordHarvestResponse {
  batchId: number;
  batchCode: string;
  listingCode: string;
  actualYield: number;
  yieldUnit: string;
  leftToSell: number;
  listingStatus: 'Available' | 'SoldOut';
  filledCount: number;
  partlyCount: number;
  cancelledCount: number;
  message: string;
}

export function getHarvestPreview(
  batchId: number,
  actualYield: number,
  userId: number,
  farmerId?: number,
  yieldUnit?: string,
) {
  return client.get<HarvestPreview>(`/plantings/${batchId}/harvest-preview`, {
    params: { actualYield, userId, farmerId, yieldUnit },
  }).then(response => response.data);
}

export function recordHarvest(
  batchId: number,
  userId: number,
  farmerId: number | undefined,
  request: RecordHarvestRequest,
) {
  return client.post<RecordHarvestResponse>(`/plantings/${batchId}/harvest`, request, {
    params: { userId, farmerId },
  }).then(response => response.data);
}
