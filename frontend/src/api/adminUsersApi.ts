import axiosClient from './axiosClient';
import type {
  AdminPasswordResetResponse,
  AdminUserDetail,
  AdminUserSecurity,
  AdminUserFilters,
  AdminUserListResponse,
  ChangeUserRolePayload,
  ChangeUserRoleResponse,
  CreateAdminUserPayload,
  CreatedAdminUserResponse,
  UpdateAdminUserPayload,
  UserAccountActionResponse,
} from '../types/admin';

const BASE = '/admin/users';

// Empty values are left out so the API applies its defaults.
function filterParams(filters: AdminUserFilters) {
  return {
    role: filters.role === 'All' ? undefined : filters.role,
    status: filters.status === 'All' ? undefined : filters.status,
    search: filters.search.trim() || undefined,
    district: filters.district || undefined,
  };
}

export const adminUsersApi = {
  getUsers: async (filters: AdminUserFilters, page: number, pageSize = 20) => {
    const { data } = await axiosClient.get<AdminUserListResponse>(BASE, {
      params: { ...filterParams(filters), page, pageSize },
    });
    return data;
  },

  createUser: async (payload: CreateAdminUserPayload) => {
    const { data } = await axiosClient.post<CreatedAdminUserResponse>(BASE, payload);
    return data;
  },

  changeRole: async (userId: number, payload: ChangeUserRolePayload) => {
    const { data } = await axiosClient.put<ChangeUserRoleResponse>(`${BASE}/${userId}/role`, payload);
    return data;
  },

  getUser: async (userId: number) => {
    const { data } = await axiosClient.get<AdminUserDetail>(`${BASE}/${userId}`);
    return data;
  },

  updateUser: async (userId: number, payload: UpdateAdminUserPayload) => {
    const { data } = await axiosClient.put<UserAccountActionResponse>(`${BASE}/${userId}`, payload);
    return data;
  },

  deactivate: async (userId: number, reason: string) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/deactivate`, { reason });
    return data;
  },

  reactivate: async (userId: number) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/reactivate`);
    return data;
  },

  // One-time temporary password; the user picks a new one at sign-in
  resetPassword: async (userId: number) => {
    const { data } = await axiosClient.post<AdminPasswordResetResponse>(`${BASE}/${userId}/reset-password`);
    return data;
  },

  // Lost phone: the user links a new authenticator app at sign-in
  resetAuthenticator: async (userId: number) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/reset-authenticator`);
    return data;
  },

  unlock: async (userId: number) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/unlock`);
    return data;
  },

  getSecurity: async (userId: number) => {
    const { data } = await axiosClient.get<AdminUserSecurity>(`${BASE}/${userId}/security`);
    return data;
  },

  // CSV of every user matching the filters (not just the current page)
  exportCsv: async (filters: AdminUserFilters) => {
    const { data } = await axiosClient.get<Blob>(`${BASE}/export`, {
      params: filterParams(filters),
      responseType: 'blob',
    });
    return data;
  },
};
