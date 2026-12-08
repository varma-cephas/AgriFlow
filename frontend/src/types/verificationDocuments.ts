export type VerificationDocumentType = 'LandTitle' | 'NationalId' | 'RdbCertificate';

export const DOCUMENT_TYPE_LABELS: Record<VerificationDocumentType, string> = {
  LandTitle: 'Land title',
  NationalId: 'National ID photo',
  RdbCertificate: 'RDB certificate',
};

export const DOCUMENT_TYPE_HINTS: Record<VerificationDocumentType, string> = {
  LandTitle: 'Photo or scan of the land title (or lease) showing the UPI',
  NationalId: 'Photo of the front of your National ID card',
  RdbCertificate: 'Certificate of domestic company registration from RDB',
};

export interface VerificationDocument {
  id: number;
  type: VerificationDocumentType;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface MyVerificationDocuments {
  allowedTypes: VerificationDocumentType[];
  canUpload: boolean;
  maxSizeBytes: number;
  documents: VerificationDocument[];
}
