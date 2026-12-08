import axiosClient from './axiosClient';
import type {
  AuthResponse,
  LoginChallengeResponse,
  LoginRequest,
  MfaConfirmSuccessResponse,
  MfaSetupResponse,
  RegisterBuyerRequest,
  RegisterFarmerRequest,
  ResetPasswordWithMfaRequest,
  ResubmitBusinessRequest,
  ResubmitFarmRequest,
  ResubmitVerificationResponse,
  UserProfileResponse,
} from '../types/auth';

export const authApi = {
  registerFarmer: async (payload: RegisterFarmerRequest) => {
    const { data } = await axiosClient.post<LoginChallengeResponse>(
      '/auth/register/farmer',
      payload
    );
    return data;
  },

  registerBuyer: async (payload: RegisterBuyerRequest) => {
    const { data } = await axiosClient.post<LoginChallengeResponse>(
      '/auth/register/buyer',
      payload
    );
    return data;
  },

  // After a rejection: send corrected details back for review
  resubmitFarm: async (payload: ResubmitFarmRequest) => {
    const { data } = await axiosClient.post<ResubmitVerificationResponse>('/verification/farm/resubmit', payload);
    return data;
  },

  resubmitBusiness: async (payload: ResubmitBusinessRequest) => {
    const { data } = await axiosClient.post<ResubmitVerificationResponse>('/verification/business/resubmit', payload);
    return data;
  },

  login: async (payload: LoginRequest) => {
    const { data } = await axiosClient.post<LoginChallengeResponse>('/auth/login', payload);
    return data;
  },

  setupMfa: async (setupToken: string) => {
    const { data } = await axiosClient.post<MfaSetupResponse>(
      '/auth/mfa/setup',
      {},
      { headers: { Authorization: `Bearer ${setupToken}` } }
    );
    return data;
  },

  confirmMfa: async (setupToken: string, code: string) => {
    const { data } = await axiosClient.post<MfaConfirmSuccessResponse>(
      '/auth/mfa/confirm',
      { code },
      { headers: { Authorization: `Bearer ${setupToken}` } }
    );
    return data;
  },

  verifyMfa: async (mfaToken: string, code: string) => {
    const { data } = await axiosClient.post<AuthResponse>('/auth/mfa/verify', {
      mfaToken,
      code,
    });
    return data;
  },

  resetPasswordWithMfa: async (payload: ResetPasswordWithMfaRequest) => {
    const { data } = await axiosClient.post<{ message: string }>('/auth/reset-password', payload);
    return data;
  },

  changeInitialPassword: async (setupToken: string, newPassword: string) => {
  const { data } = await axiosClient.post<{ message: string }>(
    '/auth/mfa/change-initial-password',
    { newPassword },
    { headers: { Authorization: `Bearer ${setupToken}` } }
  );
  return data;
},

  getMe: async () => {
    const { data } = await axiosClient.get<UserProfileResponse>('/auth/me');
    return data;
  },
};