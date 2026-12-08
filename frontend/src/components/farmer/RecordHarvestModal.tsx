import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Sprout } from 'lucide-react';
import { isAxiosError } from 'axios';
import {
  getHarvestPreview,
  recordHarvest,
  type HarvestPreview,
  type HarvestReservationPreview,
} from '../../api/harvestApi';
import { Modal } from '../../pages/farmer/farmerUi';
import { toTonnes, unitDescription, unitName } from '../../utils/units';
import { useT } from '../../i18n/LanguageContext';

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
    unit?: string | null;
  };
  farmerId?: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const grades = ['Grade A', 'Grade B', 'Grade C'];

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format(value);
}

function shortDate(value: string | null | undefined, locale = 'en-GB') {
  if (!value) return '—';
  const date = new Date(value.slice(0, 10) + 'T12:00:00');
  return date.toLocaleDateString(locale, { day: '2-digit', month: 'short' });
}

function ResultPill({ reservation }: { reservation: HarvestReservationPreview }) {
  const { t } = useT();
  if (reservation.outcome === 'Filled') {
  return <span className="inline-flex rounded-full bg-[#e3f1e7] px-2.5 py-1 text-xs font-semibold text-[#174b31]">
      {t('harvest.filled', { qty: formatNumber(reservation.allocated) })}
    </span>;
  }
  if (reservation.outcome === 'Partly') {
    return <span className="inline-flex rounded-full bg-[#fff3d6] px-2.5 py-1 text-xs font-semibold text-[#9a6b12]">
      {t('harvest.partly', { qty: formatNumber(reservation.allocated), reserved: formatNumber(reservation.reservedQty) })}
    </span>;
  }
  return <span className="inline-flex rounded-full bg-[#fbe6e3] px-2.5 py-1 text-xs font-semibold text-[#b3392f]">
    {t('harvest.cancelled')}
  </span>;
}

