import axiosClient from './axiosClient';
import type {
  AgentOption,
  BusinessVerificationListResponse,
  BusinessVerificationStatus,
  CreateFarmVisitPayload,
  FarmVerificationListResponse,
  FarmVerificationStatus,
  FarmVisitRequestResponse,
  VerificationDecisionResponse,
} from '../types/admin';

const BASE = '/admin/verification';

export const adminVerificationApi = {
  // ---------- Businesses ----------
  getBusinesses: async (status: BusinessVerificationStatus) => {
    const { data } = await axiosClient.get<BusinessVerificationListResponse>(`${BASE}/businesses`, {
      params: { status },
    });
    return data;
  },

  approveBusiness: async (id: number) => {
    const { data } = await axiosClient.post<VerificationDecisionResponse>(
      `${BASE}/businesses/${id}/approve`
    );
    return data;
  },

  rejectBusiness: async (id: number, reason: string) => {
    const { data } = await axiosClient.post<VerificationDecisionResponse>(
      `${BASE}/businesses/${id}/reject`,
      { reason }
    );
    return data;
  },

  // ---------- Farms ----------
  getFarms: async (status: FarmVerificationStatus) => {
    const { data } = await axiosClient.get<FarmVerificationListResponse>(`${BASE}/farms`, {
      params: { status },
    });
    return data;
  },

  approveFarm: async (farmerId: number) => {
    const { data } = await axiosClient.post<VerificationDecisionResponse>(
      `${BASE}/farms/${farmerId}/approve`
    );
    return data;
  },

  rejectFarm: async (farmerId: number, reason: string) => {
    const { data } = await axiosClient.post<VerificationDecisionResponse>(
      `${BASE}/farms/${farmerId}/reject`,
      { reason }
    );
    return data;
  },

  requestFarmVisit: async (farmerId: number, payload: CreateFarmVisitPayload) => {
    const { data } = await axiosClient.post<FarmVisitRequestResponse>(
      `${BASE}/farms/${farmerId}/visit-request`,
      payload
    );
    return data;
  },

  getAgents: async () => {
    const { data } = await axiosClient.get<AgentOption[]>(`${BASE}/agents`);
    return data;
  },
};
