// Types for the Admin Verification API (AGRI-36) – /api/admin/verification/*

export type BusinessVerificationStatus = 'Pending' | 'Verified' | 'Rejected';
export type FarmVerificationStatus = 'Unverified' | 'Verified' | 'Rejected';

// ---------- Businesses ----------

export interface BusinessStatusCounts {
  pending: number;
  verified: number;
  rejected: number;
}

export interface BusinessChecks {
  rdbCodeLooksValid: boolean;
  duplicateName: boolean;
}

export interface BusinessVerificationItem {
  id: number;
  name: string;
  businessType: string;
  rdbCompanyCode: string;
  address: string;
  city: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  submittedAt: string;
  verificationStatus: BusinessVerificationStatus;
  verifiedByUserId: number | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  checks: BusinessChecks;
}

export interface BusinessStats {
  verifiedThisMonth: number;
  rejectedLast90Days: number;
}

export interface BusinessVerificationListResponse {
  status: BusinessVerificationStatus;
  counts: BusinessStatusCounts;
  stats: BusinessStats;
  items: BusinessVerificationItem[];
}

// ---------- Farms ----------

export interface FarmStatusCounts {
  unverified: number;
  verified: number;
  rejected: number;
}

export interface FarmChecks {
  nationalIdUsedElsewhere: boolean;
  upiUsedElsewhere: boolean;
}

export interface FarmVerificationItem {
  farmerId: number;
  farmerName: string;
  phone: string | null;
  farmName: string;
  nationalIdMasked: string;
  landUpi: string;
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  mainCrops: string;
  farmSizeHa: number | null;
  cooperativeName: string | null;
  cooperativeMemberNo: string | null;
  submittedAt: string;
  verificationStatus: FarmVerificationStatus;
  verifiedByUserId: number | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  openVisitRequests: number;
  checks: FarmChecks;
}

/** verifiedTotal / verifiedByAgents include agent-registered farms; counts only cover the self-registered queue. */
export interface FarmStats {
  verifiedTotal: number;
  verifiedByAgents: number;
  rejectedLast90Days: number;
  visitsDueThisWeek: number;
}

export interface FarmVerificationListResponse {
  status: FarmVerificationStatus;
  counts: FarmStatusCounts;
  openVisitRequests: number;
  stats: FarmStats;
  items: FarmVerificationItem[];
}

// ---------- Actions ----------

export interface VerificationDecisionResponse {
  id: number;
  verificationStatus: string;
  verifiedByUserId: number | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  message: string;
}

export interface AgentOption {
  id: number;
  fullName: string;
  jobTitle: string | null;
}

export interface CreateFarmVisitPayload {
  agentId: number;
  visitBy: string; // yyyy-MM-dd
  note?: string | null;
}

export interface FarmVisitRequestResponse {
  id: number;
  farmerId: number;
  agentId: number;
  agentName: string;
  requestedByUserId: number;
  visitBy: string;
  note: string | null;
  status: string;
  createdAt: string;
}
