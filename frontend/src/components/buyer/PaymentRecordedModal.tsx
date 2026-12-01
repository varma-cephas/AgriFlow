import React from 'react';
import { CircleCheck, Download, X } from 'lucide-react';
import type { PayInvoiceResult } from '../../types/invoice';

// B6.2 – "Payment recorded" pop-up shown after a simulated payment.

interface PaymentRecordedModalProps {
  result: PayInvoiceResult;
  farmName: string;
  onDownloadReceipt: () => void;
  onClose: () => void;
}

export const PaymentRecordedModal: React.FC<PaymentRecordedModalProps> = ({
  result,
  farmName,
  onDownloadReceipt,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-recorded-title"
      className="relative w-full max-w-[560px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="flex items-start gap-4 pr-8">
        <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
          <CircleCheck className="w-5 h-5" />
        </div>
        <div>
          <h3 id="payment-recorded-title" className="text-xl font-bold text-[#1B2B22]">
            Payment recorded
          </h3>
          <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
            {result.invoiceNumber} is now marked as paid. {farmName} can see the payment on their invoices, and a
            receipt has been added to the invoice.
          </p>
          <p className="mt-2 text-xs text-[#637169]">
            Reference <span className="font-semibold text-[#1B2B22]">{result.paymentReference}</span>
          </p>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onDownloadReceipt}
          className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer"
        >
          <Download className="w-4 h-4" /> Download receipt
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  </div>
);
