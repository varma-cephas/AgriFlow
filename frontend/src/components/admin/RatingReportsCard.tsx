import React, { useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { adminRatingReportsApi } from '../../api/ratingsApi';
import type { AdminRatingReport, AdminRatingReportList, RatingReportStatus } from '../../types/rating';
import { Stars } from '../Stars';
import { ConfirmApproveModal } from './ConfirmApproveModal';
import { RejectModal } from './RejectModal';

// Rating comments that farms reported as unfair. Hiding removes only the comment; the stars always count.

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const day = (iso?: string | null) => (iso ? toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const FILTERS: { key: RatingReportStatus | 'All'; label: string }[] = [
  { key: 'Open', label: 'To review' },
  { key: 'Hidden', label: 'Hidden' },
  { key: 'Kept', label: 'Kept' },
  { key: 'All', label: 'All' },
];

export const RatingReportsCard: React.FC<{ onDone: (message: string) => void }> = ({ onDone }) => {
  const [filter, setFilter] = useState<RatingReportStatus | 'All'>('Open');
  const [data, setData] = useState<AdminRatingReportList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [modal, setModal] = useState<{ kind: 'hide' | 'keep'; report: AdminRatingReport } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    adminRatingReportsApi
      .getReports(filter, controller.signal)
      .then(setData)
      .catch((err: any) => !controller.signal.aborted && setError(err.response?.data?.message || 'Unable to load reported comments.'));
    return () => controller.abort();
  }, [filter, reloadKey]);

  const done = (message: string) => {
    setModal(null);
    setReloadKey((k) => k + 1);
    onDone(message);
  };

  return (
    <section className={`${cardClass} mt-8 p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#1B2B22]">
            <MessageSquareWarning className="w-5 h-5 text-[#9A6B12]" /> Reported rating comments
            {data && data.openCount > 0 && (
              <span className="rounded-full bg-[#FFF3D6] px-2 py-0.5 text-xs font-semibold text-[#9A6B12]">{data.openCount}</span>
            )}
          </h2>
          <p className="mt-1 text-sm text-[#637169]">
            Farms report comments they find unfair. Hiding removes the comment only; the stars still count.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Report status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                filter === f.key ? 'bg-[#1E6B45] border-[#1E6B45] text-white' : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mt-4 text-sm text-[#B3392F]">{error}</p>}
      {!error && data && data.items.length === 0 && (
        <p className="mt-6 text-center text-sm text-[#637169]">{filter === 'Open' ? 'No comments waiting for review.' : 'Nothing here yet.'}</p>
      )}

      <ul className="mt-4 divide-y divide-[#DDE5DE]">
        {data?.items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
            <div className="min-w-0 max-w-[640px]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#637169]">
                <Stars value={r.stars} size={12} />
                <span>
                  {r.buyer} → {r.farmName} · order {r.orderNumber} · {day(r.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#1B2B22]">“{r.comment}”</p>
              <p className="mt-1 text-xs text-[#9A6B12]">
                Farm's reason ({day(r.reportedAt)}): {r.reportReason}
              </p>
              {r.reportStatus !== 'Open' && (
                <p className="mt-1 text-xs text-[#637169]">
                  {r.reportStatus === 'Hidden' ? 'Hidden' : 'Kept'} by {r.reviewedBy ?? 'an admin'}, {day(r.reviewedAt)}
                  {r.reviewNote ? ` · ${r.reviewNote}` : ''}
                </p>
              )}
            </div>
            {r.reportStatus === 'Open' && (
              <div className="flex gap-3">
                <button type="button" onClick={() => setModal({ kind: 'hide', report: r })} className="text-sm font-semibold text-[#B3392F] hover:underline cursor-pointer">
                  Hide comment
                </button>
                <button type="button" onClick={() => setModal({ kind: 'keep', report: r })} className="text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer">
                  Keep
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {modal?.kind === 'hide' && (
        <ConfirmApproveModal
          isOpen
          title="Hide this comment?"
          description={`Buyers will no longer see it on ${modal.report.farmName}'s listings. The ${modal.report.stars}-star rating still counts, and the farm is told.`}
          confirmLabel="Hide comment"
          onConfirm={async () => {
            await adminRatingReportsApi.hide(modal.report.id, null);
            done('Comment hidden. The farm has been told.');
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'keep' && (
        <RejectModal
          isOpen
          title="Keep this comment?"
          description="The comment stays visible. The farm is told the reason."
          reasonLabel="Reason (shared with the farm)"
          confirmLabel="Keep comment"
          onConfirm={async (reason) => {
            await adminRatingReportsApi.keep(modal.report.id, reason);
            done('Comment kept. The farm has been told why.');
          }}
          onClose={() => setModal(null)}
        />
      )}
    </section>
  );
};
