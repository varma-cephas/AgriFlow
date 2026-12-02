import client from './axiosClient';

export type PlantingStatusFilter = 'Active' | 'ReadyToHarvest' | 'Harvested' | 'All';

export interface PlantingBatch {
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
  status: 'Active' | 'Harvested' | 'Failed';
  grade: string | null;
  listingCode: string | null;
  actualYield: number | null;
  yieldUnit: string | null;
  harvestDate: string | null;
  listingStatus: string | null;
  listingUnit: string | null;
  estimatedQty: number | null;
  reservedQty: number;
}

export interface PlantingCounts {
  active: number;
  readyToHarvest: number;
  harvested: number;
  all: number;
}

export interface PlantingListResult {
  counts: PlantingCounts;
  items: PlantingBatch[];
}

export interface PlantingListingSummary {
  listingId: number;
  listingCode: string;
  status: string;
  grade: string;
  unit: string;
  pricePerUnit: number;
  minOrderQty: number;
  estimatedQty: number | null;
  reservedQty: number;
  availableQty: number;
}

export interface PlantingReservation {
  orderItemId: number;
  orderNumber: string;
  buyerBusinessName: string;
  qty: number;
  reservedAt: string | null;
}

export interface PlantingDetail {
  batch: PlantingBatch;
  areaHa: number | null;
  listing: PlantingListingSummary | null;
  reservations: PlantingReservation[];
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
  expectedYield: number;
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

export function listPlantings(status: PlantingStatusFilter, farmerId?: number, signal?: AbortSignal) {
  return client.get<PlantingListResult>('/plantings', { params: { status, farmerId }, signal }).then(response => response.data);
}

export function getPlanting(id: number, farmerId?: number, signal?: AbortSignal) {
  return client.get<PlantingDetail>(`/plantings/${id}`, { params: { farmerId }, signal }).then(response => response.data);
}

export function recordPlanting(payload: RecordPlantingPayload, farmerId?: number) {
  return client.post<RecordPlantingResult>('/plantings', payload, { params: { farmerId } }).then(response => response.data);
}
