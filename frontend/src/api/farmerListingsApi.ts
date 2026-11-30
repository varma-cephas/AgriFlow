import { isAxiosError } from 'axios';
import client from './axiosClient';

export type ListingStatus = 'Upcoming' | 'Available' | 'SoldOut' | 'Hidden';
export type ListingFilter = ListingStatus | 'All';

export interface FarmListing {
  id: number;
  listingCode: string;
  batch: { id: number; code: string; predictedHarvestDate: string };
  crop: { id: number; name: string };
  grade: string;
  status: ListingStatus;
  hiddenBy?: 'Farmer' | 'Admin' | null;
  pricePerUnit: number;
  minimumOrder: number;
  unit: string;
  unitSizeKg: number | null;
  estimatedQuantity: number | null;
  availableQuantity: number;
  reservedQuantity: number;
  orderedQuantity: number;
}

interface ListingsResponse {
  listings: FarmListing[];
  counts: Record<'all' | 'upcoming' | 'available' | 'soldOut' | 'hidden', number>;
}

export type ListingChange =
  | { action: 'terms'; terms: { price: number; minimumOrder: number; unit: string; grade: string } }
  | { action: 'hide' | 'publish' };

export const farmerListingsApi = {
  list: (status: ListingFilter, farmerId: number | undefined, signal: AbortSignal) =>
    client.get<ListingsResponse>('/farmer/listings', { params: { status, farmerId }, signal }).then(r => r.data),
  update: (id: number, change: ListingChange, farmerId: number | undefined) => {
    const path = `/listings/${id}/${change.action}`;
    const config = { params: { farmerId } };
    return change.action === 'terms'
      ? client.put(path, change.terms, config)
      : client.post(path, undefined, config);
  },
};

export function listingError(error: unknown) {
  if (isAxiosError(error)) {
    const response = error.response;
    const data = response?.data;
    if (typeof data?.message === 'string') return data.message;
    const validation = Object.values(data?.errors ?? {}).flat().find(value => typeof value === 'string');
    if (typeof validation === 'string') return validation;
    if (response?.status === 401) return 'Please sign in again to manage listings.';
    if (response?.status === 403) return 'You do not have access to manage these listings.';
    if (response?.status === 404) return 'This listing could not be found.';
  }
  return 'AgriFlow could not load or save the listing. Try again.';
}
