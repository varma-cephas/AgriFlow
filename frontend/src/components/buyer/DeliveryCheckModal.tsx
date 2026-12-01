import React, { useState } from 'react';
import { ClipboardCheck, X } from 'lucide-react';

// B5.1 – "Submit delivery check for AF-…?" pop-up. Counts can't be changed after submitting.

interface DeliveryCheckModalProps {
  orderNumber: string;
  acceptedLabel: string;
  rejectedLabel: string;
  invoiceAmountLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export const DeliveryCheckModal: React.FC<DeliveryCheckModalProps> = ({
  orderNumber,
  acceptedLabel,
  rejectedLabel,
  invoiceAmountLabel,
  onConfirm,
  onClose,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to submit the delivery check. Please try again.');
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const rows = [
    { label: 'Accepted', value: acceptedLabel },
    { label: 'Rejected', value: rejectedLabel },
    { label: 'Invoice to be created', value: invoiceAmountLabel },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-check-title"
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
          <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 id="delivery-check-title" className="text-xl font-bold text-[#1B2B22]">
              Submit delivery check for {orderNumber}?
            </h3>
            <p className="mt-1.5 text-sm text-[#637169]">You can't change the counts after submitting.</p>
          </div>
        </div>

        <dl className="mt-5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-start justify-between gap-4 border-b border-[#DDE5DE] py-3.5">
              <dt className="text-sm text-[#637169]">{r.label}</dt>
              <dd className="text-sm font-semibold text-[#1B2B22] text-right">{r.value}</dd>
            </div>
          ))}
        </dl>

        {error && <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            Go back
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit check'}
          </button>
        </div>
      </div>
    </div>
  );
};
