import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { adminModerationApi, moderationError } from '../../api/adminModerationApi';
import type { ModerationListing } from '../../types/moderation';

// "Review reports" pop-up: keep the listing per report, or switch to hiding it

const MAX_NOTE = 500;

// The API sends UTC timestamps without a zone suffix.
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const shortDate = (iso: string) =>
  toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

interface ReviewReportsModalProps {
  listing: ModerationListing;
  /** Called after each report is kept. `remaining` is how many open reports are left. */
  onKept: (remaining: number) => void;
  onHideInstead: () => void;
  onClose: () => void;
}

export const ReviewReportsModal: React.FC<ReviewReportsModalProps> = ({ listing, onKept, onHideInstead, onClose }) => {
  const [reports, setReports] = useState(listing.openReports);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleKeep = async (reportId: number) => {
    setBusyId(reportId);
    setError(null);
    try {
      await adminModerationApi.keepReport(reportId, notes[reportId]?.trim());
      const remaining = reports.filter((r) => r.id !== reportId);
      setReports(remaining);
      onKept(remaining.length);
    } catch (err) {
      setError(moderationError(err, 'Unable to keep this listing. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = () => {
    if (busyId === null) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-reports-title"
        className="relative w-full max-w-[620px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#FBE6E3] text-[#B3392F] flex items-center justify-center shrink-0">
            <Flag className="w-5 h-5" />
          </div>
          <div>
            <h3 id="review-reports-title" className="text-xl font-bold text-[#1B2B22]">
              Review {listing.listingCode} · {listing.crop}
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {listing.farmName}. Keep the listing if a report is not valid, or hide it from the marketplace.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          {reports.length === 0 && (
            <p className="rounded-xl bg-[#F5F8F5] px-4 py-3 text-sm text-[#637169]">All reports on this listing are reviewed.</p>
          )}
          {reports.map((r) => (
            <div key={r.id} className="rounded-xl border border-[#DDE5DE] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1B2B22]">{r.reason}</p>
                  <p className="mt-0.5 text-xs text-[#637169]">
                    Reported by {r.reporterBusiness} · {shortDate(r.reportedAt)}
                  </p>
                </div>
              </div>
              <label htmlFor={`keep-note-${r.id}`} className="block mt-3 mb-1.5 text-xs font-semibold text-[#1B2B22]">
                Note (optional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id={`keep-note-${r.id}`}
                  type="text"
                  maxLength={MAX_NOTE}
                  value={notes[r.id] ?? ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  placeholder="e.g. Price checked, within market range"
                  className="flex-1 min-w-0 rounded-[10px] border border-[#DDE5DE] px-3.5 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
                />
                <button
                  type="button"
                  onClick={() => handleKeep(r.id)}
                  disabled={busyId !== null}
                  className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#17583A] transition cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {busyId === r.id ? 'Keeping...' : 'Keep listing'}
                </button>
              </div>
            </div>
          ))}
        </div>

        {error && <div className="mt-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-5 flex items-center justify-between gap-2.5">
          {reports.length > 0 ? (
            <button
              type="button"
              onClick={onHideInstead}
              disabled={busyId !== null}
              className="text-sm font-semibold text-[#B3392F] hover:underline cursor-pointer disabled:opacity-60"
            >
              Hide listing instead
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleClose}
            disabled={busyId !== null}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            {reports.length === 0 ? 'Done' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
