// Admin dashboard – matches GET /api/admin/dashboard

export interface AdminWaitingVerification {
  businesses: number;
  farms: number;
}

export interface AdminUsersByRole {
  farmer: number;
  buyer: number;
  agent: number;
  admin: number;
  total: number;
}

export interface AdminDashboardKpis {
  usersByRole: AdminUsersByRole;
  verifiedBuyers: number;
  buyersWaiting: number;
  supplyListedQty: number; // mixed units
  supplyListedKg: number;
  liveListings: number; // Available
  upcomingListings: number; // Upcoming
  orderValueLast30Days: number; // RWF
}

export interface AdminOrdersWeek {
  week: number; // 1 = oldest, 8 = current
  from: string; // yyyy-MM-dd
  to: string; // yyyy-MM-dd
  delivered: number;
  inProgress: number;
}

export interface AdminDashboardAttention {
  businessesToVerify: number;
  farmsToVerify: number;
  openListingReports: number;
  farmersWithoutAgent: number;
  openDisputes: number;
}

export interface AdminRecentActivity {
  at: string;
  userName: string;
  role: string;
  action: string;
  summary: string | null;
  result: 'Success' | 'Blocked' | string;
}

export interface AdminDashboardResponse {
  waitingVerification: AdminWaitingVerification;
  kpis: AdminDashboardKpis;
  ordersPerWeek: AdminOrdersWeek[];
  attention: AdminDashboardAttention;
  recentActivity: AdminRecentActivity[];
}
