import React, { useEffect, useRef, useState } from 'react';
import { CircleCheck, Clock, Download, FileText, Info, TriangleAlert, Wallet } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { PayInvoiceModal } from '../../components/buyer/PayInvoiceModal';
import { PaymentRecordedModal } from '../../components/buyer/PaymentRecordedModal';
import { cardClass, formatQty, formatRwf, qtyWithUnit } from '../../components/buyer/orderFormat';
import {
  compactRwf,
  INVOICE_STATUS_TONES,
  plural,
  shortDay,
} from '../../components/invoiceFormat';
import { invoicesApi } from '../../api/invoicesApi';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import type {
  BuyerInvoice,
  BuyerInvoicesResponse,
  InvoiceStatusFilter,
  Payment,
} from '../../types/invoice';

// B6 · Invoices (AGRI-35)

const TABS: { key: InvoiceStatusFilter; countKey: 'unpaid' | 'paid' | 'all' }[] = [
  { key: 'Unpaid', countKey: 'unpaid' },
  { key: 'Paid', countKey: 'paid' },
  { key: 'All', countKey: 'all' },
];

const actionLinkClass =
  'text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline cursor-pointer whitespace-nowrap text-left';
const secondaryLinkClass =
  'text-sm font-semibold text-[#637169] hover:text-[#1B2B22] hover:underline cursor-pointer whitespace-nowrap text-left';

interface KpiCardProps {
  icon: React.ReactNode;
  tone: string;
  label: string;
  value: string;
  note: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon, tone, label, value, note }) => (
  <div className={`${cardClass} p-5 flex items-center gap-4`}>
    <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>{icon}</div>
    <div className="min-w-0">
      <p className="text-xs text-[#637169]">{label}</p>
      <p className="text-xl font-bold text-[#1B2B22] tabular-nums">{value}</p>
      <p className="text-xs text-[#637169] truncate">{note}</p>
    </div>
  </div>
);

function acceptedLabel(inv: BuyerInvoice): string {
  const accepted = qtyWithUnit(inv.qtyAccepted, inv.unit);
  return inv.qtyRejected > 0 ? `${accepted} (${formatQty(inv.qtyRejected)} rejected)` : accepted;
}

