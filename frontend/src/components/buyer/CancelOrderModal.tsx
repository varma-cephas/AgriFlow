import React, { useState } from 'react';
import { Ban, ChevronDown, X } from 'lucide-react';
import type { BuyerOrder } from '../../types/buyer';

// B4.1 – "Cancel order AF-…?" pop-up. Reason is required and shared with the farm.

const MAX_REASON = 500;
const OTHER = 'Other';

const REASONS = [
  'Ordered from another supplier',
  'No longer needed',
  'Ordered by mistake',
  "Delivery date doesn't work",
  OTHER,
];

interface CancelOrderModalProps {
  order: BuyerOrder;
  quantityLabel: string;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const CancelOrderModal: React.FC<CancelOrderModalProps> = ({ order, quantityLabel, onConfirm, onClose }) => {
  const [choice, setChoice] = useState(REASONS[0]);
  const [otherText, setOtherText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    const reason = choice === OTHER ? otherText.trim() : choice;
    if (!reason) {
      setError('Please tell the farm why you are cancelling.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(reason);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to cancel the order. Please try again.');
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
        aria-labelledby="cancel-order-title"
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
            <Ban className="w-5 h-5" />
          </div>
          <div>
            <h3 id="cancel-order-title" className="text-xl font-bold text-[#1B2B22]">
              Cancel order {order.orderNumber}?
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {order.farmName} hasn't confirmed yet, so you can still cancel. The {quantityLabel} go back to their
              listing. This can't be undone.
            </p>
          </div>
        </div>

        <label htmlFor="cancel-reason" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          Reason (shared with the farm)
        </label>
        <div className="relative">
          <select
            id="cancel-reason"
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

        {choice === OTHER && (
          <>
            <textarea
              aria-label="Other reason"
              rows={3}
              maxLength={MAX_REASON}
              value={otherText}
              onChange={(e) => setOtherText(e.target.value)}
              disabled={submitting}
              placeholder="Tell the farm why you are cancelling…"
              className="mt-3 w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
            />
            <p className="mt-1 text-right text-[11px] text-[#637169]">
              {otherText.length}/{MAX_REASON}
            </p>
          </>
        )}

        {error && <div className="mt-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            Keep order
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-[#B3392F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#962E26] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Cancelling…' : 'Cancel order'}
          </button>
        </div>
      </div>
    </div>
  );
};
