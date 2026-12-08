import type { VerificationDocument } from './verificationDocuments';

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
  /** Previous rejections; the maxRejections-th one deactivates the account. */
  rejectionCount: number;
  /** RDB certificate, if uploaded. */
  documents: VerificationDocument[];
}

export interface BusinessStats {
  verifiedThisMonth: number;
  rejectedLast90Days: number;
}

export interface BusinessVerificationListResponse {
  maxRejections: number;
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
  /** Previous rejections; the maxRejections-th one deactivates the account. */
  rejectionCount: number;
  /** Land title / ID photo, if uploaded. */
  documents: VerificationDocument[];
  /** Agent visits for this farm, newest first. */
  visits: FarmVisitHistoryItem[];
}

/**
 * note is the admin's note while Requested, the agent's findings once Done,
 * or the agent's reason once Cancelled (couldn't verify).
 */
export interface FarmVisitHistoryItem {
  id: number;
  agentName: string;
  visitBy: string; // yyyy-MM-dd
  status: 'Requested' | 'Done' | 'Cancelled';
  note: string | null;
  requestedAt: string;
  completedAt: string | null;
}

/** verifiedTotal / verifiedByAgents include agent-registered farms; counts only cover the self-registered queue. */
export interface FarmStats {
  verifiedTotal: number;
  verifiedByAgents: number;
  rejectedLast90Days: number;
  visitsDueThisWeek: number;
}

