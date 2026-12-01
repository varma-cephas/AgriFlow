import React, { useState } from 'react';
import { ChevronDown, Flag, X } from 'lucide-react';

// "Report this listing" pop-up. The API takes one reason (5–500 characters),
// so the chosen reason and the optional details are sent together.

const MAX_TOTAL = 500;

const REASONS = [
  'Price far above market',
  'Wrong or misleading description',
  "Quality doesn't match the grade",
  'Suspected fake listing',
  'Other',
];

interface ReportListingModalProps {
  crop: string;
  farmName: string;
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const ReportListingModal: React.FC<ReportListingModalProps> = ({ crop, farmName, onSubmit, onClose }) => {
  const [choice, setChoice] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxDetails = MAX_TOTAL - choice.length - 2; // "<choice>: <details>"

  const handleSubmit = async () => {
    const text = details.trim();
    if (choice === 'Other' && text.length < 5) {
      setError('Please describe the problem (at least 5 characters).');
      return;
    }
    const reason = text ? `${choice}: ${text}` : choice;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason.slice(0, MAX_TOTAL));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to send the report. Please try again.');
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-listing-title"
        className="relative w-full max-w-[600px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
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
            <h3 id="report-listing-title" className="text-xl font-bold text-[#1B2B22]">
              Report this listing
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {crop} · {farmName}. Tell us what's wrong – an admin will review it.
            </p>
          </div>
        </div>

        <label htmlFor="report-reason" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          Reason <span className="text-[#B3392F]">*</span>
        </label>
        <div className="relative">
          <select
            id="report-reason"
            value={choice}
            onChange={(e) => {
              setChoice(e.target.value);
              setError(null);
            }}
            disabled={submitting}
            className="w-full appearance-none rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-3 pr-10 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#637169] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        <label htmlFor="report-details" className="block mt-4 mb-2 text-xs font-semibold text-[#1B2B22]">
          Details {choice === 'Other' ? <span className="text-[#B3392F]">*</span> : '(optional)'}
        </label>
        <textarea
          id="report-details"
          rows={3}
          maxLength={maxDetails}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          disabled={submitting}
          placeholder="What did you notice?"
          className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-[#637169]">
          {details.length}/{maxDetails}
        </p>

        {error && <div className="mt-2 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Sending…' : 'Send report'}
          </button>
        </div>
      </div>
    </div>
  );
};
