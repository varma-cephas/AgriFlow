import React, { useState } from 'react';
import { Check, Scale, X } from 'lucide-react';
import { disputeError, disputesApi } from '../../api/disputesApi';
import type { AdminDisputeRow, DisputeOutcome, ResolveDisputeResult } from '../../types/dispute';
import { billedQtyFor } from '../../types/dispute';

// "Resolve dispute · AF-…" – the admin decides what the buyer pays and leaves a note for both parties.

const MAX_NOTE = 1000;

const OPTIONS: { value: DisputeOutcome; label: string }[] = [
  { value: 'BuyerCheck', label: 'Keep the buyer’s check' },
  { value: 'FarmSide', label: 'Side with the farm' },
  { value: 'Split', label: 'Split the difference' },
];

const formatQty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const formatRwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;
const plural = (unit: string, n: number) => (n === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : `${unit}s`);
const qty = (n: number, unit: string) => `${formatQty(n)} ${plural(unit, n)}`;

interface ResolveDisputeModalProps {
  dispute: AdminDisputeRow;
  onResolved: (result: ResolveDisputeResult) => void;
  onClose: () => void;
}

export const ResolveDisputeModal: React.FC<ResolveDisputeModalProps> = ({ dispute, onResolved, onClose }) => {
  const [outcome, setOutcome] = useState<DisputeOutcome>('BuyerCheck');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dispatched = dispute.qtyDispatched ?? (dispute.qtyAccepted ?? 0) + (dispute.qtyRejected ?? 0);

  // Preview of the whole invoice: only this item's line changes (it is billed on the accepted quantity today).
  const invoiceFor = (o: DisputeOutcome) =>
    (dispute.invoiceAmount ?? 0) - (dispute.qtyAccepted ?? 0) * dispute.unitPrice + billedQtyFor(o, dispute) * dispute.unitPrice;

  const handleConfirm = async () => {
    const text = note.trim();
    if (!text) {
      setError('Add a note to both parties explaining the decision.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await disputesApi.resolve(dispute.id, outcome, text);
      onResolved(result);
    } catch (err) {
      setError(disputeError(err, 'Unable to resolve the dispute. Please try again.'));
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
        aria-labelledby="resolve-dispute-title"
        className="relative w-full max-w-[600px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)] max-h-[calc(100vh-2rem)] overflow-y-auto"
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
          <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 id="resolve-dispute-title" className="text-xl font-bold text-[#1B2B22]">
              Resolve dispute · {dispute.orderNumber}
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {dispute.buyerBusiness} rejected {qty(dispute.qtyRejected ?? 0, dispute.unit)} of{' '}
              {qty(dispatched, dispute.unit)} of {dispute.cropName}. Decide what the buyer pays.
            </p>
          </div>
        </div>

        <div role="radiogroup" aria-label="Outcome" className="mt-5 flex flex-col gap-3">
          {OPTIONS.map((o) => {
            const active = outcome === o.value;
            const billed = billedQtyFor(o.value, dispute);
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={submitting}
                onClick={() => setOutcome(o.value)}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                  active ? 'border-[#1E6B45] bg-[#E3F1E7]' : 'border-[#DDE5DE] bg-white hover:bg-[#F5F8F5]'
                }`}
              >
                <span
                  className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#1E6B45] border-[#1E6B45] text-white' : 'border-[#C5D0C8] bg-white'
                  }`}
                >
                  {active && <Check className="w-3 h-3" strokeWidth={3} />}
                </span>
                <span>
                  <span className="block text-sm font-semibold text-[#1B2B22]">{o.label}</span>
                  <span className="block text-xs text-[#637169] mt-0.5">
                    Invoice {qty(billed, dispute.unit)} ·{' '}
                    {dispute.invoiceAmount !== null ? formatRwf(invoiceFor(o.value)) : formatRwf(billed * dispute.unitPrice)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <label htmlFor="resolve-note" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          Note to both parties <span className="text-[#B3392F]">*</span>
        </label>
        <textarea
          id="resolve-note"
          rows={3}
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setError(null);
          }}
          disabled={submitting}
          placeholder="Explain the decision…"
          className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-[#637169]">
          {note.length}/{MAX_NOTE}
        </p>

        {dispute.invoiceStatus && dispute.invoiceStatus !== 'Unpaid' && (
          <div className="mt-3 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
            Invoice {dispute.invoiceNumber} is already {dispute.invoiceStatus.toLowerCase()}, so it can no longer be changed.
          </div>
        )}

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
            {submitting ? 'Resolving…' : 'Resolve dispute'}
          </button>
        </div>
      </div>
    </div>
  );
};
