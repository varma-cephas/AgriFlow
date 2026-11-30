// AGRI-25 – Buyer orders (GET /api/buyer/orders, POST /api/buyer/orders/{id}/cancel)

export type BuyerOrderStatus = 'Reserved' | 'Placed' | 'Confirmed' | 'Dispatched' | 'Delivered' | 'Cancelled';

export type BuyerOrderStatusFilter = 'All' | BuyerOrderStatus;

export interface BuyerOrder {
  id: number;
  orderNumber: string;
  createdAt: string;
  cropName: string;
  grade: string;
  listingCode: string;
  farmName: string;
  qtyRequested: number;
  qtyConfirmed: number | null;
  unit: string;
  total: number;
  status: BuyerOrderStatus;
  statusNote: string;
  canCancel: boolean;
  canCheckDelivery: boolean;
  canViewInvoice: boolean;
}

export interface BuyerOrderStatusCounts {
  all: number;
  reserved: number;
  placed: number;
  confirmed: number;
  dispatched: number;
  delivered: number;
  cancelled: number;
}

export interface BuyerOrdersResponse {
  items: BuyerOrder[];
  page: number;
  pageSize: number;
  totalCount: number;
  counts: BuyerOrderStatusCounts;
  farms: string[];
}

export interface BuyerOrderFilters {
  status: BuyerOrderStatusFilter;
  search: string;
  farm: string;
  from?: string; // yyyy-MM-dd
  to?: string; // yyyy-MM-dd
}
