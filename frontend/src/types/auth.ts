export type UserRole = 'Farmer' | 'Buyer' | 'Agent' | 'Admin';

export type VerificationStatus = 'Unverified' | 'Pending' | 'Verified' | 'Rejected';

export type BusinessType =
  | 'Supermarket'
  | 'Hotel'
  | 'Restaurant'
  | 'School'
  | 'Hospital'
  | 'Processor'
  | 'Exporter'
  | 'Other';

export interface RegisterFarmerRequest {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  acceptPrivacyPolicy: boolean;
  farmName: string;
  nationalId: string;
  landUpi: string;
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  mainCrops: string;
  farmSizeHa?: number | null;
  cooperativeName?: string | null;
  cooperativeMemberNo?: string | null;
  preferredLanguage?: string;
}

export interface RegisterBuyerRequest {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  acceptPrivacyPolicy: boolean;
  jobTitle?: string | null;
  businessName: string;
  businessType: BusinessType;
  rdbCompanyCode: string;
  address: string;
  city: string;
}

// Corrected details sent after a rejection
export interface ResubmitFarmRequest {
  farmName: string;
  /** Leave empty to keep the National ID already on file. */
  nationalId?: string | null;
  landUpi: string;
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  mainCrops: string;
  farmSizeHa?: number | null;
}

export interface ResubmitBusinessRequest {
  businessName: string;
  businessType: BusinessType;
  rdbCompanyCode: string;
  address: string;
  city: string;
}

export interface ResubmitVerificationResponse {
  verificationStatus: VerificationStatus;
  rejectionCount: number;
  maxRejections: number;
  message: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginChallengeResponse {
  requiresMfa: boolean;
  requiresMfaSetup: boolean;
  requiresPasswordChange: boolean;
  mfaToken: string;
  email: string;
  role: UserRole;
  message: string;
}

export interface MfaSetupResponse {
  secret: string;
  otpAuthUri: string;
  issuer: string;
  accountName: string;
}

export interface AuthResponse {
  token: string;
  userId: number;
  fullName: string;
  email: string;
  role: UserRole;
  verificationStatus: VerificationStatus;
  buyerBusinessId?: number | null;
}

export interface MfaConfirmSuccessResponse {
  auth: AuthResponse;
  recoveryCodes: string[];
}

export interface ResetPasswordWithMfaRequest {
  email: string;
  code: string;
  newPassword: string;
}

export interface UserProfileResponse {
  id: number;
  fullName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  isActive: boolean;
  isMfaEnabled: boolean;
  jobTitle?: string | null;
  verificationStatus: VerificationStatus;
  // True until the user accepts the current privacy notice (asked once after sign-in)
  privacyAcceptanceNeeded?: boolean;
  farmerProfile?: {
    farmName: string;
    landUpi: string;
    province: string;
    district: string;
    sector: string;
    cell: string;
    village: string;
    mainCrops: string;
    farmSizeHa?: number | null;
    verificationStatus: VerificationStatus;
    rejectionReason?: string | null;
    rejectionCount: number;
    maxRejections: number;
    preferredLanguage?: string | null;
  } | null;
  buyerBusiness?: {
    id: number;
    name: string;
    businessType: BusinessType;
    rdbCompanyCode: string;
    city: string;
    address: string;
    verificationStatus: VerificationStatus;
    rejectionReason?: string | null;
    rejectionCount: number;
    maxRejections: number;
  } | null;
}