export function RecordHarvestModal({ batch, farmerId, onClose, onSuccess }: RecordHarvestModalProps) {
  const { t, locale } = useT();
  const [actualYield, setActualYield] = useState('');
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
    getHarvestPreview(batch.batchId, value, farmerId)
      .then(result => { if (!controller.signal.aborted) setPreview(result); })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setPreview(null);
          setError(isAxiosError(err) ? err.response?.data?.message || t('harvest.previewFailed') : t('harvest.previewFailed'));
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingPreview(false); });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch on input changes, not language
  }, [actualYield, batch.batchId, farmerId]);

  const numericYield = useMemo(() => Number(actualYield), [actualYield]);
  const validYield = Number.isFinite(numericYield) && numericYield > 0;
  // Yield is always recorded in the listing's selling unit (reservations use the same unit).
  const unit = preview?.listingUnit || batch.unit || '';
  const yieldTonnes = validYield ? toTonnes(unit, numericYield) : null;

  async function handleSubmit() {
    if (!validYield || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await recordHarvest(batch.batchId, farmerId, {
        actualYield: numericYield,
        yieldUnit: unit,
        harvestDate,
        grade,
      });
      onSuccess(result.message);
      onClose();
    } catch (err: unknown) {
      setError(isAxiosError(err) ? err.response?.data?.message || t('harvest.saveFailed') : t('harvest.saveFailed'));
      setSubmitting(false);
    }
  }

  const titleCrop = batch.crop ?? t('harvest.crop');
  const titleVariety = batch.variety ? ` ${batch.variety}` : '';
  const subtitle = t('harvest.subtitle', {
    field: batch.fieldName ?? t('harvest.field'),
    date: batch.plantingDate ? shortDate(batch.plantingDate, locale) : '—',
    listing: batch.listingCode ?? '—',
  });

  return <Modal title={t('harvest.title', { batch: batch.batchCode, crop: `${titleCrop}${titleVariety}` })} subtitle={subtitle}
    icon={<Sprout size={23} />} wide className="rh-modal" onClose={() => { if (!submitting) onClose(); }}>
      <div className="px-1 py-2">
        <div className="grid gap-5 sm:grid-cols-2">
          <label htmlFor="harvest-actual-yield" className="text-sm font-semibold">
            {t('harvest.actual')}
            <input id="harvest-actual-yield" type="number" min="0" step="0.01" value={actualYield} required aria-required="true"
              aria-invalid={Boolean(actualYield) && !validYield} aria-describedby="harvest-yield-help" onChange={event => setActualYield(event.target.value)}
              className="mt-2 w-full rounded-[10px] border-2 border-[#1b5e3a] px-3 py-3 outline-none" placeholder={t('harvest.actualPlaceholder')} />
            <span id="harvest-yield-help" className="mt-1.5 block text-xs font-normal text-[#637169]">
              {unit ? `= ${formatNumber(validYield ? numericYield : 0)} ${unitDescription(unit, numericYield)}` : t('harvest.inListingUnit')}{yieldTonnes !== null && !/^(t|tonnes?)$/i.test(unit) ? ` (≈ ${formatNumber(yieldTonnes)} t)` : ''}{t('harvest.mustBePositive')}
            </span>
          </label>

          <label htmlFor="harvest-date" className="text-sm font-semibold">
            {t('harvest.date')}
            <input id="harvest-date" type="date" value={harvestDate} min={batch.plantingDate?.slice(0, 10)} max={new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Kigali' })} required aria-required="true" aria-describedby="harvest-date-help"
              onChange={event => setHarvestDate(event.target.value)}
              className="mt-2 w-full rounded-[10px] border border-[#e2e8f0] px-3 py-3 outline-none focus:border-[#1b5e3a]" />
            <span id="harvest-date-help" className="sr-only">{t('harvest.dateHelp')}</span>
          </label>

          <label htmlFor="harvest-unit" className="text-sm font-semibold">
            {t('harvest.unit')}
            <input id="harvest-unit" type="text" value={unit || '—'} readOnly aria-readonly="true" aria-describedby="harvest-unit-help"
              className="mt-2 w-full rounded-[10px] border border-[#e2e8f0] bg-[#f5f8f5] px-3 py-3 text-[#163a28] outline-none" />
            <span id="harvest-unit-help" className="mt-1.5 block text-xs font-normal text-[#637169]">{t('harvest.unitHelp')}</span>
          </label>

          <label htmlFor="harvest-grade" className="text-sm font-semibold">
            {t('harvest.grade')}
            <span className="relative mt-2 block">
              <select id="harvest-grade" value={grade} onChange={event => setGrade(event.target.value)}
                className="w-full appearance-none rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-3 pr-10 outline-none focus:border-[#1b5e3a]">
                {grades.map(value => <option key={value} value={value}>{t('record.gradeOption', { grade: value.slice(-1) })}</option>)}
              </select>
              <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#637169]" />
            </span>
          </label>
        </div>

        <section className="mt-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#637169]">{t('harvest.reservations')}</h3>
          {loadingPreview ? <p className="mt-3 text-sm text-[#637169]">{t('harvest.loadingPreview')}</p> : preview?.reservations.length === 0
            ? <p className="mt-3 rounded-[10px] border border-[#e2e8f0] p-4 text-sm text-[#637169]">{t('harvest.noReservations')}</p>
            : <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead><tr className="text-[11px] uppercase text-[#637169]">
                  <th scope="col" className="pb-2">{t('harvest.col.buyer')}</th><th scope="col" className="pb-2">{t('harvest.col.reservedOn')}</th><th scope="col" className="pb-2">{t('harvest.col.reserved')}</th><th scope="col" className="pb-2">{t('harvest.col.result')}</th>
                </tr></thead>
                <tbody>{preview?.reservations.map(reservation => <tr key={reservation.orderItemId} className="border-t border-[#e6ece7]">
                  <td className="py-3"><div className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-full bg-[#e4edfb] text-xs font-bold text-[#2558a8]">
                      {reservation.buyerName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
                    </span>
                    <div><p className="font-semibold">{reservation.buyerName}</p><p className="text-xs text-[#637169]">{reservation.city}</p></div>
                  </div></td>
                  <td>{shortDate(reservation.reservedAt, locale)}</td>
                  <td>{formatNumber(reservation.reservedQty)} {unitName(unit, reservation.reservedQty)}</td>
                  <td><ResultPill reservation={reservation} /></td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>

        {preview && validYield && <div aria-live="polite" className={`mt-5 flex gap-3 rounded-xl border px-4 py-4 ${preview.totalShortfall > 0 ? 'border-[#edcf93] bg-[#fef6e7] text-[#624a14]' : 'border-[#b9d4c2] bg-[#eef8f1] text-[#174b31]'}`}>
          {preview.totalShortfall > 0 && <AlertTriangle size={20} className="shrink-0" />}
          <div>
            <p className="font-semibold">{t('harvest.against', { qty: `${formatNumber(numericYield)} ${unitName(unit, numericYield)}`, reserved: formatNumber(preview.totalReserved) })}</p>
            <p className="mt-1 text-sm">{preview.warningMessage}</p>
          </div>
        </div>}

        {error && <p role="alert" className="mt-4 rounded-[10px] bg-[#fbe6e3] px-4 py-3 text-sm text-[#b3392f]">{error}</p>}
      </div>

      <footer className="flex justify-end gap-2.5 border-t border-[#e2e8f0] px-1 pt-5">
        <button type="button" onClick={onClose} disabled={submitting}
          className="rounded-[10px] border border-[#e2e8f0] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{t('common.cancel')}</button>
        <button type="button" onClick={handleSubmit} disabled={!validYield || submitting}
          className="rounded-[10px] bg-[#1b5e3a] px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? t('harvest.recording') : t('harvest.confirm')}
        </button>
      </footer>
  </Modal>;
}
