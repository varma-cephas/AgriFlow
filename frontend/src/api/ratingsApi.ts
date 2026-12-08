import axiosClient from './axiosClient';
import type { AdminRatingReport, AdminRatingReportList, FarmRatingItem, FarmRatings, RateableFarm, RatingReportStatus } from '../types/rating';

export const ratingsApi = {
  // Buyer: the farms in an order and whether each can be rated
  getForOrder: async (orderId: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<RateableFarm[]>(`/ratings/orders/${orderId}`, { signal });
    return data;
  },

  rate: async (orderId: number, farmerId: number, stars: number, comment: string | null) => {
    const { data } = await axiosClient.put<RateableFarm>(`/ratings/orders/${orderId}/farms/${farmerId}`, { stars, comment });
    return data;
  },

  // Farm (agents pass farmerId)
  getForFarm: async (farmerId?: number, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<FarmRatings>('/ratings/farm', { params: { farmerId }, signal });
    return data;
  },

  report: async (ratingId: number, reason: string, farmerId?: number) => {
    const { data } = await axiosClient.post<FarmRatingItem>(`/ratings/${ratingId}/report`, { reason }, { params: { farmerId } });
    return data;
  },
};

export const adminRatingReportsApi = {
  getReports: async (status: RatingReportStatus | 'All', signal?: AbortSignal) => {
    const { data } = await axiosClient.get<AdminRatingReportList>('/admin/rating-reports', { params: { status }, signal });
    return data;
  },

  // Hides the comment; the stars still count
  hide: async (id: number, note: string | null) => {
    const { data } = await axiosClient.post<AdminRatingReport>(`/admin/rating-reports/${id}/hide`, { note });
    return data;
  },

  keep: async (id: number, note: string) => {
    const { data } = await axiosClient.post<AdminRatingReport>(`/admin/rating-reports/${id}/keep`, { note });
    return data;
  },
};
