import React, { useState } from 'react';
import { CircleX, X } from 'lucide-react';

// D2.2 – "Reject ...?" pop-up with a required reason

const MAX_REASON = 500;

interface RejectModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  reasonLabel: string;
  confirmLabel: string;
  initialReason?: string;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const RejectModal: React.FC<RejectModalProps> = ({
  isOpen,
  title,
  description,
  reasonLabel,
  confirmLabel,
  initialReason = '',
  onConfirm,
  onClose,
}) => {
  const [reason, setReason] = useState(initialReason);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The parent mounts this modal only while it is open, so state starts fresh each time.
  if (!isOpen) return null;

  const handleConfirm = async () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Please give a reason. It is shared with the applicant.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(trimmed);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to reject. Please try again.');
    } finally {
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
        className="relative w-full max-w-[560px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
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
            <CircleX className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-[#1B2B22]">{title}</h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">{description}</p>
          </div>
        </div>

        <label htmlFor="reject-reason" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          {reasonLabel} <span className="text-[#B3392F]">*</span>
        </label>
        <textarea
          id="reject-reason"
          rows={3}
          maxLength={MAX_REASON}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-[#637169]">
          {reason.length}/{MAX_REASON}
        </p>

        {error && (
          <div className="mt-2 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>
        )}

        <div className="mt-4 flex justify-end gap-2.5">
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
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-[#B3392F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#962E26] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Rejecting...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
