import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { Search, X } from 'lucide-react';

// Small shared UI helpers for the farmer workspace pages.

export const dateLabel = (value: string) => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric',
});

export function useFarmerQuery<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; data?: T; error?: unknown }>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      data => { if (!controller.signal.aborted) setResult({ load, attempt, data }); },
      error => { if (!controller.signal.aborted) setResult({ load, attempt, error }); },
    );
    return () => controller.abort();
  }, [load, attempt]);
  const current = result?.load === load && result.attempt === attempt ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    status: isAxiosError(current?.error) ? current.error.response?.status : undefined,
    retry: () => setAttempt(value => value + 1),
  };
}

export function Avatar({ name, tone = 'green' }: { name: string; tone?: string }) {
  return <span aria-hidden="true" className={'aw-avatar aw-' + tone}>{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}</span>;
}

export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: string }) {
  return <span className={'aw-badge aw-' + tone}>{children}</span>;
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="aw-search"><Search size={16} /><input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={label} aria-label={label} /></label>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="aw-modal" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2>{title}</h2><button type="button" aria-label="Close dialog" className="aw-icon-button" onClick={onClose}><X size={18} /></button></header>
    {children}
  </dialog>;
}
