import client from './axiosClient';

export interface ActivePlantingBatch {
  batchId: number;
  batchCode: string;
  fieldName: string | null;
  cropName: string;
  variety: string;
  quantityPlanted: number;
  seedUnit: string;
  plantingDate: string;
  predictedHarvestDate: string;
  daysRemaining: number;
  status: 'Active';
  grade: string | null;
  listingCode: string | null;
}

export interface RecordPlantingPayload {
  seedStockId: number;
  quantityPlanted: number;
  plantingDate: string;
  fieldName: string | null;
  areaHa: number | null;
  unit: string;
  grade: string;
  pricePerUnit: number;
  minOrderQty: number;
  openForReservation: boolean;
}

export interface RecordPlantingResult {
  batchId: number;
  batchCode: string;
  listingCode: string;
  listingStatus: string;
  isListingHidden: boolean;
  unverifiedFarmNote: string | null;
  cropName: string;
  cropVariety: string;
  maturityDays: number;
  plantingDate: string;
  predictedHarvestDate: string;
  quantityPlanted: number;
  remainingQuantity: number;
  lowStock: boolean;
}

export function listActiveBatches(userId: number, signal?: AbortSignal) {
  return client.get<ActivePlantingBatch[]>('/planting-batches/active', { params: { userId }, signal }).then(response => response.data);
}

export function recordPlanting(userId: number, payload: RecordPlantingPayload) {
  return client.post<RecordPlantingResult>('/planting-batches', payload, { params: { userId } }).then(response => response.data);
}
