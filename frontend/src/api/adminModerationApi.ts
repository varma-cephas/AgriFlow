import { isAxiosError } from 'axios';
import axiosClient from './axiosClient';
import type {
  HideListingResponse,
  KeepReportResponse,
  ModerationResponse,
  ModerationTab,
} from '../types/moderation';

export const adminModerationApi = {
  // Listings per tab with KPIs and tab counts (Admin)
  getModeration: async (tab: ModerationTab, page: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ModerationResponse>('/admin/moderation', {
      params: { tab, page },
      signal,
    });
    return data;
  },

  // Hide a listing and close its open reports
  hideListing: async (listingId: number, reason: string) => {
    const { data } = await axiosClient.post<HideListingResponse>(`/admin/listings/${listingId}/hide`, { reason });
    return data;
  },

  // Review a report and keep the listing live
  keepReport: async (reportId: number, note?: string) => {
    const { data } = await axiosClient.post<KeepReportResponse>(`/admin/reports/${reportId}/keep`, {
      note: note || null,
    });
    return data;
  },
};

export function moderationError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return 'Your session has expired. Sign in again to continue.';
    if (error.response?.status === 403) return 'You do not have permission to do this.';
    const message = error.response?.data?.message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}
