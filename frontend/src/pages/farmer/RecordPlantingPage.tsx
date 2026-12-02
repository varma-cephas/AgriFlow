import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, CalendarDays, Info, Sprout } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { listSeedStock } from '../../api/seedStockApi';
import type { SeedStockItem } from '../../api/seedStockApi';
import { recordPlanting } from '../../api/plantingBatchApi';
import type { RecordPlantingPayload, RecordPlantingResult } from '../../api/plantingBatchApi';
import { useAuth } from '../../context/AuthContext';
import { Modal } from './farmerUi';

const draftKey = 'agriflow-planting-draft';
const fieldClass = 'w-full rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2.5 text-sm focus:border-[#1b5e3a] focus:outline-none focus:ring-1 focus:ring-[#1b5e3a]';
type PlantingDraft = { seedStockId: string; quantity: string; plantingDate: string; field: string; area: string; unit: string; grade: string; price: string; minimum: string; open: boolean };
const initialDraft = (): PlantingDraft => ({ seedStockId: '', quantity: '', plantingDate: new Date().toISOString().slice(0, 10), field: '', area: '', unit: 'Crate (25 kg)', grade: 'A', price: '', minimum: '1', open: true });

function readDraft(): PlantingDraft {
  try {
    const stored = sessionStorage.getItem(draftKey);
    return stored ? { ...initialDraft(), ...JSON.parse(stored) as Partial<PlantingDraft> } : initialDraft();
  } catch {
    sessionStorage.removeItem(draftKey);
    return initialDraft();
  }
}

