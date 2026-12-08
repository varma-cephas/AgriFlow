import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle, CalendarDays, Check, Info, Sprout } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { listSeedStock } from '../../api/seedStockApi';
import type { SeedStockItem } from '../../api/seedStockApi';
import { recordPlanting } from '../../api/plantingBatchApi';
import type { RecordPlantingPayload, RecordPlantingResult } from '../../api/plantingBatchApi';
import { useAuth } from '../../context/AuthContext';
import { toTonnes, unitName } from '../../utils/units';
import { Modal } from './farmerUi';
import { useT } from '../../i18n/LanguageContext';

const draftKey = 'agriflow-planting-draft';
const lowStockLimit = 10;
const sellingUnits = ['Crate (25 kg)', 'Bag (50 kg)', 'kg', 'Tonne'];
const inputClass = 'w-full rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2.5 text-sm text-[#163a28] focus:border-[#1b5e3a] focus:outline-none focus:ring-1 focus:ring-[#1b5e3a] disabled:bg-[#f5f8f5]';
type PlantingDraft = { seedStockId: string; quantity: string; plantingDate: string; field: string; area: string; unit: string; grade: string; price: string; minimum: string; expectedYield: string; open: boolean };
const kigaliToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Kigali' });
const initialDraft = (): PlantingDraft => ({ seedStockId: '', quantity: '', plantingDate: kigaliToday(), field: '', area: '', unit: 'Crate (25 kg)', grade: 'A', price: '', minimum: '1', expectedYield: '', open: true });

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
const formatRwf = (value: number) => new Intl.NumberFormat('en-RW', { maximumFractionDigits: 0 }).format(value);
const dateAfter = (date: string, days: number, locale = 'en-GB') => {
  if (!date) return '';
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() + days);
  return result.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
};

