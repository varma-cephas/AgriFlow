import React from 'react';
import type { AuditSeverity, SignInOutcome } from '../../types/admin';

// Shared by the user Security panel and the audit log page

export const OUTCOME_LABELS: Record<SignInOutcome, string> = {
  Success: 'Signed in',
  WrongPassword: 'Wrong password',
  UnknownAccount: 'No such account',
  Locked: 'Tried while locked',
  Suspended: 'Account deactivated',
  WrongCode: 'Wrong authenticator code',
};

export const OUTCOME_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'Failed', label: 'Failed only' },
  { value: 'Success', label: OUTCOME_LABELS.Success },
  { value: 'WrongPassword', label: OUTCOME_LABELS.WrongPassword },
  { value: 'WrongCode', label: OUTCOME_LABELS.WrongCode },
  { value: 'UnknownAccount', label: OUTCOME_LABELS.UnknownAccount },
  { value: 'Locked', label: OUTCOME_LABELS.Locked },
  { value: 'Suspended', label: OUTCOME_LABELS.Suspended },
];

export const OutcomeBadge: React.FC<{ outcome: SignInOutcome }> = ({ outcome }) => {
  const tone =
    outcome === 'Success'
      ? 'bg-[#E3F1E7] text-[#1E6B45]'
      : outcome === 'Suspended'
        ? 'bg-[#F5F8F5] text-[#637169]'
        : 'bg-[#FBE6E3] text-[#B3392F]';
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${tone}`}>
      {OUTCOME_LABELS[outcome] ?? outcome}
    </span>
  );
};

const SEVERITY_TONES: Record<AuditSeverity, { pill: string; dot: string }> = {
  Info: { pill: 'bg-[#F5F8F5] text-[#637169]', dot: 'bg-[#9AA79F]' },
  Warning: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#D99A1E]' },
  Critical: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
};

export const SeverityBadge: React.FC<{ severity: AuditSeverity }> = ({ severity }) => {
  const tone = SEVERITY_TONES[severity] ?? SEVERITY_TONES.Info;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {severity}
    </span>
  );
};

// The API sends UTC without a zone marker
export function toLocalDate(iso: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
}

export function formatWhen(iso: string): string {
  return toLocalDate(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