const formatQty = (value: number) => new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
const dateAfter = (date: string, days: number) => {
  if (!date) return '';
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() + days);
  return result.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export function RecordPlantingPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<PlantingDraft>(readDraft);
  const [stocks, setStocks] = useState<SeedStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [insufficient, setInsufficient] = useState<{ message: string; available: number; requested: number; item: SeedStockItem } | null>(null);
  const [success, setSuccess] = useState<RecordPlantingResult | null>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const seed = stocks.find(item => String(item.id) === draft.seedStockId);
  const quantity = Number(draft.quantity);
  const remaining = seed && Number.isFinite(quantity) ? seed.quantity - quantity : null;
  const verified = (profile?.farmerProfile?.verificationStatus ?? user?.verificationStatus) === 'Verified';
  const estimatedYield = Number.isFinite(quantity) && quantity > 0 ? quantity * 30 : 0;
  const expectedDate = seed ? dateAfter(draft.plantingDate, seed.maturityDays) : '';

  useEffect(() => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch { setError('Your browser could not save the planting form. Keep this page open while you review seed stock.'); }
  }, [draft]);

  useEffect(() => {
    const controller = new AbortController();
    if (!user?.userId) { setLoadError('Your account could not be identified. Please sign in again.'); setLoading(false); return; }
    listSeedStock(user.userId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setStocks(result);
      setLoadError('');
      setLoading(false);
      if (!draft.seedStockId && result.length) setDraft(current => ({ ...current, seedStockId: String(result[0].id) }));
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setLoadError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? 'Unable to load seed stock.' : 'Unable to load seed stock.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [user?.userId]);

  function update<K extends keyof PlantingDraft>(key: K, value: PlantingDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.userId || !seed) { setError('Choose a seed stock item before recording planting.'); return; }
    if (!Number.isFinite(quantity) || quantity <= 0 || !draft.plantingDate || Number(draft.price) <= 0 || Number(draft.minimum) <= 0) {
      setError('Enter a planting quantity, date, price and minimum order greater than zero.');
      return;
    }
    const payload: RecordPlantingPayload = {
      seedStockId: seed.id,
      quantityPlanted: quantity,
      plantingDate: draft.plantingDate,
      fieldName: draft.field.trim() || null,
      areaHa: draft.area ? Number(draft.area) : null,
      unit: draft.unit,
      grade: draft.grade,
      pricePerUnit: Number(draft.price),
      minOrderQty: Number(draft.minimum),
      openForReservation: draft.open,
    };
    setSaving(true);
    setError('');
    try {
      const result = await recordPlanting(user.userId, payload);
      sessionStorage.removeItem(draftKey);
      setSuccess(result);
      setSaving(false);
    } catch (failure) {
      if (isAxiosError<{ code?: string; message?: string; availableQuantity?: number; requestedQuantity?: number }>(failure) && failure.response?.status === 409 && failure.response.data?.code === 'INSUFFICIENT_SEED') {
        setInsufficient({
          message: failure.response.data.message ?? `Not enough ${seed.cropName} · ${seed.variety} seed`,
          available: failure.response.data.availableQuantity ?? seed.quantity,
          requested: failure.response.data.requestedQuantity ?? quantity,
          item: seed,
        });
      } else {
        setError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? 'Unable to record planting.' : 'Unable to record planting.');
      }
      setSaving(false);
    }
  }

  return <section className="space-y-5" aria-labelledby="record-planting-title">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-[#52715e]">Growing</p><h1 id="record-planting-title" className="mt-1 text-3xl font-bold tracking-tight text-[#163a28]">Record planting</h1><p className="mt-1 text-sm text-[#526458]">Record a new batch and preview its expected harvest and listing.</p></div>
      <Link to="/farmer/planting-batches" className="rounded-[10px] border border-[#e2e8f0] bg-white px-4 py-2.5 text-sm font-semibold text-[#174b31] hover:bg-[#f5f8f5]">View planting batches</Link>
    </header>
    {loadError && <p role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-3 text-sm text-[#8b2822]">{loadError} <Link to="/farmer/seed-stock" className="font-semibold underline">Open seed stock</Link></p>}
    {!loading && !loadError && stocks.length === 0 && <p role="status" className="rounded-xl border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]">You need seed stock before recording a planting batch. <Link to="/farmer/seed-stock" className="font-semibold underline">Add seed stock</Link>.</p>}
    {error && <p role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-3 text-sm text-[#8b2822]">{error}</p>}

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(19rem,0.8fr)]">
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm sm:p-6">
        <fieldset disabled={saving || loading} className="grid gap-4 sm:grid-cols-2">
          <label htmlFor="planting-seed" className="grid gap-1.5 sm:col-span-2">Seed stock<span className="aw-required">*</span>
            <select id="planting-seed" value={draft.seedStockId} required aria-required="true" aria-invalid={!draft.seedStockId} aria-describedby="planting-seed-help" onChange={event => update('seedStockId', event.target.value)} className={fieldClass}>
              <option value="">Select seed stock</option>{stocks.map(item => <option key={item.id} value={item.id}>{item.cropName} · {item.variety} — {formatQty(item.quantity)} {item.unit}</option>)}
            </select><span id="planting-seed-help" className="text-xs font-normal text-[#526458]">Select the seed item to deduct from your stock.</span>
          </label>
          <label htmlFor="planting-quantity" className="grid gap-1.5">Quantity planted<span className="aw-required">*</span>
            <input ref={quantityRef} id="planting-quantity" type="number" min="0.01" step="0.01" value={draft.quantity} required aria-required="true" aria-invalid={Boolean(draft.quantity) && (!Number.isFinite(quantity) || quantity <= 0 || (remaining !== null && remaining < 0))} aria-describedby="planting-quantity-help" onChange={event => update('quantity', event.target.value)} className={fieldClass} />
            <span id="planting-quantity-help" className="text-xs font-normal text-[#526458]">Must be greater than zero and no more than available seed.</span>
          </label>
          <label htmlFor="planting-date" className="grid gap-1.5">Planting date<span className="aw-required">*</span>
            <input id="planting-date" type="date" value={draft.plantingDate} required aria-required="true" aria-describedby="planting-date-help" onChange={event => update('plantingDate', event.target.value)} className={fieldClass} />
            <span id="planting-date-help" className="text-xs font-normal text-[#526458]">Used to estimate the harvest date.</span>
          </label>
          <label htmlFor="planting-field" className="grid gap-1.5">Field
            <input id="planting-field" value={draft.field} maxLength={60} aria-describedby="planting-field-help" onChange={event => update('field', event.target.value)} className={fieldClass} placeholder="e.g. North field" />
            <span id="planting-field-help" className="text-xs font-normal text-[#526458]">Optional field or plot name.</span>
          </label>
          <label htmlFor="planting-area" className="grid gap-1.5">Area (ha)
            <input id="planting-area" type="number" min="0.01" step="0.01" value={draft.area} aria-describedby="planting-area-help" onChange={event => update('area', event.target.value)} className={fieldClass} />
            <span id="planting-area-help" className="text-xs font-normal text-[#526458]">Optional area in hectares.</span>
          </label>
          <label htmlFor="planting-unit" className="grid gap-1.5">Selling unit<span className="aw-required">*</span>
            <select id="planting-unit" value={draft.unit} required aria-required="true" aria-describedby="planting-unit-help" onChange={event => update('unit', event.target.value)} className={fieldClass}>
              {['Crate (25 kg)', 'Bag (50 kg)', 'kg', 'Tonne'].map(unit => <option key={unit}>{unit}</option>)}
            </select><span id="planting-unit-help" className="text-xs font-normal text-[#526458]">How buyers will order this crop.</span>
          </label>
          <label htmlFor="planting-grade" className="grid gap-1.5">Grade<span className="aw-required">*</span>
            <select id="planting-grade" value={draft.grade} required aria-required="true" aria-describedby="planting-grade-help" onChange={event => update('grade', event.target.value)} className={fieldClass}>
              {['A', 'B', 'C'].map(grade => <option key={grade} value={grade}>Grade {grade}</option>)}
            </select><span id="planting-grade-help" className="text-xs font-normal text-[#526458]">Select the expected crop grade.</span>
          </label>
          <label htmlFor="planting-price" className="grid gap-1.5">Price per unit (RWF)<span className="aw-required">*</span>
            <input id="planting-price" type="number" min="0.01" step="0.01" value={draft.price} required aria-required="true" aria-invalid={Boolean(draft.price) && Number(draft.price) <= 0} aria-describedby="planting-price-help" onChange={event => update('price', event.target.value)} className={fieldClass} />
            <span id="planting-price-help" className="text-xs font-normal text-[#526458]">Must be greater than zero.</span>
          </label>
          <label htmlFor="planting-minimum" className="grid gap-1.5">Minimum order<span className="aw-required">*</span>
            <input id="planting-minimum" type="number" min="0.01" step="0.01" value={draft.minimum} required aria-required="true" aria-invalid={Boolean(draft.minimum) && Number(draft.minimum) <= 0} aria-describedby="planting-minimum-help" onChange={event => update('minimum', event.target.value)} className={fieldClass} />
            <span id="planting-minimum-help" className="text-xs font-normal text-[#526458]">Minimum quantity buyers can reserve.</span>
          </label>
        </fieldset>
        <label htmlFor="planting-open-reservations" className="flex items-start gap-3 rounded-xl border border-[#e2e8f0] p-3">
          <input id="planting-open-reservations" type="checkbox" checked={draft.open} onChange={event => update('open', event.target.checked)} className="mt-1 size-4 accent-[#1b5e3a]" aria-describedby="planting-open-help" />
          <span><span className="block text-sm font-semibold">Open for reservations now</span><span id="planting-open-help" className="block text-xs text-[#526458]">Allow buyers to reserve this listing when it is visible.</span></span>
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Link to="/farmer/planting-batches" className="rounded-[10px] border border-[#e2e8f0] px-4 py-2.5 text-sm font-semibold text-[#174b31]">Cancel</Link>
          <button type="submit" disabled={saving || loading || !seed} className="rounded-[10px] bg-[#1b5e3a] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#174b31] disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Recording…' : 'Record planting'}</button>
        </div>
      </form>

      <aside className="space-y-4 xl:sticky xl:top-5" aria-label="Planting preview">
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#e4f0e7] text-[#174b31]"><Sprout size={19} aria-hidden="true" /></span><div><h2 className="font-semibold text-[#163a28]">Live preview</h2><p className="text-xs text-[#526458]">Updates as you edit the form.</p></div></div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <Preview label="Crop maturity" value={seed ? `${seed.maturityDays} days` : 'Select seed stock'} />
            <Preview label="Expected harvest" value={expectedDate || 'Add planting date'} />
            <Preview label="Estimated yield" value={`${formatQty(estimatedYield)} ${draft.unit}`} />
            <Preview label="Remaining seed" value={remaining === null ? '—' : `${formatQty(remaining)} ${seed?.unit}`} />
          </dl>
          {remaining !== null && remaining < 0 && <p role="alert" className="mt-3 flex gap-2 rounded-lg border border-[#e4b7b2] bg-[#fbeeed] p-3 text-sm text-[#8b2822]"><AlertTriangle size={17} className="shrink-0" aria-hidden="true" />Quantity planted exceeds available seed stock.</p>}
          {remaining !== null && remaining >= 0 && remaining <= 10 && <p role="status" className="mt-3 flex gap-2 rounded-lg border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]"><AlertTriangle size={17} className="shrink-0" aria-hidden="true" />Low stock warning: only {formatQty(remaining)} {seed?.unit} will remain.</p>}
        </section>
        <section className="rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-[#163a28]">Marketplace listing preview</h2>
          <div className="mt-3 rounded-xl border border-[#e2e8f0] bg-[#f5f8f5] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#526458]">{draft.open ? 'Open for reservations' : 'Reservations paused'}</p>
            <p className="mt-2 text-lg font-bold text-[#163a28]">{seed ? `${seed.cropName} · ${seed.variety}` : 'Your crop listing'}</p>
            <p className="mt-1 text-sm text-[#526458]">{draft.field || 'Field not specified'} · Grade {draft.grade} · {draft.unit}</p>
            <p className="mt-3 text-sm font-semibold text-[#174b31]">RWF {draft.price || '—'} / unit</p>
            <p className="mt-1 text-xs text-[#526458]">Estimated quantity: {formatQty(estimatedYield)} {draft.unit}</p>
          </div>
          {!verified && <p className="mt-3 flex gap-2 rounded-lg border border-[#c6d5e8] bg-[#eef4fb] p-3 text-sm text-[#284b73]"><Info size={17} className="mt-0.5 shrink-0" aria-hidden="true" />Your farmer profile is not yet verified. This listing will remain hidden from buyers until your farm is verified.</p>}
        </section>
      </aside>
    </div>

    {insufficient && <Modal title={`Not enough ${insufficient.item.cropName} · ${insufficient.item.variety} seed`} subtitle="Adjust the amount or add more seed before continuing." icon={<AlertTriangle size={21} />} tone="amber" onClose={() => setInsufficient(null)}>
      <p className="rounded-lg border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]">{insufficient.message}. You requested <strong>{formatQty(insufficient.requested)} {insufficient.item.unit}</strong>, but only <strong>{formatQty(insufficient.available)} {insufficient.item.unit}</strong> is available.</p>
      <footer><button type="button" className="aw-button" onClick={() => { setInsufficient(null); setSaving(false); window.setTimeout(() => quantityRef.current?.focus(), 0); }}>Adjust quantity</button><Link className="aw-button aw-primary" to="/farmer/seed-stock" onClick={() => setSaving(false)}>Go to Seed Stock</Link></footer>
    </Modal>}
    {success && <Modal title="Planting recorded" subtitle={`${success.batchCode} · ${success.cropName} · predicted harvest ${success.predictedHarvestDate}`} icon={<CalendarDays size={20} />} onClose={() => { setSuccess(null); navigate('/farmer/planting-batches'); }}>
      <p className="text-sm text-[#526458]">{success.unverifiedFarmNote ?? `Your batch has been recorded. ${formatQty(success.remainingQuantity)} seed remains in stock.`}</p>
      <footer><button type="button" className="aw-button" onClick={() => { setSuccess(null); navigate('/farmer/planting-batches'); }}>View batches</button><button type="button" className="aw-button aw-primary" onClick={() => { setSuccess(null); setDraft({ ...initialDraft(), seedStockId: stocks[0] ? String(stocks[0].id) : '' }); navigate('/farmer/planting-batches/new'); }}>Record another</button></footer>
    </Modal>}
  </section>;
}

function Preview({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-[#f5f8f5] p-3"><dt className="text-xs text-[#526458]">{label}</dt><dd className="mt-1 font-semibold text-[#163a28]">{value}</dd></div>;
}
