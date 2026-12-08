import React from 'react';
import { Clock, X } from 'lucide-react';
import type { Payment } from '../../types/invoice';
import { PAYMENT_METHOD_LABELS } from '../../types/invoice';
import { formatRwf } from './orderFormat';

// B6.2 – shown after the buyer reports a payment. It waits for an admin to confirm it.

interface PaymentRecordedModalProps {
  payment: Payment;
  invoiceNumber: string;
  farmName: string;
  onClose: () => void;
}

export const PaymentRecordedModal: React.FC<PaymentRecordedModalProps> = ({
  payment,
  invoiceNumber,
  farmName,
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
        <div className="w-11 h-11 rounded-full bg-[#FFF4DD] text-[#9A6A00] flex items-center justify-center shrink-0">
          <Clock className="w-5 h-5" />
        </div>
        <div>
          <h3 id="payment-recorded-title" className="text-xl font-bold text-[#1B2B22]">
            Payment sent for confirmation
          </h3>
          <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
            AgriFlow will check your {PAYMENT_METHOD_LABELS[payment.method].toLowerCase()} payment of{' '}
            {formatRwf(payment.amount)} for {invoiceNumber}. {farmName} has been told. You will get a notification and
            a receipt once it is confirmed.
          </p>
          <p className="mt-2 text-xs text-[#637169]">
            Reference <span className="font-semibold text-[#1B2B22]">{payment.reference}</span>
          </p>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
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