export interface FarmVerificationListResponse {
  maxRejections: number;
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
  /** True when this rejection reached the limit and deactivated the account. */
  accountBanned: boolean;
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

// ---------- Users & roles (D3) ----------

export type UserRoleFilter = 'All' | 'Farmer' | 'Buyer' | 'Agent' | 'Admin';
export type UserStatus = 'Active' | 'Pending' | 'Rejected' | 'Suspended';
export type UserStatusFilter = 'All' | UserStatus;
export type StaffRole = 'Agent' | 'Admin';

export interface AdminUserItem {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: 'Farmer' | 'Buyer' | 'Agent' | 'Admin';
  organisation: string | null;
  district: string | null;
  assignedFarmers: number | null;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  /** Only set while the account is deactivated. */
  suspendedReason: string | null;
  mfaEnabled: boolean;
  /** Only set while sign-in is locked after too many failed attempts. */
  lockedUntil: string | null;
}

export interface UserRoleCounts {
  all: number;
  farmer: number;
  buyer: number;
  agent: number;
  admin: number;
}

export interface UserKpis {
  totalAccounts: number;
  agents: number;
  newThisMonth: number;
  admins: number;
  agentDistricts: number;
  newFarmersThisMonth: number;
  newBuyersThisMonth: number;
}

export interface AdminUserListResponse {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  counts: UserRoleCounts;
  kpis: UserKpis;
  items: AdminUserItem[];
}

export interface AdminUserFilters {
  role: UserRoleFilter;
  search: string;
  district: string;
  status: UserStatusFilter;
}

export interface CreateAdminUserPayload {
  fullName: string;
  role: StaffRole;
  email: string;
  phone?: string | null;
  district?: string | null;
}

export interface CreatedAdminUserResponse {
  user: AdminUserItem;
  temporaryPassword: string;
  message: string;
}

export interface ChangeUserRolePayload {
  role: StaffRole;
  district?: string | null;
}

export interface ChangeUserRoleResponse {
  user: AdminUserItem;
  previousRole: string;
  message: string;
}

// ---------- Edit user (email, National ID and land UPI are read-only) ----------

export interface FarmDetails {
  farmName: string;
  nationalIdMasked: string; // read-only
  landUpi: string; // read-only
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  mainCrops: string;
  farmSizeHa: number | null;
  cooperativeName: string | null;
  cooperativeMemberNo: string | null;
}

export interface BusinessDetails {
  name: string;
  businessType: string;
  rdbCompanyCode: string;
  address: string;
  city: string;
  phone: string | null;
}

export interface AdminUserDetail {
  id: number;
  fullName: string;
  email: string | null; // read-only
  phone: string | null;
  role: AdminUserItem['role'];
  district: string | null; // agents only
  farm: FarmDetails | null;
  business: BusinessDetails | null;
}

export interface UpdateAdminUserPayload {
  fullName: string;
  phone: string | null;
  district?: string | null;
  farm?: Omit<FarmDetails, 'nationalIdMasked' | 'landUpi'> | null;
  business?: BusinessDetails | null;
}

export interface UserAccountActionResponse {
  user: AdminUserItem;
  message: string;
}

// ---------- Sign-in help and security panel ----------

export interface AdminPasswordResetResponse {
  user: AdminUserItem;
  temporaryPassword: string;
  message: string;
}

export type SignInOutcome = 'Success' | 'WrongPassword' | 'UnknownAccount' | 'Locked' | 'Suspended' | 'WrongCode';

export interface SignInAttempt {
  id: number;
  at: string;
  email: string;
  ipAddress: string | null;
  outcome: SignInOutcome;
}

export type AuditSeverity = 'Info' | 'Warning' | 'Critical';

export interface UserActivity {
  id: number;
  at: string;
  actorName: string;
  action: string;
  summary: string | null;
  result: string;
  severity: AuditSeverity;
  ipAddress: string | null;
}

export interface AdminUserSecurity {
  userId: number;
  canSignIn: boolean;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  failedLoginCount: number;
  lastLoginAt: string | null;
  failedLast30Days: number;
  recentSignIns: SignInAttempt[];
  recentActivity: UserActivity[];
}

// ---------- Security alerts (audit log page) ----------

export type SecurityAlertType =
  | 'PasswordGuessing'
  | 'ManyAccountsOneAddress'
  | 'AdminPower'
  | 'AccessViolations'
  | 'DataAccess';

export interface SecurityAlert {
  key: string;
  type: SecurityAlertType;
  severity: 'Warning' | 'Critical';
  title: string;
  detail: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  userId: number | null;
  email: string | null;
  ipAddress: string | null;
}

export interface SecurityOverview {
  hours: number;
  since: string;
  failedSignIns: number;
  lockedAccounts: number;
  criticalEvents: number;
  warningEvents: number;
  alerts: SecurityAlert[];
}

export interface SignInAttemptItem extends SignInAttempt {
  userId: number | null;
  userName: string | null;
  userRole: string | null;
}

export interface SignInAttemptPage {
  items: SignInAttemptItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}


// ---------- Agent assignments (D4) ----------

export interface AssignmentKpis {
  assignedFarmers: number;
  farmersWithoutAgent: number;
  activeAgents: number;
  avgFarmersPerAgent: number;
}

export interface AssignedFarmer {
  farmerId: number;
  fullName: string;
  farmName: string;
  district: string;
  sector: string;
  verificationStatus: string;
  assignedAt: string;
}

export interface AgentAssignments {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  district: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  farmerCount: number;
  farmers: AssignedFarmer[];
}

export interface UnassignedFarmer {
  farmerId: number;
  fullName: string;
  farmName: string;
  district: string;
  sector: string;
  verificationStatus: string;
}

export interface AssignmentsOverview {
  kpis: AssignmentKpis;
  agents: AgentAssignments[];
  unassignedFarmers: UnassignedFarmer[];
}

export interface AssignFarmersPayload {
  agentId: number;
  farmerIds: number[];
}

export type FarmerAssignmentStatus = 'New' | 'Moved' | 'Unchanged';

export interface FarmerAssignmentResult {
  farmerId: number;
  farmerName: string;
  status: FarmerAssignmentStatus;
  previousAgentId: number | null;
  previousAgentName: string | null;
}

export interface AssignFarmersResponse {
  agentId: number;
  agentName: string;
  results: FarmerAssignmentResult[];
}

export interface RemoveAssignmentResponse {
  message: string;
  farmerId: number;
  previousAgentId: number;
}
