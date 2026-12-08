// AGRI-24 / AGRI-40 – Listing details, place order, report listing

export interface ListingTraceability {
  seedVariety: string | null;
  seedSupplier: string | null;
  plantingDate: string; // yyyy-MM-dd
  expectedHarvestDate: string;
  harvestDate: string | null;
  harvestAmount: number | null;
  harvestUnit: string | null;
  listedAt: string;
  batchCode: string;
  fieldName: string | null;
}

export interface ListingFarm {
  farmName: string;
  farmerName: string;
  district: string;
  province: string;
  trackRecord: {
    ordersDelivered: number;
    onTimePercent: number | null;
    rejectedPercent: number | null;
  };
  rating?: {
    average: number | null;     // null until the farm has minRatingsToShow ratings
    count: number;
    minRatingsToShow: number;
    recent: { stars: number; comment?: string | null; buyer: string; createdAt: string }[];
  } | null;
}

export interface ListingDetail {
  id: number;
  code: string;
  status: 'Available' | 'Upcoming' | 'SoldOut';
  crop: string;
  grade: string;
  description: string | null;
  pricePerUnit: number;
  unit: string;
  unitSizeKg: number | null;
  minOrderQty: number;
  availableQty: number; // Available: stock now. Upcoming: still unreserved. SoldOut: 0
  openForReservation: boolean;
  traceability: ListingTraceability;
  farm: ListingFarm;
}

export interface PlaceOrderPayload {
  listingId: number;
  quantity: number;
  deliveryDate: string; // yyyy-MM-dd
  deliveryAddress: string;
}

export interface PlaceOrderResponse {
  orderNumber: string;
  listingId: number;
  listingCode: string;
  crop: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  deliveryDate: string;
  status: string;
}

export interface ReportListingResponse {
  reportId: number;
  listingId: number;
  listingCode: string;
  reason: string;
  status: string;
  createdAt: string;
}