export function RecordPlantingPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const { t, locale } = useT();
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
  const hasQuantity = draft.quantity !== '' && Number.isFinite(quantity) && quantity > 0;
  const remaining = seed && hasQuantity ? seed.quantity - quantity : null;
  const farm = profile?.farmerProfile;
  const verified = (farm?.verificationStatus ?? user?.verificationStatus) === 'Verified';
  const expectedYield = Number(draft.expectedYield);
  const estimatedYield = Number.isFinite(expectedYield) && expectedYield > 0 ? expectedYield : 0;
  const yieldTonnes = estimatedYield > 0 ? toTonnes(draft.unit, estimatedYield) : null;
  const expectedDate = seed ? dateAfter(draft.plantingDate, seed.maturityDays, locale) : '';
  const price = Number(draft.price);
  const minimum = Number(draft.minimum);
  const unitOne = unitName(draft.unit, 1);
  const unitMany = unitName(draft.unit, 2);
  const isTonneUnit = /^(t|tonnes?)$/i.test(draft.unit);

  useEffect(() => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch { setError(t('record.draftFailed')); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save on draft changes only
  }, [draft]);

  useEffect(() => {
    const controller = new AbortController();
    if (!user?.userId) { setLoadError(t('common.signInAgain')); setLoading(false); return; }
    listSeedStock(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setStocks(result);
      setLoadError('');
      setLoading(false);
      if (!draft.seedStockId && result.length) setDraft(current => ({ ...current, seedStockId: String(result[0].id) }));
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setLoadError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? t('record.loadSeedFailed') : t('record.loadSeedFailed'));
      setLoading(false);
    });
    return () => controller.abort();
  }, [user?.userId]);

  function update<K extends keyof PlantingDraft>(key: K, value: PlantingDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.userId || !seed) { setError(t('record.chooseSeed')); return; }
    if (!hasQuantity || !draft.plantingDate || price <= 0 || minimum <= 0) {
      setError(t('record.fillRequired'));
      return;
    }
    if (estimatedYield <= 0) {
      setError(t('record.yieldRequired'));
      return;
    }
    if (draft.plantingDate > kigaliToday()) {
      setError(t('record.futureDate'));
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
      pricePerUnit: price,
      minOrderQty: minimum,
      openForReservation: draft.open,
      expectedYield: estimatedYield,
    };
    setSaving(true);
    setError('');
    try {
      const result = await recordPlanting(payload);
      sessionStorage.removeItem(draftKey);
      setSuccess(result);
      setSaving(false);
    } catch (failure) {
      if (isAxiosError<{ code?: string; message?: string; availableQuantity?: number; requestedQuantity?: number }>(failure) && failure.response?.status === 409 && failure.response.data?.code === 'INSUFFICIENT_SEED') {
        setInsufficient({
          message: failure.response.data.message ?? t('record.notEnoughSeed', { name: `${seed.cropName} · ${seed.variety}` }),
          available: failure.response.data.availableQuantity ?? seed.quantity,
          requested: failure.response.data.requestedQuantity ?? quantity,
          item: seed,
        });
      } else {
        setError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? t('record.saveFailed') : t('record.saveFailed'));
      }
      setSaving(false);
    }
  }

  let quantityHelp = t('record.qtyHelp');
  let quantityTone = 'text-[#526458]';
  if (seed && remaining !== null) {
    if (remaining < 0) {
      quantityHelp = t('record.qtyOnly', { qty: formatQty(seed.quantity), unit: seed.unit });
      quantityTone = 'text-[#b3392f]';
    } else if (remaining <= lowStockLimit) {
      quantityHelp = t('record.qtyLow', { qty: formatQty(remaining), unit: seed.unit, limit: lowStockLimit });
      quantityTone = 'text-[#9a6b12]';
    } else {
      quantityHelp = t('record.qtyLeft', { qty: formatQty(remaining), unit: seed.unit });
    }
  }

  const listingState = t(!verified ? 'record.listing.hidden' : draft.open ? 'record.listing.open' : 'record.listing.closed');
  const disabled = saving || loading;

  return <section className="space-y-6" aria-labelledby="record-planting-title">
    <header className="flex items-start gap-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#e4f0e7] text-[#174b31]" aria-hidden="true"><Sprout size={24} /></span>
      <div>
        <h1 id="record-planting-title" className="text-3xl font-bold tracking-tight text-[#163a28]">{t('record.title')}</h1>
        <p className="mt-1 text-sm text-[#526458]">{t('record.subtitle')}</p>
      </div>
    </header>
    {loadError && <p role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-3 text-sm text-[#8b2822]">{loadError} <Link to="/farmer/seed-stock" className="font-semibold underline">{t('record.openSeed')}</Link></p>}
    {!loading && !loadError && stocks.length === 0 && <p role="status" className="rounded-xl border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]">{t('record.needSeed')} <Link to="/farmer/seed-stock" className="font-semibold underline">{t('record.addSeed')}</Link>.</p>}
    {error && <p role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-3 text-sm text-[#8b2822]">{error}</p>}

    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(20rem,0.85fr)]">
      <form onSubmit={submit} className="space-y-6">
        <Card title={t('record.details')} subtitle={t('record.detailsText')}>
          <fieldset disabled={disabled} className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
            <Field id="planting-seed" label={t('record.seed')} required className="sm:col-span-2">
              <select id="planting-seed" value={draft.seedStockId} required aria-required="true" aria-invalid={!draft.seedStockId} onChange={event => update('seedStockId', event.target.value)} className={inputClass}>
                <option value="">{t('record.selectSeed')}</option>
                {stocks.map(item => <option key={item.id} value={item.id}>{item.cropName} · {item.variety} — {t('record.inStock', { qty: formatQty(item.quantity), unit: item.unit })}</option>)}
              </select>
            </Field>
            <Field id="planting-quantity" label={t('record.quantity')} required help={quantityHelp} helpClass={quantityTone}>
              <Affix suffix={seed?.unit}>
                <input ref={quantityRef} id="planting-quantity" type="number" min="0.01" step="0.01" value={draft.quantity} required aria-required="true" aria-describedby="planting-quantity-help"
                  aria-invalid={draft.quantity !== '' && (!hasQuantity || (remaining !== null && remaining < 0))} onChange={event => update('quantity', event.target.value)} className={`${inputClass} pr-12`} />
              </Affix>
            </Field>
            <Field id="planting-date" label={t('record.date')} required>
              <input id="planting-date" type="date" value={draft.plantingDate} max={kigaliToday()} required aria-required="true" onChange={event => update('plantingDate', event.target.value)} className={inputClass} />
            </Field>
            <Field id="planting-field" label={t('record.field')}>
              <input id="planting-field" value={draft.field} maxLength={60} onChange={event => update('field', event.target.value)} className={inputClass} placeholder={t('record.fieldPlaceholder')} />
            </Field>
            <Field id="planting-area" label={t('record.area')}>
              <Affix suffix="ha">
                <input id="planting-area" type="number" min="0.01" step="0.01" value={draft.area} onChange={event => update('area', event.target.value)} className={`${inputClass} pr-12`} />
              </Affix>
            </Field>
          </fieldset>
        </Card>

        <Card title={t('record.terms')} subtitle={t('record.termsText')}>
          <fieldset disabled={disabled} className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
            <Field id="planting-unit" label={t('record.unit')} required>
              <select id="planting-unit" value={draft.unit} required aria-required="true" onChange={event => update('unit', event.target.value)} className={inputClass}>
                {sellingUnits.map(unit => <option key={unit}>{unit}</option>)}
              </select>
            </Field>
            <Field id="planting-grade" label={t('record.grade')} required>
              <select id="planting-grade" value={draft.grade} required aria-required="true" onChange={event => update('grade', event.target.value)} className={inputClass}>
                {['A', 'B', 'C'].map(grade => <option key={grade} value={grade}>{t('record.gradeOption', { grade })}</option>)}
              </select>
            </Field>
            <Field id="planting-price" label={t('record.price', { unit: unitOne })} required>
              <Affix prefix="RWF">
                <input id="planting-price" type="number" min="0.01" step="0.01" value={draft.price} required aria-required="true" aria-invalid={draft.price !== '' && price <= 0}
                  onChange={event => update('price', event.target.value)} className={`${inputClass} pl-13`} />
              </Affix>
            </Field>
            <Field id="planting-minimum" label={t('record.minimum')} required>
              <Affix suffix={unitMany}>
                <input id="planting-minimum" type="number" min="0.01" step="0.01" value={draft.minimum} required aria-required="true" aria-invalid={draft.minimum !== '' && minimum <= 0}
                  onChange={event => update('minimum', event.target.value)} className={`${inputClass} pr-20`} />
              </Affix>
            </Field>
            <Field id="planting-expected-yield" label={t('record.yield')} required className="sm:col-span-2"
              help={t('record.yieldHelp', { unit: unitMany })}>
              <Affix suffix={unitMany}>
                <input id="planting-expected-yield" type="number" min="0.01" step="0.01" value={draft.expectedYield} required aria-required="true" aria-describedby="planting-expected-yield-help"
                  aria-invalid={draft.expectedYield !== '' && estimatedYield <= 0} onChange={event => update('expectedYield', event.target.value)} className={`${inputClass} pr-20`} placeholder={t('record.yieldPlaceholder')} />
              </Affix>
            </Field>
            <div className="flex items-start gap-3 sm:col-span-2">
              <button type="button" role="switch" id="planting-open-reservations" aria-checked={draft.open} aria-describedby="planting-open-help" onClick={() => update('open', !draft.open)}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b5e3a] ${draft.open ? 'bg-[#1b5e3a]' : 'bg-[#cbd5e1]'}`}>
                <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${draft.open ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
              <label htmlFor="planting-open-reservations" className="cursor-pointer">
                <span className="block text-sm font-semibold text-[#163a28]">{t('record.openNow')}</span>
                <span id="planting-open-help" className="block text-xs text-[#526458]">{t('record.openHelp')}</span>
              </label>
            </div>
          </fieldset>
        </Card>

        <div className="flex flex-wrap justify-end gap-3">
          <Link to="/farmer/planting-batches" className="inline-flex min-h-11 items-center rounded-[10px] border border-[#e2e8f0] bg-white px-5 text-sm font-semibold text-[#163a28] hover:bg-[#f5f8f5]">{t('common.cancel')}</Link>
          <button type="submit" disabled={saving || loading || !seed} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#1b5e3a] px-5 text-sm font-semibold text-white hover:bg-[#174b31] disabled:cursor-not-allowed disabled:opacity-50">
            <Check size={17} aria-hidden="true" />{saving ? t('common.saving') : t('record.save')}
          </button>
        </div>
      </form>

      <aside className="space-y-5 xl:sticky xl:top-5" aria-label={t('record.summaryLabel')}>
        <Card title={t('record.summary')}>
          <dl className="divide-y divide-[#e2e8f0] text-sm">
            <SummaryRow label={t('record.maturity')} value={seed ? t('record.days', { count: seed.maturityDays }) : '—'} />
            <SummaryRow label={t('record.expectedHarvest')} value={expectedDate || '—'} />
            <SummaryRow label={t('record.seedLeft')} value={remaining === null || !seed ? '—'
              : <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${remaining < 0 ? 'bg-[#fbe6e3] text-[#b3392f]' : remaining <= lowStockLimit ? 'bg-[#fcf0d3] text-[#775000]' : 'bg-[#e0f0e6] text-[#175c3e]'}`}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{formatQty(remaining)} {seed.unit}
              </span>} />
            <SummaryRow label={t('record.newBatch')} value={<span className="font-normal text-[#526458]">{t('record.assigned')}</span>} />
            <SummaryRow label={t('record.upcomingListing')} value={listingState} />
          </dl>
        </Card>

        <Card title={t('record.preview')} subtitle={t('record.previewText')}>
          <div className="rounded-xl border border-[#e2e8f0] p-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="aw-red grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold">{(seed?.cropName ?? 'C').charAt(0).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="font-semibold text-[#163a28]">{seed ? `${seed.cropName} ${seed.variety}` : t('record.yourCrop')}</p>
                <p className="text-xs text-[#526458]">{[farm?.farmName, farm?.province ? t('record.provinceName', { name: farm.province }) : null].filter(Boolean).join(' · ') || t('record.yourFarm')}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="aw-badge aw-blue">{t('record.upcoming')}</span>
              <span className="aw-badge bg-[#eef1ef] text-[#334e3f]">{t('record.gradeOption', { grade: draft.grade })}</span>
            </div>
            <p className="mt-3 text-xl font-bold text-[#163a28]">RWF {price > 0 ? formatRwf(price) : '—'} / {unitOne}</p>
            <p className="mt-1 text-xs text-[#526458]">
              ≈ {formatQty(estimatedYield)} {unitName(draft.unit, estimatedYield)}{yieldTonnes !== null && !isTonneUnit ? ` (${formatQty(yieldTonnes)} t)` : ''} · {t('record.previewLine', { min: minimum > 0 ? formatQty(minimum) : '—', date: expectedDate || '—' })}
            </p>
          </div>
        </Card>

        <div className="flex gap-3 rounded-xl border border-[#c6d5e8] bg-[#eef4fb] p-4 text-[#284b73]">
          <Info size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="text-xs">
            <p className="text-sm font-semibold text-[#163a28]">{t('record.whatHappens')}</p>
            <p className="mt-1 text-[#526458]">
              {seed && hasQuantity
                ? t('record.happens.seed', { qty: formatQty(quantity), unit: seed.unit, seed: `${seed.cropName} · ${seed.variety}` })
                : t('record.happens.noSeed')}{' '}
              {t(!verified ? 'record.happens.hidden' : draft.open ? 'record.happens.open' : 'record.happens.closed')}
            </p>
          </div>
        </div>
      </aside>
    </div>

    {insufficient && <Modal title={t('record.notEnoughSeed', { name: `${insufficient.item.cropName} · ${insufficient.item.variety}` })} subtitle={t('record.adjustSubtitle')} icon={<AlertTriangle size={21} />} tone="amber" onClose={() => setInsufficient(null)}>
      <p className="rounded-lg border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]">{insufficient.message}. {t('record.requested', { requested: `${formatQty(insufficient.requested)} ${insufficient.item.unit}`, available: `${formatQty(insufficient.available)} ${insufficient.item.unit}` })}</p>
      <footer><button type="button" className="aw-button" onClick={() => { setInsufficient(null); setSaving(false); window.setTimeout(() => quantityRef.current?.focus(), 0); }}>{t('record.adjust')}</button><Link className="aw-button aw-primary" to="/farmer/seed-stock" onClick={() => setSaving(false)}>{t('record.goSeed')}</Link></footer>
    </Modal>}
    {success && <Modal title={t('record.done')} subtitle={t('record.doneSubtitle', { batch: success.batchCode, crop: success.cropName, date: success.predictedHarvestDate })} icon={<CalendarDays size={20} />} onClose={() => { setSuccess(null); navigate('/farmer/planting-batches'); }}>
      <p className="text-sm text-[#526458]">{success.unverifiedFarmNote ?? t('record.doneText', { batch: success.batchCode, listing: success.listingCode, qty: formatQty(success.remainingQuantity) })}</p>
      <footer><button type="button" className="aw-button" onClick={() => { setSuccess(null); navigate('/farmer/planting-batches'); }}>{t('record.viewBatches')}</button><button type="button" className="aw-button aw-primary" onClick={() => { setSuccess(null); setDraft({ ...initialDraft(), seedStockId: stocks[0] ? String(stocks[0].id) : '' }); navigate('/farmer/planting-batches/new'); }}>{t('record.another')}</button></footer>
    </Modal>}
  </section>;
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <section className="rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm sm:p-6">
    <h2 className="text-base font-semibold text-[#163a28]">{title}</h2>
    {subtitle && <p className="mt-0.5 text-xs text-[#526458]">{subtitle}</p>}
    <div className="mt-4">{children}</div>
  </section>;
}

function Field({ id, label, required = false, help, helpClass = 'text-[#526458]', className = '', children }: {
  id: string; label: string; required?: boolean; help?: string; helpClass?: string; className?: string; children: ReactNode;
}) {
  return <div className={className}>
    <label htmlFor={id} className="block text-sm font-semibold text-[#163a28]">
      {label}{required && <span className="text-[#c0392b]" aria-hidden="true"> *</span>}
    </label>
    <div className="mt-1.5">{children}</div>
    {help && <p id={`${id}-help`} className={`mt-1.5 text-xs ${helpClass}`}>{help}</p>}
  </div>;
}

function Affix({ prefix, suffix, children }: { prefix?: string; suffix?: string | null; children: ReactNode }) {
  return <div className="relative">
    {prefix && <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#7a8a80]">{prefix}</span>}
    {children}
    {suffix && <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-[#7a8a80]">{suffix}</span>}
  </div>;
}

function SummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
    <dt className="text-[#526458]">{label}</dt>
    <dd className="text-right font-semibold text-[#163a28]">{value}</dd>
  </div>;
}
