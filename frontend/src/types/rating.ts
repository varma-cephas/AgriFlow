export interface Rating {
  id: number;
  stars: number;
  comment?: string | null;
  commentHidden: boolean;
  createdAt: string;
  updatedAt: string;
}

// One farm in a buyer's order, and whether the buyer can rate it now
export interface RateableFarm {
  farmerId: number;
  farmName: string;
  canRate: boolean;
  notPossibleReason?: string | null;
  rateBy?: string | null;
  rating?: Rating | null;
}

export type RatingReportStatus = 'Open' | 'Kept' | 'Hidden';

export interface FarmRatingItem extends Rating {
  orderNumber: string;
  buyer: string;
  reportStatus?: RatingReportStatus | null;
  reviewNote?: string | null;
}

export interface FarmRatings {
  average: number | null;
  count: number;
  shownToBuyers: boolean;
  minRatingsToShow: number;
  items: FarmRatingItem[];
}

export interface AdminRatingReport extends FarmRatingItem {
  farmName: string;
  reportReason?: string | null;
  reportedAt?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
}

export interface AdminRatingReportList {
  items: AdminRatingReport[];
  openCount: number;
}
