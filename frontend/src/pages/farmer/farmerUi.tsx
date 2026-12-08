import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { X } from 'lucide-react';
import { useT } from '../../i18n/LanguageContext';

// Small shared UI helpers for the farmer workspace pages.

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

export function Modal({ title, subtitle, icon, tone = 'green', children, onClose, wide = false, className = '' }: {
  title: string; subtitle?: ReactNode; icon?: ReactNode; tone?: string; children: ReactNode; onClose: () => void; wide?: boolean; className?: string;
}) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    const firstFocusable = dialog?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]');
    const firstField = dialog?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    (firstField ?? firstFocusable ?? dialog)?.focus();
    return () => {
      dialog?.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  return <dialog ref={ref} role="dialog" tabIndex={-1} className={`aw-modal ${wide ? 'aw-modal-wide' : ''} ${className}`.trim()}
    aria-labelledby={titleId} aria-describedby={subtitle ? subtitleId : undefined} aria-modal="true"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const dialog = ref.current;
      const items = dialog?.querySelectorAll<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
      if (!items?.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
    <header>
      {icon && <span aria-hidden="true" className={'aw-modal-icon aw-' + tone}>{icon}</span>}
      <div className="aw-modal-title"><h2 id={titleId}>{title}</h2>{subtitle && <p id={subtitleId} className="aw-muted">{subtitle}</p>}</div>
      <button type="button" aria-label={t('common.closeModal')} className="aw-icon-button" onClick={onClose}><X size={18} /></button>
    </header>
    {children}
  </dialog>;
}
