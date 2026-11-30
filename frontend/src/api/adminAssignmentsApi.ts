import axiosClient from './axiosClient';
import type {
  AssignFarmersPayload,
  AssignFarmersResponse,
  AssignmentsOverview,
  RemoveAssignmentResponse,
} from '../types/admin';

const BASE = '/admin/assignments';

export const adminAssignmentsApi = {
  // Every agent with their farmers, the farmers without an agent, and KPIs
  getOverview: async () => {
    const { data } = await axiosClient.get<AssignmentsOverview>(BASE);
    return data;
  },

  // Assigns (or moves) farmers to one agent in a single transaction
  assignFarmers: async (payload: AssignFarmersPayload) => {
    const { data } = await axiosClient.post<AssignFarmersResponse>(BASE, payload);
    return data;
  },

  removeAssignment: async (farmerId: number) => {
    const { data } = await axiosClient.delete<RemoveAssignmentResponse>(`${BASE}/${farmerId}`);
    return data;
  },
};
