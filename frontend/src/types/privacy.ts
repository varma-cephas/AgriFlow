export type PrivacyRequestStatus = 'Pending' | 'Completed' | 'Rejected';

export interface PrivacyRequest {
  id: number;
  type: string;
  status: PrivacyRequestStatus;
  reason?: string | null;
  requestedAt: string;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export interface PrivacyStatus {
  currentVersion: string;
  acceptedVersion?: string | null;
  acceptedAt?: string | null;
  acceptanceNeeded: boolean;
  latestRequest?: PrivacyRequest | null;
  // Why an erasure request cannot be made now (open orders, staff account), or null
  erasureBlockedReason?: string | null;
}

export interface AdminPrivacyRequest extends PrivacyRequest {
  userId: number;
  fullName: string;
  email?: string | null;
  role: string;
  farmOrBusiness?: string | null;
  reviewedBy?: string | null;
  // Open orders or unpaid invoices that stop the erasure for now
  blockedReason?: string | null;
}

export interface AdminPrivacyRequestList {
  items: AdminPrivacyRequest[];
  pendingCount: number;
}
