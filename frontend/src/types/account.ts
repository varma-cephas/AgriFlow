import type { AuthResponse } from './auth';

export interface Account {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  preferredLanguage: string | null; // farmers only
  createdAt: string;
  lastLoginAt: string | null;
  canClose: boolean;
  closeBlockedReason: string | null;
}

export interface UpdateMyProfileRequest {
  fullName: string;
  phone: string | null;
  preferredLanguage?: string | null;
}

// A new sign-in token for this device after the other sessions were signed out
export interface SessionRenewedResponse {
  message: string;
  auth: AuthResponse;
}
