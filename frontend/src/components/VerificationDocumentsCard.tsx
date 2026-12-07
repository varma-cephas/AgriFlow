import React, { useEffect, useRef, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { openVerificationDocument, verificationDocumentsApi } from '../api/verificationDocumentsApi';
import {
  DOCUMENT_TYPE_HINTS,
  DOCUMENT_TYPE_LABELS,
  type MyVerificationDocuments,
  type VerificationDocumentType,
} from '../types/verificationDocuments';

// Land title / ID photo (farmers) or RDB certificate (buyers), uploaded while waiting for verification

const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const VerificationDocumentsCard: React.FC = () => {
  const [data, setData] = useState<MyVerificationDocuments | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyType, setBusyType] = useState<VerificationDocumentType | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingType = useRef<VerificationDocumentType | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    verificationDocumentsApi
      .getMine(controller.signal)
      .then(setData)
      .catch((err: any) => {
        if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Unable to load your documents.');
      });
    return () => controller.abort();
  }, []);

  if (loadError) return <p className="mt-6 text-xs text-red-700">{loadError}</p>;
  if (!data) return null;

  const chooseFile = (type: VerificationDocumentType) => {
    pendingType.current = type;
    setMessage(null);
    inputRef.current?.click();
  };

  const onFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const type = pendingType.current;
    e.target.value = ''; // so choosing the same file again still fires
    if (!file || !type) return;

    if (file.size > data.maxSizeBytes) {
      setMessage({ tone: 'error', text: `The file must be ${formatSize(data.maxSizeBytes)} or smaller.` });
      return;
    }
    if (file.type && !ACCEPTED_TYPES.includes(file.type)) {
      setMessage({ tone: 'error', text: 'Upload a PDF, JPG or PNG file.' });
      return;
    }

    setBusyType(type);
    try {
      const doc = await verificationDocumentsApi.upload(type, file);
      setData((prev) =>
        prev ? { ...prev, documents: [...prev.documents.filter((d) => d.type !== type), doc] } : prev
      );
      setMessage({ tone: 'ok', text: `${DOCUMENT_TYPE_LABELS[type]} uploaded.` });
    } catch (err: any) {
      setMessage({ tone: 'error', text: err.response?.data?.message || 'Upload failed. Please try again.' });
    } finally {
      setBusyType(null);
    }
  };

  const remove = async (id: number, type: VerificationDocumentType) => {
    setBusyType(type);
    setMessage(null);
    try {
      await verificationDocumentsApi.remove(id);
      setData((prev) => (prev ? { ...prev, documents: prev.documents.filter((d) => d.id !== id) } : prev));
    } catch (err: any) {
      setMessage({ tone: 'error', text: err.response?.data?.message || 'Unable to remove the document.' });
    } finally {
      setBusyType(null);
    }
  };

  const view = async (id: number) => {
    setMessage(null);
    try {
      await openVerificationDocument(id);
    } catch {
      setMessage({ tone: 'error', text: 'Unable to open the document.' });
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold text-slate-900">Supporting documents</p>
      <p className="text-[11px] text-slate-500 mt-0.5">
        {data.canUpload
          ? `Upload them to speed up the check. PDF, JPG or PNG, up to ${formatSize(data.maxSizeBytes)} each. Only AgriFlow administrators can see them.`
          : 'Your details are verified. These documents can no longer be changed.'}
      </p>

      <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => void onFileChosen(e)} />

      <ul className="mt-3 divide-y divide-slate-100">
        {data.allowedTypes.map((type) => {
          const doc = data.documents.find((d) => d.type === type);
          const busy = busyType === type;
          return (
            <li key={type} className="py-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className={`w-4 h-4 mt-0.5 shrink-0 ${doc ? 'text-agri-700' : 'text-slate-300'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">{DOCUMENT_TYPE_LABELS[type]}</p>
                  {doc ? (
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {doc.fileName} · {formatSize(doc.sizeBytes)}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-0.5">{DOCUMENT_TYPE_HINTS[type]}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0 text-[11px] font-semibold">
                {busy && <span className="text-slate-500">Working…</span>}
                {!busy && doc && (
                  <button type="button" onClick={() => void view(doc.id)} className="text-agri-700 hover:underline cursor-pointer">
                    View
                  </button>
                )}
                {!busy && data.canUpload && doc && (
                  <button
                    type="button"
                    onClick={() => void remove(doc.id, type)}
                    className="text-red-700 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
                {!busy && data.canUpload && (
                  <button
                    type="button"
                    onClick={() => chooseFile(type)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> {doc ? 'Replace' : 'Upload'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-2 text-[11px] ${message.tone === 'error' ? 'text-red-700' : 'text-agri-700'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
};
