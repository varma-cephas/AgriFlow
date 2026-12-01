import axiosClient from './axiosClient';
import type { ListingDetail, PlaceOrderPayload, PlaceOrderResponse, ReportListingResponse } from '../types/listing';

export const listingApi = {
  // Verified farms only; hidden listings come back as 404
  getListing: async (listingId: number) => {
    const { data } = await axiosClient.get<ListingDetail>(`/marketplace/${listingId}`);
    return data;
  },

  // Takes the units straight away; the price always comes from the listing
  placeOrder: async (payload: PlaceOrderPayload) => {
    const { data } = await axiosClient.post<PlaceOrderResponse>('/orders', payload);
    return data;
  },

  // 409 when this buyer already has an open report on the listing
  reportListing: async (listingId: number, reason: string) => {
    const { data } = await axiosClient.post<ReportListingResponse>('/listing-reports', { listingId, reason });
    return data;
  },
};
