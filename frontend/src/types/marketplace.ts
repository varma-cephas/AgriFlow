export interface MarketplaceListing {
  id: number;
  code: string;
  crop: string;
  grade: string;
  farmName: string;
  district: string;
  province: string;
  status: 'Available' | 'Upcoming';
  pricePerUnit: number;
  unit: string;
  minOrderQty: number;
  availableQty: number;
  harvestDate: string;
  // null until the farm has enough ratings to show
  ratingAverage?: number | null;
  ratingCount?: number;
}

export interface MarketplaceResponse {
  items: MarketplaceListing[];
  counts: { all: number; available: number; upcoming: number };
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  filters: { crops: string[]; provinces: string[] };
}

export interface MarketplaceParams {
  tab?: string;
  crop?: string;
  province?: string;
  grade?: string;
  search?: string;
  sort?: string;
  page?: number;
}