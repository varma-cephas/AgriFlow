import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Sprout, X } from 'lucide-react';
import { isAxiosError } from 'axios';
import {
  getHarvestPreview,
  recordHarvest,
  type HarvestPreview,
  type HarvestReservationPreview,
} from '../../api/harvestApi';

interface RecordHarvestModalProps {
  batch: {
    batchId: number;
    batchCode: string;
    crop: string | null;
    variety: string | null;
    grade: string | null;
    fieldName: string | null;
    plantingDate?: string;
    listingCode?: string;
  };
  userId: number;
  farmerId?: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const sellingUnits = ['Crate (25 kg)', 'kg', 'Bag (50 kg)', 'Tonne'];
const grades = ['Grade A', 'Grade B', 'Grade C'];

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
}

function shortDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value.slice(0, 10) + 'T12:00:00');
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function ResultPill({ reservation }: { reservation: HarvestReservationPreview }) {
  if (reservation.outcome === 'Filled') {
    return <span className="inline-flex rounded-full bg-[#e3f1e7] px-2.5 py-1 text-xs font-semibold text-[#1e6b45]">
      • Filled · {formatNumber(reservation.allocated)}
    </span>;
  }
  if (reservation.outcome === 'Partly') {
    return <span className="inline-flex rounded-full bg-[#fff3d6] px-2.5 py-1 text-xs font-semibold text-[#9a6b12]">
      • Partly · {formatNumber(reservation.allocated)} of {formatNumber(reservation.reservedQty)}
    </span>;
  }
  return <span className="inline-flex rounded-full bg-[#fbe6e3] px-2.5 py-1 text-xs font-semibold text-[#b3392f]">
    • Cancelled · Shortfall
  </span>;
}

