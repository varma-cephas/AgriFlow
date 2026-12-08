import axiosClient from './axiosClient';
import type {
  MyVerificationDocuments,
  VerificationDocument,
  VerificationDocumentType,
} from '../types/verificationDocuments';

export const verificationDocumentsApi = {
  getMine: async (signal?: AbortSignal) => {
    const { data } = await axiosClient.get<MyVerificationDocuments>('/verification/documents', { signal });
    return data;
  },

  // Uploading the same type again replaces the earlier file
  upload: async (type: VerificationDocumentType, file: File) => {
    const form = new FormData();
    form.append('type', type);
    form.append('file', file);
    const { data } = await axiosClient.post<VerificationDocument>('/verification/documents', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  remove: async (id: number) => {
    await axiosClient.delete(`/verification/documents/${id}`);
  },
};

/**
 * Opens a document in a new tab. The file needs the sign-in token, so it is fetched here and shown
 * from a temporary blob address. The tab is opened first so pop-up blockers allow it.
 */
export async function openVerificationDocument(id: number): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const { data } = await axiosClient.get<Blob>(`/verification/documents/${id}/file`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    if (tab) {
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
    // Long enough for the tab to load it
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
