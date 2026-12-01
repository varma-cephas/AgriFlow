import client from './axiosClient';

export interface SeedStockItem {
  id: number;
  farmerId: number;
  cropId: number;
  cropName: string;
  variety: string;
  supplier: string | null;
  quantity: number;
  unit: string;
  lastUpdated: string;
  batchesCount: number;
  lowStock: boolean;
  maturityDays: number;
}

export interface CropOption {
  id: number;
  name: string;
  maturityDays: number;
}

export interface SeedStockPayload {
  cropId: number;
  variety: string;
  quantity: number;
  unit: string;
  supplier: string | null;
}

export function listSeedStock(userId: number, signal?: AbortSignal) {
  return client.get<SeedStockItem[]>('/seed-stock', { params: { userId }, signal }).then(response => response.data);
}

export function listCropOptions(userId: number, signal?: AbortSignal) {
  return client.get<CropOption[]>('/seed-stock/crops', { params: { userId }, signal }).then(response => response.data);
}

export function createSeedStock(userId: number, payload: SeedStockPayload) {
  return client.post<SeedStockItem>('/seed-stock', payload, { params: { userId } }).then(response => response.data);
}

export function updateSeedStock(userId: number, id: number, payload: SeedStockPayload) {
  return client.put<SeedStockItem>(`/seed-stock/${id}`, payload, { params: { userId } }).then(response => response.data);
}

export function deleteSeedStock(userId: number, id: number) {
  return client.delete<{ message: string }>(`/seed-stock/${id}`, { params: { userId } }).then(response => response.data);
}
