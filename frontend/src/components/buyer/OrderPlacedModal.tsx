import React from 'react';
import { CircleCheck, X } from 'lucide-react';
import type { PlaceOrderResponse } from '../../types/listing';

// "Order AF-… placed" pop-up, shown after POST /api/orders succeeds

interface OrderPlacedModalProps {
  order: PlaceOrderResponse;
  grade: string;
  farmName: string;
  deliveryAddress: string;
  onBackToMarketplace: () => void;
  onViewOrder: () => void;
  onClose: () => void;
}

function plural(unit: string, qty: number): string {
  return qty === 1 || unit.endsWith('s') ? unit : `${unit}s`;
}

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const OrderPlacedModal: React.FC<OrderPlacedModalProps> = ({
  order,
  grade,
  farmName,
  deliveryAddress,
  onBackToMarketplace,
  onViewOrder,
  onClose,
}) => {
  const rows: [string, string][] = [
    ['Item', `${order.crop} · Grade ${grade}`],
    ['Quantity', `${order.quantity} ${plural(order.unit, order.quantity)}`],
    ['Delivery', `${formatDate(order.deliveryDate)} · ${deliveryAddress}`],
    ['Estimated total', `RWF ${Math.round(order.totalAmount).toLocaleString('en-US')}`],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-placed-title"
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
            <h3 id="order-placed-title" className="text-xl font-bold text-[#1B2B22]">
              Order {order.orderNumber} placed
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {farmName} has 2 days to confirm. We'll notify you when it's confirmed and when it's dispatched.
            </p>
          </div>
        </div>

        <dl className="mt-5">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-[#DDE5DE] py-3.5 text-sm">
              <dt className="text-[#637169]">{label}</dt>
              <dd className="font-semibold text-[#1B2B22] text-right">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onBackToMarketplace}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer"
          >
            Back to marketplace
          </button>
          <button
            type="button"
            onClick={onViewOrder}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer"
          >
            View order
          </button>
        </div>
      </div>
    </div>
  );
};