export const BuyerInvoicesPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status: InvoiceStatusFilter = TABS.find((t) => t.key === params.get('status'))?.key ?? 'Unpaid';

  const [data, setData] = useState<BuyerInvoicesResponse | null>(null);
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [payTarget, setPayTarget] = useState<BuyerInvoice | null>(null);
  const [reported, setReported] = useState<{ payment: Payment; invoice: BuyerInvoice } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const requestId = useRef(0);

  const requestKey = JSON.stringify([status, reloadKey]);
  const loading = settled?.key !== requestKey;
  const loadError = loading ? null : settled.error;

  useEffect(() => {
    const id = ++requestId.current;
    invoicesApi
      .getBuyerInvoices(status)
      .then((result) => {
        if (id !== requestId.current) return;
        setData(result);
        setSettled({ key: requestKey, error: null });
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setSettled({
          key: requestKey,
          error: err.response?.data?.message || 'Unable to load your invoices. Please try again.',
        });
      });
    // requestKey already encodes every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const reload = () => setReloadKey((k) => k + 1);

  // Server builds the CSV for the current tab (own business only)
  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadExport('invoices', { status });
    } catch (err) {
      showToast(await exportErrorMessage(err, 'Unable to export invoices. Please try again.'));
    } finally {
      setExporting(false);
    }
  };

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  };

  const setStatus = (key: InvoiceStatusFilter) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('status', key);
      return next;
    });

  const openDocument = (id: number) => navigate(`/buyer/invoices/${id}/receipt`);

  const totals = data?.totals;
  const counts = data?.counts;
  const rows = data?.invoices ?? [];

  return (
    <BuyerLayout breadcrumb="Invoices" onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Invoices</h1>
            <p className="text-sm text-[#637169] mt-1">Created from accepted quantities after each delivery check.</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={rows.length === 0 || exporting}
          className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      {/* KPI cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={<FileText className="w-5 h-5" />}
          tone="bg-[#FFF3D6] text-[#9A6B12]"
          label="Unpaid"
          value={totals ? String(totals.unpaidCount) : '—'}
          note={totals ? `${compactRwf(totals.unpaidTotal)} in total` : ''}
        />
        <KpiCard
          icon={<Clock className="w-5 h-5" />}
          tone="bg-[#FBE6E3] text-[#B3392F]"
          label="Due this week"
          value={totals ? String(totals.dueThisWeekCount) : '—'}
          note={
            totals?.nextDueInvoiceNumber && totals.nextDueDate
              ? `${totals.nextDueInvoiceNumber} · ${shortDay(totals.nextDueDate)}`
              : totals
                ? 'Nothing due this week'
                : ''
          }
        />
        <KpiCard
          icon={<Wallet className="w-5 h-5" />}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="Paid this month"
          value={totals ? compactRwf(totals.paidThisMonth) : '—'}
          note={totals ? plural(totals.paidThisMonthCount, 'invoice') : ''}
        />
        <KpiCard
          icon={
            totals && totals.overdueCount > 0 ? (
              <TriangleAlert className="w-5 h-5" />
            ) : (
              <CircleCheck className="w-5 h-5" />
            )
          }
          tone={totals && totals.overdueCount > 0 ? 'bg-[#FBE6E3] text-[#B3392F]' : 'bg-[#E3F1E7] text-[#1E6B45]'}
          label="Overdue"
          value={totals ? String(totals.overdueCount) : '—'}
          note={totals ? (totals.overdueCount > 0 ? `${formatRwf(totals.overdueTotal)} overdue` : 'Nothing overdue') : ''}
        />
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const active = status === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatus(t.key)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
                active
                  ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
                  : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
              }`}
            >
              {t.key}
              {counts && (
                <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>
                  {counts[t.countKey]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className={`${cardClass} mt-6 p-6`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Invoice</th>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Farm</th>
                <th className="px-4 py-3">Accepted</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 rounded-r-[10px]">Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {rows.map((inv) => {
                const tone = INVOICE_STATUS_TONES[inv.status];
                const payable = inv.status !== 'Paid' && !inv.paymentPending;
                return (
                  <tr key={inv.id} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                    <td className="px-4 py-4">
                      <p className="text-sm font-semibold text-[#1B2B22]">{inv.invoiceNumber}</p>
                      <p className="text-xs text-[#637169] mt-0.5">{shortDay(inv.issuedAt, true)}</p>
                    </td>
                    <td className="px-4 py-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/buyer/orders/${inv.orderId}`)}
                        className="text-sm text-[#1B2B22] hover:text-[#1E6B45] hover:underline cursor-pointer"
                      >
                        {inv.orderNumber}
                      </button>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22]">{inv.farmName}</td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22] max-w-[180px]">{acceptedLabel(inv)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-[#1B2B22] whitespace-nowrap">
                      {formatRwf(inv.amount)}
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">{shortDay(inv.dueDate)}</td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                        {inv.status}
                      </span>
                      {inv.paidAt && (
                        <p className="mt-1 text-xs text-[#637169]">Paid {shortDay(inv.paidAt, true)}</p>
                      )}
                      {inv.paymentPending && (
                        <p className="mt-1 text-xs font-medium text-[#9A6A00]">Payment awaiting confirmation</p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-start gap-1">
                        {payable && (
                          <button type="button" onClick={() => setPayTarget(inv)} className={actionLinkClass}>
                            Pay now
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDocument(inv.id)}
                          className={payable ? secondaryLinkClass : actionLinkClass}
                        >
                          {inv.status === 'Paid' ? 'Receipt' : 'Download PDF'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading invoices…</div>}
          {!loading && data && rows.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">
              {status === 'Unpaid'
                ? 'No unpaid invoices. Invoices appear here after you check a delivery.'
                : 'No invoices here yet.'}
            </div>
          )}
        </div>
      </div>

      {/* How paying works */}
      <div className="mt-6 rounded-xl border border-[#C9D9F2] bg-[#EEF3FC] px-4 py-3.5 flex items-start gap-3">
        <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-[#1B2B22]">How paying works</p>
          <p className="mt-0.5 text-xs text-[#637169]">
            Pay the farm by mobile money, bank transfer or cash, then choose Pay now and enter the transaction
            reference. AgriFlow checks it and marks the invoice paid; you get a notification and a receipt.
          </p>
        </div>
      </div>

      {payTarget && (
        <PayInvoiceModal
          invoice={payTarget}
          onReport={(request) => invoicesApi.reportPayment(payTarget.id, request)}
          onReported={(payment) => {
            setReported({ payment, invoice: payTarget });
            setPayTarget(null);
            reload();
          }}
          onClose={() => setPayTarget(null)}
        />
      )}

      {reported && (
        <PaymentRecordedModal
          payment={reported.payment}
          invoiceNumber={reported.invoice.invoiceNumber}
          farmName={reported.invoice.farmName}
          onClose={() => setReported(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </BuyerLayout>
  );
};
