// Admin marketplace moderation – matches /api/admin/moderation

export type ModerationTab = 'Reported' | 'Hidden' | 'All';

export type ListingStatus = 'Upcoming' | 'Available' | 'SoldOut' | 'Hidden';

export interface OpenReport {
  id: number;
  reason: string;
  reporterBusiness: string;
  reportedAt: string;
}

export interface ModerationListing {
  id: number;
  listingCode: string;
  crop: string;
  status: ListingStatus;
  pricePerUnit: number; // RWF
  unit: string;
  farmName: string;
  hiddenBy: 'Admin' | 'Farmer' | null;
  hiddenReason: string | null;
  openReports: OpenReport[];
}

export interface ModerationKpis {
  liveListings: number;
  openReports: number;
  hiddenThisMonth: number;
  resolvedThisMonth: number;
}

export interface ModerationTabCounts {
  reported: number;
  hidden: number;
  all: number;
}

export interface ModerationResponse {
  kpis: ModerationKpis;
  counts: ModerationTabCounts;
  tab: ModerationTab;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  listings: ModerationListing[];
}

export interface HideListingResponse {
  listingId: number;
  listingCode: string;
  status: ListingStatus;
  hiddenBy: string;
  hiddenReason: string;
  reportsClosed: number;
  message: string;
}

export interface KeepReportResponse {
  reportId: number;
  listingId: number;
  status: 'Kept';
  reviewedByUserId: number;
  reviewedAt: string;
  reviewNote: string | null;
  message: string;
}
