import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { ConfirmApproveModal } from '../../components/admin/ConfirmApproveModal';
import { RejectModal } from '../../components/admin/RejectModal';
import { adminPrivacyApi } from '../../api/privacyApi';
import type { AdminPrivacyRequest, AdminPrivacyRequestList, PrivacyRequestStatus } from '../../types/privacy';

/*
 * Privacy requests   /admin/privacy
 * Users ask for their personal data to be deleted. An admin completes the request once nothing is
 * left open (orders, invoices, disputes): name, contact details, ID number, land UPI and documents are
 * erased, and orders and invoices stay without the name. Or rejects it and tells the user why.
 */

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const shortDateTime = (iso: string) =>
  toDate(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

type Filter = PrivacyRequestStatus | 'All';
const TABS: { key: Filter; label: string }[] = [
  { key: 'Pending', label: 'Waiting' },
  { key: 'Completed', label: 'Completed' },
  { key: 'Rejected', label: 'Rejected' },
  { key: 'All', label: 'All' },
];

const STATUS_TONES: Record<PrivacyRequestStatus, string> = {
  Pending: 'bg-[#FFF3D6] text-[#9A6B12]',
  Completed: 'bg-[#E3F1E7] text-[#1E6B45]',
  Rejected: 'bg-[#FBE6E3] text-[#B3392F]',
};

type Modal = { kind: 'complete' | 'reject'; request: AdminPrivacyRequest } | null;

export const AdminPrivacyPage: React.FC = () => {
  const [tab, setTab] = useState<Filter>('Pending');
  const [data, setData] = useState<AdminPrivacyRequestList | null>(null);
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
    adminPrivacyApi
      .getRequests(tab, controller.signal)
      .then(setData)
      .catch((err: any) => {
        if (controller.signal.aborted) return;
        setError(err.response?.data?.message || 'Unable to load privacy requests.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tab, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);
  const rows = data?.items ?? [];

  return (
    <AdminLayout breadcrumb={['Privacy requests']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      <div>
        <h1 className="text-[26px] font-bold text-[#1B2B22]">Privacy requests</h1>
        <p className="mt-1 text-sm text-[#637169]">
          Users asking for their personal data to be deleted. Complete a request once nothing is left open; orders,
          invoices and payments stay, without the person's name. Reject it only with a reason the user can act on.
        </p>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Request status">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
                active
                  ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
                  : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
              }`}
            >
              {t.label}
              {t.key === 'Pending' && data && (
                <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{data.pendingCount}</span>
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
          <table className="w-full min-w-[860px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5]">
                <th className={`${thClass} rounded-l-[10px]`}>User</th>
                <th className={thClass}>Requested</th>
                <th className={thClass}>Reason</th>
                <th className={thClass}>Status</th>
                <th className={`${thClass} rounded-r-[10px]`}>Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[#DDE5DE] last:border-b-0 align-top">
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">
                    <span className="font-semibold">{r.fullName}</span>
                    <p className="text-xs text-[#637169] mt-0.5">
                      {r.role}
                      {r.farmOrBusiness ? ` · ${r.farmOrBusiness}` : ''}
                    </p>
                    {r.email && <p className="text-xs text-[#637169] mt-0.5 break-all">{r.email}</p>}
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">{shortDateTime(r.requestedAt)}</td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22] max-w-[260px]">{r.reason || <span className="text-[#637169]">—</span>}</td>
                  <td className="px-4 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONES[r.status]}`}>
                      {r.status === 'Pending' ? 'Waiting' : r.status}
                    </span>
                    {r.reviewedBy && r.reviewedAt && (
                      <p className="mt-1 text-xs text-[#637169]">
                        {r.reviewedBy}, {shortDateTime(r.reviewedAt)}
                      </p>
                    )}
                    {r.reviewNote && <p className="mt-1 text-xs text-[#637169] max-w-[220px]">{r.reviewNote}</p>}
                    {r.blockedReason && <p className="mt-1 text-xs text-[#9A6B12] max-w-[220px]">{r.blockedReason}</p>}
                  </td>
                  <td className="px-4 py-4">
                    {r.status === 'Pending' ? (
                      <div className="flex flex-col items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'complete', request: r })}
                          disabled={!!r.blockedReason}
                          title={r.blockedReason ? 'Something is still open. Wait, or reject with a reason.' : undefined}
                          className="text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer disabled:text-[#9AA59E] disabled:no-underline disabled:cursor-not-allowed"
                        >
                          Delete data
                        </button>
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'reject', request: r })}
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
              ))}
            </tbody>
          </table>
        )}

        {!error && loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading requests…</div>}
        {!error && !loading && rows.length === 0 && (
          <div className="py-14 text-center text-sm text-[#637169]">
            {tab === 'Pending' ? 'No requests waiting.' : 'No requests here yet.'}
          </div>
        )}
      </div>

      {modal?.kind === 'complete' && (
        <ConfirmApproveModal
          isOpen
          title={`Delete ${modal.request.fullName}'s personal data?`}
          description="Their name, email, phone, ID number, land UPI and uploaded documents are erased and they can no longer sign in. Orders, invoices and payments stay without their name. This cannot be undone."
          confirmLabel="Delete data"
          onConfirm={async () => {
            await adminPrivacyApi.complete(modal.request.id, null);
            setModal(null);
            showToast('Personal data deleted.');
            reload();
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal?.kind === 'reject' && (
        <RejectModal
          isOpen
          title={`Reject ${modal.request.fullName}'s request?`}
          description="Nothing is deleted. The user is told the reason and can ask again later."
          reasonLabel="Reason (shared with the user, up to 500 characters)"
          confirmLabel="Reject request"
          onConfirm={async (reason) => {
            await adminPrivacyApi.reject(modal.request.id, reason);
            setModal(null);
            showToast('Request rejected. The user has been told.');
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
