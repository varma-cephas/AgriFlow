import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { ConfirmApproveModal } from '../../components/admin/ConfirmApproveModal';
import { RejectModal } from '../../components/admin/RejectModal';
import { adminPaymentsApi } from '../../api/adminPaymentsApi';
import type { AdminPaymentRow, AdminPaymentsResponse, AdminPaymentStatusFilter } from '../../types/adminPayments';
import { PAYMENT_METHOD_LABELS } from '../../types/invoice';

/*
 * Payments   /admin/payments
 * Buyers report payments made by mobile money, bank transfer or cash. An admin checks the
 * reference against the statement and confirms it (invoice paid) or rejects it (invoice stays unpaid).
 */

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

// The API sends UTC timestamps without a zone suffix.
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const shortDateTime = (iso: string) =>
  toDate(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatRwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;

const TABS: { key: AdminPaymentStatusFilter; label: string; countKey?: 'pending' | 'confirmed' | 'rejected' }[] = [
  { key: 'Pending', label: 'To confirm', countKey: 'pending' },
  { key: 'Confirmed', label: 'Confirmed', countKey: 'confirmed' },
  { key: 'Rejected', label: 'Rejected', countKey: 'rejected' },
  { key: 'All', label: 'All' },
];

const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Pending: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]' },
  Confirmed: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Rejected: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
};

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone = STATUS_TONES[status] ?? STATUS_TONES.Pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {status === 'Pending' ? 'To confirm' : status}
    </span>
  );
};

type Modal = { kind: 'confirm' | 'reject'; payment: AdminPaymentRow } | null;

