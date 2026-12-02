import { isAxiosError } from 'axios';
import axiosClient from './axiosClient';
import type { AdminDashboardResponse } from '../types/adminDashboard';

export const adminDashboardApi = {
  // KPIs, weekly orders, attention counts and recent activity (Admin)
  getDashboard: async (signal?: AbortSignal) => {
    const { data } = await axiosClient.get<AdminDashboardResponse>('/admin/dashboard', { signal });
    return data;
  },
};

export function dashboardError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return 'Your session has expired. Sign in again to continue.';
    if (error.response?.status === 403) return 'You do not have permission to view this page.';
    const message = error.response?.data?.message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}
