import axiosClient from './axiosClient';
import type { Account, SessionRenewedResponse, UpdateMyProfileRequest } from '../types/account';

export const accountApi = {
  get: async (signal?: AbortSignal) => {
    const { data } = await axiosClient.get<Account>('/account', { signal });
    return data;
  },

  updateProfile: async (request: UpdateMyProfileRequest) => {
    const { data } = await axiosClient.put<Account>('/account/profile', request);
    return data;
  },

  // Farmers only: saves the language their screens open in
  setLanguage: async (language: string) => {
    const { data } = await axiosClient.put<Account>('/account/language', { language });
    return data;
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const { data } = await axiosClient.post<SessionRenewedResponse>('/account/change-password', {
      currentPassword,
      newPassword,
    });
    return data;
  },

  signOutOtherDevices: async () => {
    const { data } = await axiosClient.post<SessionRenewedResponse>('/account/sign-out-other-devices');
    return data;
  },

  close: async (password: string, reason: string | null) => {
    await axiosClient.post('/account/close', { password, reason });
  },
};
