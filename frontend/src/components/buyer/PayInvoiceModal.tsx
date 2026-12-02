import React, { useState } from 'react';
import { ChevronDown, Info, Wallet, X } from 'lucide-react';
import type { BuyerInvoice, PayInvoiceResult } from '../../types/invoice';
import { formatRwf, qtyWithUnit } from './orderFormat';
import { longDay } from '../invoiceFormat';

// B6.1 – "Pay invoice INV-…" pop-up. The payment is simulated: it only records the invoice as paid.

const METHODS = ['Mobile money (simulated)', 'Bank transfer (simulated)'];

interface PayInvoiceModalProps {
  invoice: BuyerInvoice;
  onPay: (paymentMethod: string) => Promise<PayInvoiceResult>;
  onPaid: (result: PayInvoiceResult) => void;
  onClose: () => void;
}

export const PayInvoiceModal: React.FC<PayInvoiceModalProps> = ({ invoice, onPay, onPaid, onClose }) => {
  const [method, setMethod] = useState(METHODS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePay = async () => {
    setSubmitting(true);
    setError(null);
    try {
      onPaid(await onPay(method));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to record the payment. Please try again.');
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const accepted = `${qtyWithUnit(invoice.qtyAccepted, invoice.unit)}${invoice.cropName ? ` of ${invoice.cropName}` : ''}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-invoice-title"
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
          <div className="w-11 h-11 rounded-full bg-[#EFE9FB] text-[#6B46C1] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h3 id="pay-invoice-title" className="text-xl font-bold text-[#1B2B22]">
              Pay invoice {invoice.invoiceNumber}
            </h3>
            <p className="mt-1 text-sm text-[#637169]">
              {invoice.farmName} · order {invoice.orderNumber} · due {longDay(invoice.dueDate)}
            </p>
          </div>
        </div>

        <dl className="mt-6 text-sm">
          <div className="flex items-center justify-between gap-4 border-b border-[#DDE5DE] pb-3">
            <dt className="text-[#637169]">Accepted quantity</dt>
            <dd className="font-semibold text-[#1B2B22] text-right">
              {accepted}
              {invoice.qtyRejected > 0 && (
                <span className="block text-xs font-normal text-[#637169]">
                  {qtyWithUnit(invoice.qtyRejected, invoice.unit)} rejected – not billed
                </span>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 border-b border-[#DDE5DE] py-3">
            <dt className="text-[#637169]">Amount</dt>
            <dd className="font-semibold text-[#1B2B22]">{formatRwf(invoice.amount)}</dd>
          </div>
        </dl>

        <label htmlFor="payment-method" className="block mt-4 mb-2 text-xs font-semibold text-[#1B2B22]">
          Payment method
        </label>
        <div className="relative">
          <select
            id="payment-method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            disabled={submitting}
            className="w-full appearance-none rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-3 pr-10 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#637169] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        <div className="mt-4 rounded-xl border border-[#C9D9F2] bg-[#EEF3FC] px-4 py-3.5 flex items-start gap-3">
          <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#1B2B22]">Simulated payment</p>
            <p className="mt-0.5 text-xs text-[#637169]">This records the invoice as paid. No money moves in this release.</p>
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
            onClick={handlePay}
            disabled={submitting}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Recording payment…' : `Pay ${formatRwf(invoice.amount)}`}
          </button>
        </div>
      </div>
    </div>
  );
};
