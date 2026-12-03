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

export function listSeedStock(signal?: AbortSignal) {
  return client.get<SeedStockItem[]>('/seed-stock', { signal }).then(response => response.data);
}

export function listCropOptions(signal?: AbortSignal) {
  return client.get<CropOption[]>('/seed-stock/crops', { signal }).then(response => response.data);
}

export function createSeedStock(payload: SeedStockPayload) {
  return client.post<SeedStockItem>('/seed-stock', payload).then(response => response.data);
}

export function updateSeedStock(id: number, payload: SeedStockPayload) {
  return client.put<SeedStockItem>(`/seed-stock/${id}`, payload).then(response => response.data);
}

export function deleteSeedStock(id: number) {
  return client.delete(`/seed-stock/${id}`).then(() => undefined);
}
