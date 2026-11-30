import { useState } from 'react';
import { Info, Sprout, X } from 'lucide-react';
import type { MarketplaceListing } from '../../types/marketplace';
import { reserveSupply } from '../../api/marketplaceApi';

interface Props {
  listing: MarketplaceListing;
  deliverTo: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

const rwf = (n: number) => `RWF ${n.toLocaleString('en-US')}`;

export default function ReserveModal({ listing, deliverTo, onClose, onDone }: Props) {
  const [qty, setQty] = useState(String(listing.minOrderQty));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const n = Number(qty);
  const tooLow = !n || n < listing.minOrderQty;
  const tooHigh = n > listing.availableQty;
  const invalid = tooLow || tooHigh;

  const submit = async () => {
    if (invalid || busy) return;
    setBusy(true);
    setError('');
    try {
      await reserveSupply(listing.id, n);
      onDone(`Reserved ${n} ${listing.unit}s of ${listing.crop}.`);
    } catch (e: any) {
      setError(e?.response?.data?.message ?? 'Could not reserve. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-[560px] rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-agri-50 text-agri-700">
            <Sprout size={18} />
          </div>
          <div className="flex-1">
            <h2 className="text-base font-semibold text-gray-900">Reserve {listing.crop}</h2>
            <p className="text-xs text-gray-500">
              {listing.farmName} · Grade {listing.grade} · expected harvest ≈{' '}
              {new Date(listing.harvestDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700"><X size={16} /></button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div>
            <label className="text-[11px] font-medium text-gray-600">Quantity to reserve *</label>
            <div className="mt-1 flex items-center rounded-lg border-2 border-agri-700 px-3 py-2">
              <input
                type="number"
                min={listing.minOrderQty}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full text-sm outline-none"
              />
              <span className="text-xs text-gray-500">{listing.unit}s</span>
            </div>
            <p className={`mt-1 text-[11px] ${invalid ? 'text-red-600' : 'text-gray-500'}`}>
              Minimum {listing.minOrderQty} · about {listing.availableQty} {listing.unit}s left to reserve
            </p>
          </div>
          <div>
            <label className="text-[11px] font-medium text-gray-600">Deliver to</label>
            <select disabled className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
              <option>{deliverTo}</option>
            </select>
          </div>
        </div>

        <div className="mt-5 space-y-3 text-sm">
          <div className="flex justify-between border-b border-gray-100 pb-3">
            <span className="text-xs text-gray-500">Price</span>
            <span className="text-xs font-semibold">{rwf(listing.pricePerUnit)} per {listing.unit}</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 pb-3">
            <span className="text-xs text-gray-500">Estimated value</span>
            <span className="text-xs font-semibold">{rwf((n || 0) * listing.pricePerUnit)}</span>
          </div>
        </div>

        <div className="mt-4 flex gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">
          <Info size={14} className="mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold">Reservations are filled oldest first</p>
            <p className="text-[11px] text-blue-800/80">
              If the harvest is short you may receive less. You only pay for what is delivered and accepted.
            </p>
          </div>
        </div>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-medium">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={invalid || busy}
            className="rounded-lg bg-agri-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Reserving…' : `Reserve ${n || 0} ${listing.unit}s`}
          </button>
        </div>
      </div>
    </div>
  );
}