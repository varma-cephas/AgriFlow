import React, { useState } from 'react';
import { Info, Scale, X } from 'lucide-react';
import { disputeError } from '../../api/disputesApi';
import type { BuyerOrderDispute } from '../../types/dispute';
import { qtyWithUnit } from './orderFormat';

// "Add your side · dispute AF-…" – the buyer explains what they found; an admin decides.

const MAX_STATEMENT = 1000;

interface AddBuyerSideModalProps {
  orderNumber: string;
  item: BuyerOrderDispute;
  onConfirm: (statement: string) => Promise<void>;
  onClose: () => void;
}

export const AddBuyerSideModal: React.FC<AddBuyerSideModalProps> = ({ orderNumber, item, onConfirm, onClose }) => {
  const [statement, setStatement] = useState(item.dispute.buyerStatement ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dispatched = item.qtyDispatched ?? (item.qtyAccepted ?? 0) + (item.qtyRejected ?? 0);

  const handleConfirm = async () => {
    const text = statement.trim();
    if (!text) {
      setError('Please explain what you found on arrival.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(text);
    } catch (err) {
      setError(disputeError(err, 'Unable to send your side. Please try again.'));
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
        aria-labelledby="buyer-side-title"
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
          <div className="w-11 h-11 rounded-full bg-[#FFF3D6] text-[#9A6B12] flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 id="buyer-side-title" className="text-xl font-bold text-[#1B2B22]">
              Add your side · dispute {orderNumber}
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {item.farmName} disagrees with your delivery check ({qtyWithUnit(item.qtyRejected ?? 0, item.unit)} of{' '}
              {qtyWithUnit(dispatched, item.unit)} rejected). Explain what you found.
            </p>
          </div>
        </div>

        {item.dispute.farmerStatement && (
          <div className="mt-5 rounded-xl bg-[#E3F1E7] px-4 py-3">
            <p className="text-xs font-semibold text-[#1E6B45]">{item.farmName} (farm)</p>
            <p className="mt-1 text-sm text-[#1B2B22]">“{item.dispute.farmerStatement}”</p>
          </div>
        )}

        <label htmlFor="buyer-side" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          Your side <span className="text-[#B3392F]">*</span>
        </label>
        <textarea
          id="buyer-side"
          rows={3}
          maxLength={MAX_STATEMENT}
          value={statement}
          onChange={(e) => {
            setStatement(e.target.value);
            setError(null);
          }}
          disabled={submitting}
          autoFocus
          placeholder="e.g. Two bags at the bottom of the truck were soft. We photographed them on arrival."
          className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-[#637169]">
          {statement.length}/{MAX_STATEMENT}
        </p>

        <div className="mt-3 rounded-xl border border-[#C9D9F2] bg-[#EEF3FC] px-4 py-3.5 flex items-start gap-3">
          <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#1B2B22]">An admin will decide</p>
            <p className="mt-0.5 text-xs text-[#637169]">
              You’ll be told the result and your invoice will be updated if needed.
            </p>
          </div>
        </div>

        {error && <div className="mt-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-6 flex justify-end gap-2.5">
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
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
};
