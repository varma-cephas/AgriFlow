import axiosClient from './axiosClient';
import type {
  AdminUserFilters,
  AdminUserListResponse,
  ChangeUserRolePayload,
  ChangeUserRoleResponse,
  CreateAdminUserPayload,
  CreatedAdminUserResponse,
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

  deactivate: async (userId: number, reason: string) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/deactivate`, { reason });
    return data;
  },

  reactivate: async (userId: number) => {
    const { data } = await axiosClient.post<UserAccountActionResponse>(`${BASE}/${userId}/reactivate`);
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
