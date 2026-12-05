import axiosClient from './axiosClient';

// Server-side CSV exports (GET /api/export/...). The server escapes cells and guards
// against spreadsheet formulas; the browser only saves the file.
export type ExportName = 'seed-stock' | 'plantings' | 'farmer-orders' | 'invoices' | 'admin/orders' | 'admin/audit-log';

type Params = Record<string, string | number | undefined | null>;

// Same name the server sends, e.g. "seed-stock_2026-12-05.csv"
const fileName = (name: ExportName) => `${name.replace('admin/', '')}_${new Date().toISOString().slice(0, 10)}.csv`;

export async function downloadExport(name: ExportName, params: Params = {}): Promise<void> {
  const clean = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''));
  const { data } = await axiosClient.get<Blob>(`/export/${name}`, { params: clean, responseType: 'blob' });

  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(name);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Error bodies come back as a Blob because of responseType: 'blob'
export async function exportErrorMessage(err: unknown, fallback = 'Could not download the CSV. Please try again.'): Promise<string> {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text())?.message || fallback;
    } catch {
      return fallback;
    }
  }
  return (data as { message?: string } | undefined)?.message || fallback;
}
