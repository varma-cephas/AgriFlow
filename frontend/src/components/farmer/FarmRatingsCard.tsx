import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Flag, Star } from 'lucide-react';
import { ratingsApi } from '../../api/ratingsApi';
import type { FarmRatingItem, FarmRatings } from '../../types/rating';
import { Stars } from '../Stars';
import { useT } from '../../i18n/LanguageContext';

// The farm's ratings from buyers, with a way to report an unfair comment
export function FarmRatingsCard({ farmerId, className }: { farmerId?: number; className: string }) {
  const { t, locale } = useT();
  const [data, setData] = useState<FarmRatings | null>(null);
  const [reporting, setReporting] = useState<FarmRatingItem | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    ratingsApi.getForFarm(farmerId, controller.signal).then(setData).catch(() => undefined);
    return () => controller.abort();
  }, [farmerId]);

  if (!data) return null;
  const day = (iso: string) =>
    new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

  return (
    <section className={className + ' p-6'}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><Star size={16} className="text-[#E0A526]" /> {t('ratings.title')}</h2>
          <p className="mt-0.5 text-xs text-[#526458]">
            {data.shownToBuyers ? t('ratings.shown') : t('ratings.notShown', { count: data.minRatingsToShow })}
          </p>
        </div>
        {data.average != null && (
          <div className="text-right">
            <p className="text-2xl font-bold">{data.average.toFixed(1)}</p>
            <Stars value={data.average} />
            <p className="text-xs text-[#526458]">{t(data.count === 1 ? 'ratings.count.one' : 'ratings.count.other', { count: data.count })}</p>
          </div>
        )}
      </header>

      {data.items.length === 0 ? (
        <p className="mt-4 text-sm text-[#526458]">{t('ratings.empty')}</p>
      ) : (
        <ul className="mt-4 divide-y divide-[#eef2ee]">
          {data.items.slice(0, 8).map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Stars value={r.stars} size={12} />
                  <span className="text-xs text-[#526458]">{r.buyer} · {r.orderNumber} · {day(r.createdAt)}</span>
                </span>
                {r.comment && !r.reportStatus && (
                  <button type="button" onClick={() => setReporting(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#637169] hover:text-[#b3392f] cursor-pointer">
                    <Flag size={12} /> {t('ratings.report')}
                  </button>
                )}
              </div>
              {r.comment && <p className={`mt-1 text-sm ${r.commentHidden ? 'text-[#8a968e] line-through' : ''}`}>“{r.comment}”</p>}
              {r.reportStatus === 'Open' && <p className="mt-1 text-xs text-[#9a6b12]">{t('ratings.reported')}</p>}
              {r.reportStatus === 'Hidden' && <p className="mt-1 text-xs text-[#1e6b45]">{t('ratings.hidden')}</p>}
              {r.reportStatus === 'Kept' && <p className="mt-1 text-xs text-[#526458]">{t('ratings.kept', { note: r.reviewNote ?? '—' })}</p>}
            </li>
          ))}
        </ul>
      )}

      {reporting && (
        <ReportModal
          rating={reporting}
          farmerId={farmerId}
          onClose={() => setReporting(null)}
          onReported={(next) => {
            setData((d) => (d ? { ...d, items: d.items.map((i) => (i.id === next.id ? next : i)) } : d));
            setReporting(null);
          }}
        />
      )}
    </section>
  );
}

function ReportModal({ rating, farmerId, onClose, onReported }: {
  rating: FarmRatingItem;
  farmerId?: number;
  onClose: () => void;
  onReported: (r: FarmRatingItem) => void;
}) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return setError(t('ratings.explain'));
    setBusy(true);
    setError(null);
    try {
      onReported(await ratingsApi.report(rating.id, reason.trim(), farmerId));
    } catch (err: any) {
      setError(err?.response?.data?.message || t('ratings.reportFailed'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <form onSubmit={submit} noValidate role="dialog" aria-modal="true" aria-labelledby="report-rating-title"
        className="w-full max-w-[460px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]">
        <h3 id="report-rating-title" className="text-lg font-bold text-[#1B2B22]">{t('ratings.reportTitle')}</h3>
        <p className="mt-1 text-sm text-[#637169]">{t('ratings.reportText')}</p>
        <blockquote className="mt-3 rounded-lg bg-[#F5F8F5] p-3 text-sm">“{rating.comment}”</blockquote>
        <label className="mt-4 block text-xs font-semibold text-[#1B2B22]">
          {t('ratings.why')}
          <textarea value={reason} maxLength={300} rows={3} onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-[10px] border border-[#DDE5DE] px-3 py-2 text-sm font-normal focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]" />
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-[#B3392F]">{error}</p>}
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} disabled={busy}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] cursor-pointer">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={busy}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer disabled:opacity-60">
            {busy ? t('dispute.sending') : t('ratings.send')}
          </button>
        </div>
      </form>
    </div>
  );
}
