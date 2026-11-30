import axiosClient from './axiosClient';
import type { BuyerDashboardResponse } from '../types/buyer';

export const buyerApi = {
  getDashboard: async () => {
    const { data } = await axiosClient.get<BuyerDashboardResponse>('/buyer/dashboard');
    return data;
  },
};