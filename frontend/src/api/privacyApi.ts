import axiosClient from './axiosClient';
import type { AdminPrivacyRequest, AdminPrivacyRequestList, PrivacyRequestStatus, PrivacyStatus } from '../types/privacy';

export const privacyApi = {
  getStatus: async (signal?: AbortSignal) => {
    const { data } = await axiosClient.get<PrivacyStatus>('/privacy', { signal });
    return data;
  },

  // Accepts the current privacy notice
  accept: async () => {
    const { data } = await axiosClient.post<PrivacyStatus>('/privacy/accept');
    return data;
  },

  // Saves everything AgriFlow holds about the user as a JSON file
  downloadMyData: async () => {
    const { data } = await axiosClient.get<Blob>('/privacy/export', { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agriflow-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  requestErasure: async (password: string, reason: string | null) => {
    const { data } = await axiosClient.post<PrivacyStatus>('/privacy/erasure', { password, reason });
    return data;
  },

  cancelErasure: async () => {
    const { data } = await axiosClient.delete<PrivacyStatus>('/privacy/erasure');
    return data;
  },
};

export const adminPrivacyApi = {
  getRequests: async (status: PrivacyRequestStatus | 'All', signal?: AbortSignal) => {
    const { data } = await axiosClient.get<AdminPrivacyRequestList>('/admin/privacy-requests', { params: { status }, signal });
    return data;
  },

  // Erases the user's personal data
  complete: async (id: number, note: string | null) => {
    const { data } = await axiosClient.post<AdminPrivacyRequest>(`/admin/privacy-requests/${id}/complete`, { note });
    return data;
  },

  reject: async (id: number, note: string) => {
    const { data } = await axiosClient.post<AdminPrivacyRequest>(`/admin/privacy-requests/${id}/reject`, { note });
    return data;
  },
};
