import React, { useEffect, useRef, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { openVerificationDocument, verificationDocumentsApi } from '../api/verificationDocumentsApi';
import type { MyVerificationDocuments, VerificationDocumentType } from '../types/verificationDocuments';
import { useT } from '../i18n/LanguageContext';

// Land title / ID photo (farmers) or RDB certificate (buyers), uploaded while waiting for verification

const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const VerificationDocumentsCard: React.FC = () => {
  const { t } = useT();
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
        if (!controller.signal.aborted) setLoadError(err.response?.data?.message || t('docs.loadFailed'));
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
      setMessage({ tone: 'error', text: t('docs.tooBig', { size: formatSize(data.maxSizeBytes) }) });
      return;
    }
    if (file.type && !ACCEPTED_TYPES.includes(file.type)) {
      setMessage({ tone: 'error', text: t('docs.wrongType') });
      return;
    }

    setBusyType(type);
    try {
      const doc = await verificationDocumentsApi.upload(type, file);
      setData((prev) =>
        prev ? { ...prev, documents: [...prev.documents.filter((d) => d.type !== type), doc] } : prev
      );
      setMessage({ tone: 'ok', text: t('docs.uploaded', { type: t(`docs.type.${type}`) }) });
    } catch (err: any) {
      setMessage({ tone: 'error', text: err.response?.data?.message || t('docs.uploadFailed') });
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
      setMessage({ tone: 'error', text: err.response?.data?.message || t('docs.removeFailed') });
    } finally {
      setBusyType(null);
    }
  };

  const view = async (id: number) => {
    setMessage(null);
    try {
      await openVerificationDocument(id);
    } catch {
      setMessage({ tone: 'error', text: t('docs.openFailed') });
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold text-slate-900">{t('docs.title')}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">
        {data.canUpload
          ? t('docs.canUpload', { size: formatSize(data.maxSizeBytes) })
          : t('docs.locked')}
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
                  <p className="text-xs font-semibold text-slate-900">{t(`docs.type.${type}`)}</p>
                  {doc ? (
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {doc.fileName} · {formatSize(doc.sizeBytes)}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400 mt-0.5">{t(`docs.hint.${type}`)}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0 text-[11px] font-semibold">
                {busy && <span className="text-slate-500">{t('docs.working')}</span>}
                {!busy && doc && (
                  <button type="button" onClick={() => void view(doc.id)} className="text-agri-700 hover:underline cursor-pointer">
                    {t('docs.view')}
                  </button>
                )}
                {!busy && data.canUpload && doc && (
                  <button
                    type="button"
                    onClick={() => void remove(doc.id, type)}
                    className="text-red-700 hover:underline cursor-pointer"
                  >
                    {t('docs.remove')}
                  </button>
                )}
                {!busy && data.canUpload && (
                  <button
                    type="button"
                    onClick={() => chooseFile(type)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> {doc ? t('docs.replace') : t('docs.upload')}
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
