// Helpers shared by the buyer and farmer invoice pages and the printable invoice/receipt.
import type { InvoiceStatus } from '../types/invoice';

export const INVOICE_STATUS_TONES: Record<InvoiceStatus, { pill: string; dot: string; badge: string }> = {
  Unpaid: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]', badge: 'amber' },
  Overdue: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]', badge: 'red' },
  Paid: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]', badge: 'green' },
};

// The API sends UTC timestamps without a zone; treat them as UTC.
function parseTimestamp(value: string): Date {
  return new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
}

// yyyy-MM-dd (DateOnly) parsed at midday so the day never shifts with the time zone.
function parseDay(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00`);
}

const sameYear = (d: Date) => d.getFullYear() === new Date().getFullYear();

// "09 Nov" (adds the year when it isn't this year)
export function shortDay(value: string, isTimestamp = false): string {
  const d = isTimestamp ? parseTimestamp(value) : parseDay(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', ...(sameYear(d) ? {} : { year: 'numeric' }) });
}

// "23 Nov 2026"
export function longDay(value: string, isTimestamp = false): string {
  const d = isTimestamp ? parseTimestamp(value) : parseDay(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// "23 Nov 2026, 14:05"
export function dateTime(value: string): string {
  return parseTimestamp(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// "RWF 3.7M"
export function compactRwf(amount: number): string {
  return `RWF ${new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(amount)}`;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Downloads rows as a UTF-8 CSV (BOM so Excel shows accented names correctly).
export function downloadCsv(fileBase: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value ?? '');
          // Stop spreadsheet formula injection from text cells
          const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? `'${text}` : text;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(','),
    )
    .join('\r\n');

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileBase}-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