export function RecordHarvestModal({ batch, userId, farmerId, onClose, onSuccess }: RecordHarvestModalProps) {
  const [actualYield, setActualYield] = useState('');
  const [yieldUnit, setYieldUnit] = useState('Crate (25 kg)');
  const [harvestDate, setHarvestDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [grade, setGrade] = useState(batch.grade ? `Grade ${batch.grade}` : 'Grade A');
  const [preview, setPreview] = useState<HarvestPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const value = Number(actualYield);
    if (!Number.isFinite(value) || value < 0) {
      setPreview(null);
      return;
    }

    const controller = new AbortController();
    setLoadingPreview(true);
    getHarvestPreview(batch.batchId, value, userId, farmerId, yieldUnit)
      .then(setPreview)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setPreview(null);
          setError(isAxiosError(err) ? err.response?.data?.message || 'Unable to preview harvest.' : 'Unable to preview harvest.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingPreview(false); });

    return () => controller.abort();
  }, [actualYield, batch.batchId, farmerId, userId, yieldUnit]);

  const numericYield = useMemo(() => Number(actualYield), [actualYield]);
  const validYield = Number.isFinite(numericYield) && numericYield > 0;

  async function handleSubmit() {
    if (!validYield || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await recordHarvest(batch.batchId, userId, farmerId, {
        actualYield: numericYield,
        yieldUnit,
        harvestDate,
        grade,
      });
      onSuccess(result.message);
      onClose();
    } catch (err: unknown) {
      setError(isAxiosError(err) ? err.response?.data?.message || 'Unable to record harvest.' : 'Unable to record harvest.');
      setSubmitting(false);
    }
  }

  const titleCrop = batch.crop ?? 'Crop';
  const titleVariety = batch.variety ? ` ${batch.variety}` : '';
  const subtitle = `${batch.fieldName ?? 'Field'} · planted ${batch.plantingDate ? shortDate(batch.plantingDate) : '—'} · listing ${batch.listingCode ?? '—'}`;

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f3323]/50 p-4">
    <div role="dialog" aria-modal="true" aria-labelledby="record-harvest-title"
      className="relative max-h-[92vh] w-full max-w-[820px] overflow-y-auto rounded-2xl bg-white shadow-xl">
      <header className="flex items-start justify-between border-b border-[#dde5de] px-7 py-6">
        <div className="flex items-start gap-4 pr-8">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#e3f1e7] text-[#1e6b45]"><Sprout size={23} /></span>
          <div>
            <h2 id="record-harvest-title" className="text-xl font-bold">Record harvest · {batch.batchCode} {titleCrop}{titleVariety}</h2>
            <p className="mt-1 text-sm text-[#637169]">{subtitle}</p>
          </div>
        </div>
        <button type="button" aria-label="Close" disabled={submitting} onClick={onClose}
          className="rounded-md p-1 text-[#637169] hover:bg-[#f5f8f5] disabled:opacity-50"><X size={20} /></button>
      </header>

      <div className="px-7 py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            Actual yield *
            <input type="number" min="0" step="0.01" value={actualYield} onChange={event => setActualYield(event.target.value)}
              className="mt-2 w-full rounded-[10px] border-2 border-[#1e6b45] px-3 py-3 outline-none" placeholder="e.g. 104" />
            <span className="mt-1.5 block text-xs font-normal text-[#637169]">
              = {formatNumber(validYield ? numericYield : 0)} {yieldUnit.toLowerCase()} · must be greater than 0
            </span>
          </label>

          <label className="text-sm font-semibold">
            Harvest date *
            <input type="date" value={harvestDate} onChange={event => setHarvestDate(event.target.value)}
              className="mt-2 w-full rounded-[10px] border border-[#dde5de] px-3 py-3 outline-none focus:border-[#1e6b45]" />
          </label>

          <label className="text-sm font-semibold">
            Selling unit
            <span className="relative mt-2 block">
              <select value={yieldUnit} onChange={event => setYieldUnit(event.target.value)}
                className="w-full appearance-none rounded-[10px] border border-[#dde5de] bg-white px-3 py-3 pr-10 outline-none focus:border-[#1e6b45]">
                {sellingUnits.map(unit => <option key={unit}>{unit}</option>)}
              </select>
              <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#637169]" />
            </span>
          </label>

          <label className="text-sm font-semibold">
            Grade
            <span className="relative mt-2 block">
              <select value={grade} onChange={event => setGrade(event.target.value)}
                className="w-full appearance-none rounded-[10px] border border-[#dde5de] bg-white px-3 py-3 pr-10 outline-none focus:border-[#1e6b45]">
                {grades.map(value => <option key={value}>{value}</option>)}
              </select>
              <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#637169]" />
            </span>
          </label>
        </div>

        <section className="mt-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#637169]">Reservations on this harvest</h3>
          {loadingPreview ? <p className="mt-3 text-sm text-[#637169]">Loading live preview…</p> : preview?.reservations.length === 0
            ? <p className="mt-3 rounded-[10px] border border-[#dde5de] p-4 text-sm text-[#637169]">No reserved orders for this harvest.</p>
            : <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead><tr className="text-[11px] uppercase text-[#637169]">
                  <th className="pb-2">Buyer</th><th className="pb-2">Reserved on</th><th className="pb-2">Reserved</th><th className="pb-2">Result</th>
                </tr></thead>
                <tbody>{preview?.reservations.map(reservation => <tr key={reservation.orderItemId} className="border-t border-[#e6ece7]">
                  <td className="py-3"><div className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-full bg-[#e4edfb] text-xs font-bold text-[#2558a8]">
                      {reservation.buyerName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
                    </span>
                    <div><p className="font-semibold">{reservation.buyerName}</p><p className="text-xs text-[#637169]">{reservation.city}</p></div>
                  </div></td>
                  <td>{shortDate(reservation.reservedAt)}</td>
                  <td>{formatNumber(reservation.reservedQty)} crates</td>
                  <td><ResultPill reservation={reservation} /></td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>

        {preview && validYield && <div className={`mt-5 flex gap-3 rounded-xl border px-4 py-4 ${preview.totalShortfall > 0 ? 'border-[#edcf93] bg-[#fef6e7] text-[#7a5a16]' : 'border-[#b9d4c2] bg-[#eef8f1] text-[#1e6b45]'}`}>
          {preview.totalShortfall > 0 && <AlertTriangle size={20} className="shrink-0" />}
          <div>
            <p className="font-semibold">{formatNumber(numericYield)} harvested against {formatNumber(preview.totalReserved)} reserved</p>
            <p className="mt-1 text-sm">{preview.warningMessage}</p>
          </div>
        </div>}

        {error && <p role="alert" className="mt-4 rounded-[10px] bg-[#fbe6e3] px-4 py-3 text-sm text-[#b3392f]">{error}</p>}
      </div>

      <footer className="flex justify-end gap-2.5 border-t border-[#dde5de] px-7 py-5">
        <button type="button" onClick={onClose} disabled={submitting}
          className="rounded-[10px] border border-[#dde5de] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Cancel</button>
        <button type="button" onClick={handleSubmit} disabled={!validYield || submitting}
          className="rounded-[10px] bg-[#1b5e3a] px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? 'Recording…' : 'Confirm harvest'}
        </button>
      </footer>
    </div>
  </div>;
}
