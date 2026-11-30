import axiosClient from './axiosClient';
import type { MarketplaceParams, MarketplaceResponse } from '../types/marketplace';

export const getMarketplace = async (params: MarketplaceParams) => {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
  );
  const res = await axiosClient.get<MarketplaceResponse>('/marketplace', { params: clean });
  return res.data;
};

export const reserveSupply = async (listingId: number, quantity: number) => {
  const res = await axiosClient.post('/reservations', { listingId, quantity });
  return res.data;
};