export const AdminPaymentsPage: React.FC = () => {
  const [tab, setTab] = useState<AdminPaymentStatusFilter>('Pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    adminPaymentsApi
      .getPayments(tab, page, controller.signal)
      .then(setData)
      .catch((err: any) => {
        if (controller.signal.aborted) return;
        setError(err.response?.data?.message || 'Unable to load payments.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tab, page, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);
  const changeTab = (next: AdminPaymentStatusFilter) => {
    setTab(next);
    setPage(1);
  };

  const rows = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.totalCount / data.pageSize)) : 1;

  return (
    <AdminLayout breadcrumb={['Payments']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#1B2B22]">Payments</h1>
          <p className="mt-1 text-sm text-[#637169]">
            Check each reference against the mobile money or bank statement before confirming. Confirming marks the
            invoice paid; rejecting keeps it unpaid and tells the buyer why.
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Payment status">
        {TABS.map((t) => {
          const active = tab === t.key;
          const count = t.countKey && data ? data.counts[t.countKey] : undefined;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => changeTab(t.key)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
                active
                  ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
                  : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
              }`}
            >
              {t.label}
              {count !== undefined && (
                <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className={`${cardClass} mt-4 p-2 overflow-x-auto`}>
        {error ? (
          <div className="py-14 text-center text-sm text-[#B3392F]">
            {error}{' '}
            <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
              Try again
            </button>
          </div>
        ) : (
          <table className="w-full min-w-[980px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5]">
                <th className={`${thClass} rounded-l-[10px]`}>Invoice</th>
                <th className={thClass}>Buyer → farm</th>
                <th className={thClass}>Amount</th>
                <th className={thClass}>Method & reference</th>
                <th className={thClass}>Paid on</th>
                <th className={thClass}>Reported</th>
                <th className={thClass}>Status</th>
                <th className={`${thClass} rounded-r-[10px]`}>Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {rows.map((p) => {
                const amountChanged = p.status === 'Pending' && p.invoiceAmount !== p.amount;
                return (
                  <tr key={p.id} className="border-b border-[#DDE5DE] last:border-b-0 align-top">
                    <td className="px-4 py-4">
                      <Link
                        to={`/admin/invoices/${p.invoiceId}/receipt`}
                        className="text-sm font-semibold text-[#1B2B22] hover:text-[#1E6B45] hover:underline"
                      >
                        {p.invoiceNumber}
                      </Link>
                      <p className="text-xs text-[#637169] mt-0.5">Order {p.orderNumber}</p>
                      {p.receiptNumber && <p className="text-xs text-[#1E6B45] mt-0.5">Receipt {p.receiptNumber}</p>}
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22]">
                      {p.buyerBusiness}
                      <p className="text-xs text-[#637169] mt-0.5">to {p.farmName}</p>
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-[#1B2B22] whitespace-nowrap">
                      {formatRwf(p.amount)}
                      {amountChanged && (
                        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-[#B3392F]">
                          <TriangleAlert className="w-3.5 h-3.5" /> Invoice now {formatRwf(p.invoiceAmount)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22]">
                      {PAYMENT_METHOD_LABELS[p.method]}
                      <p className="text-xs font-mono text-[#1B2B22] mt-0.5 break-all">{p.reference}</p>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">{shortDay(p.paidOn)}</td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22]">
                      {shortDateTime(p.submittedAt)}
                      <p className="text-xs text-[#637169] mt-0.5">by {p.submittedBy}</p>
                    </td>
                    <td className="px-4 py-4">
                      <StatusPill status={p.status} />
                      {p.reviewedBy && p.reviewedAt && (
                        <p className="mt-1 text-xs text-[#637169]">
                          {p.reviewedBy}, {shortDateTime(p.reviewedAt)}
                        </p>
                      )}
                      {p.rejectReason && <p className="mt-1 text-xs text-[#B3392F] max-w-[220px]">{p.rejectReason}</p>}
                    </td>
                    <td className="px-4 py-4">
                      {p.status === 'Pending' ? (
                        <div className="flex flex-col items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'confirm', payment: p })}
                            disabled={amountChanged}
                            title={amountChanged ? 'The invoice amount changed. Reject this payment instead.' : undefined}
                            className="text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer disabled:text-[#9AA59E] disabled:no-underline disabled:cursor-not-allowed"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'reject', payment: p })}
                            className="text-sm font-semibold text-[#B3392F] hover:underline cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-sm text-[#637169]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {!error && loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading payments…</div>}
        {!error && !loading && rows.length === 0 && (
          <div className="py-14 text-center text-sm text-[#637169]">
            {tab === 'Pending' ? 'No payments waiting for confirmation.' : 'No payments here yet.'}
          </div>
        )}
      </div>

      {data && totalPages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm text-[#637169]">
          <span>
            Page {data.page} of {totalPages}
          </span>
          <button
            type="button"
            aria-label="Previous page"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="w-8 h-8 rounded-lg border border-[#DDE5DE] bg-white flex items-center justify-center disabled:opacity-50 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Next page"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="w-8 h-8 rounded-lg border border-[#DDE5DE] bg-white flex items-center justify-center disabled:opacity-50 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {modal?.kind === 'confirm' && (
        <ConfirmApproveModal
          isOpen
          title={`Confirm payment for ${modal.payment.invoiceNumber}?`}
          description={`Only confirm if ${formatRwf(modal.payment.amount)} with reference ${modal.payment.reference} appears on the ${PAYMENT_METHOD_LABELS[modal.payment.method].toLowerCase()} statement. The invoice will be marked paid and ${modal.payment.buyerBusiness} and ${modal.payment.farmName} will be notified.`}
          confirmLabel="Confirm payment"
          onConfirm={async () => {
            await adminPaymentsApi.confirm(modal.payment.id);
            setModal(null);
            showToast(`${modal.payment.invoiceNumber} is now paid.`);
            reload();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.kind === 'reject' && (
        <RejectModal
          isOpen
          title={`Reject payment for ${modal.payment.invoiceNumber}?`}
          description={`The invoice stays unpaid. ${modal.payment.buyerBusiness} is told the reason and can report the payment again.`}
          reasonLabel="Reason (shared with the buyer, up to 300 characters)"
          confirmLabel="Reject payment"
          onConfirm={async (reason) => {
            await adminPaymentsApi.reject(modal.payment.id, reason);
            setModal(null);
            showToast(`Payment for ${modal.payment.invoiceNumber} rejected. The buyer has been told.`);
            reload();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </AdminLayout>
  );
};
