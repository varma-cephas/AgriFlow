import axiosClient from './axiosClient';
import type { AuditSeverity, SecurityOverview, SignInAttemptPage } from '../types/admin';

export interface AdminAuditLogItem {
  id: number;
  at: string;
  actorUserId: number;
  actorName: string;
  actorRole: 'Farmer' | 'Buyer' | 'Agent' | 'Admin' | string;
  onBehalfOfFarmerId: number | null;
  onBehalfOfFarmName: string | null;
  entity: string;
  entityId: string | null;
  action: string;
  summary: string | null;
  result: 'Success' | 'Blocked' | string;
  severity: AuditSeverity;
  ipAddress: string | null;
}

export interface AdminAuditLogPagedResponse {
  items: AdminAuditLogItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface AdminAuditLogParams {
  search?: string;
  entity?: string;
  role?: string;
  result?: string;
  /** Info | Warning | Critical, or Alerts for Warning and Critical */
  severity?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export const adminAuditLogApi = {
  async getAuditLogs(params: AdminAuditLogParams): Promise<AdminAuditLogPagedResponse> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    );
    const { data } = await axiosClient.get<AdminAuditLogPagedResponse>('/admin/audit-logs', {
      params: cleanParams,
    });
    return data;
  },

  async getSecurityOverview(hours = 24): Promise<SecurityOverview> {
    const { data } = await axiosClient.get<SecurityOverview>('/admin/security/overview', { params: { hours } });
    return data;
  },

  async getSignIns(params: { outcome?: string; search?: string; page?: number; pageSize?: number }): Promise<SignInAttemptPage> {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    );
    const { data } = await axiosClient.get<SignInAttemptPage>('/admin/security/sign-ins', { params: cleanParams });
    return data;
  },

  async getRecentActivity(take = 8): Promise<AdminAuditLogItem[]> {
    const { data } = await axiosClient.get<AdminAuditLogItem[]>('/admin/audit-logs/recent', {
      params: { take },
    });
    return data;
  },
};