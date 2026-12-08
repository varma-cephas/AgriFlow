import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, CircleCheck, Package, Plus, Sprout, Truck, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { dashboardError, getFarmerDashboard } from '../../api/farmerDashboardApi';
import type { FarmDashboardData } from '../../api/farmerDashboardApi';
import { useAuth } from '../../context/AuthContext';
import { RecordHarvestModal } from '../../components/farmer/RecordHarvestModal';
import { FarmRatingsCard } from '../../components/farmer/FarmRatingsCard';
import { ToastContainer, type ToastType } from '../../components/Toast';
import { useT } from '../../i18n/LanguageContext';

const numbers = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const fmt = (value: number) => numbers.format(value);
const compactMoney = (value: number) => 'RWF ' + new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const tonnes = (value: number) => value.toFixed(1) + ' t';
const plural = (unit: string, value: number) => value === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : unit + 's';
const shortDate = (value: string) => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const longDate = (value: string) => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const card = 'min-w-0 rounded-2xl border border-[#e2e8f0] bg-white shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const tones = {
  green: 'bg-[#e3f1e7] text-[#174b31]',
  blue: 'bg-[#e4edfb] text-[#2558a8]',
  amber: 'bg-[#fff3d6] text-[#9a6b12]',
  purple: 'bg-[#efe9fb] text-[#6b46c1]',
  red: 'bg-[#fbe6e3] text-[#b3392f]',
};
type Tone = keyof typeof tones;
const avatarTones: Tone[] = ['red', 'green', 'amber'];

type DashboardResponse =
  | { farmerId?: number; attempt: number; data: FarmDashboardData }
  | { farmerId?: number; attempt: number; error: string };

export function FarmerDashboard({ farmerId }: { farmerId?: number }) {
  const { user } = useAuth();
  const { t, locale } = useT();
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<DashboardResponse>();
  const [selectedBatch, setSelectedBatch] = useState<DashboardResponse extends never ? never : FarmDashboardData['upcomingHarvests'][number] | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: ToastType }>>([]);
  const [now] = useState(() => new Date());
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Africa/Kigali' });
  useEffect(() => {
    const controller = new AbortController();
    getFarmerDashboard(farmerId, controller.signal).then(
      data => { if (!controller.signal.aborted) setResponse({ farmerId, attempt, data }); },
      error => { if (!controller.signal.aborted) setResponse({ farmerId, attempt, error: dashboardError(error) }); },
    );
    return () => controller.abort();
  }, [farmerId, attempt]);

  const current = response && response.farmerId === farmerId && response.attempt === attempt ? response : undefined;
  if (!current) return <p className={card + ' p-5 text-sm text-[#637169]'} role="status">{t('dash.loading')}</p>;
  if ('error' in current) return <div className={card + ' p-5'}>
    <p role="alert" className="text-sm text-[#b3392f]">{current.error}</p>
    <button type="button" className="mt-3 rounded-[10px] border border-[#e2e8f0] px-3 py-2 text-sm font-semibold" onClick={() => setAttempt(value => value + 1)}>{t('common.retry')}</button>
  </div>;

  const { farmer, kpis, needsAttention, supplyPipeline, upcomingHarvests } = current.data;
  const hour = now.getHours();
  const greeting = t(hour < 12 ? 'dash.morning' : hour < 17 ? 'dash.afternoon' : 'dash.evening');
  const eyebrow = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const location = [farmer.farm, [farmer.district, farmer.province && t('dash.province', { name: farmer.province })].filter(Boolean).join(', ')];
  if (farmer.fieldCount > 0) location.push(t(farmer.fieldCount === 1 ? 'dash.field.one' : 'dash.field.other', { count: farmer.fieldCount }));
  const waiting = needsAttention.ordersToConfirm;

  const addToast = (message: string, type: ToastType = 'success') => {
    setToasts(items => [...items, { id: crypto.randomUUID(), message, type }]);
  };

  return <>
  <section className="grid gap-6 text-[#1b2b22]" aria-label={t('farmer.nav.overview')}>
    {/* ---- Hero ---- */}
    <header className="relative overflow-hidden rounded-2xl bg-linear-to-br from-[#1b5e3a] to-[#163a28] p-6 text-white sm:p-8">
      <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 size-80 rounded-full bg-white/5" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-32 right-24 size-72 rounded-full bg-white/5" />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9be2ae]">{eyebrow}</p>
          <h1 className="mt-2 text-[28px] font-bold tracking-tight">{greeting}, {farmer.name}</h1>
          <p className="mt-1 text-sm text-[#d4e5db]">{location.join(' · ')}</p>
          {farmer.verificationStatus !== 'Verified' && farmerId === undefined &&
            <Link to="/pending" className="mt-2 inline-block rounded-full bg-[#fff3d6] px-3 py-1 text-xs font-semibold text-[#9a6b12]">{t('dash.verification', { status: farmer.verificationStatus })}</Link>}
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/farmer/planting-batches/new" className="inline-flex items-center gap-2 rounded-[10px] bg-white px-4 py-2.5 text-sm font-semibold text-[#1b5e3a]">
              <Plus size={16} /> {t('dash.recordPlanting')}
            </Link>
            <Link to="/farmer/seed-stock" className="inline-flex items-center gap-2 rounded-[10px] border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white">
              <Package size={16} /> {t('dash.addSeed')}
            </Link>
          </div>
        </div>
        <Link to="/farmer/orders" className="flex max-w-sm items-start gap-3 rounded-xl border border-white/20 bg-white/10 p-4 hover:bg-white/15">
          <span className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-[#9be2ae] text-[#0f3323]"><Truck size={20} /></span>
          <span>
            <span className="block text-sm font-semibold">
              {waiting.count > 0 ? t(waiting.count === 1 ? 'dash.ordersWaiting.one' : 'dash.ordersWaiting.other', { count: waiting.count }) : t('dash.noOrdersWaiting')}
            </span>
            <span className="mt-0.5 block text-xs text-[#d4e5db]">
              {waiting.count > 0 ? t('dash.ordersWorth', { value: compactMoney(waiting.totalValueRwf) }) : t('dash.newOrdersHere')}
            </span>
          </span>
        </Link>
      </div>
    </header>

    {/* ---- KPI cards ---- */}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi icon={Sprout} tone="green" pill={kpis.newBatchesThisMonth > 0 ? t('dash.thisMonth', { count: kpis.newBatchesThisMonth }) : undefined}
        value={fmt(kpis.activeBatches)} label={t('dash.activeBatches')} note={t('dash.readyIn14', { count: kpis.batchesReadyWithin14Days })} />
      <Kpi icon={Truck} tone="blue" value={tonnes(kpis.reservedTonnes)} label={t('dash.reserved')}
        note={t(kpis.reservedListings === 1 ? 'dash.onListings.one' : 'dash.onListings.other', { count: kpis.reservedListings })} />
      <Kpi icon={Wallet} tone="purple"
        pill={kpis.salesChangePercent === null ? undefined : `${kpis.salesChangePercent >= 0 ? '+' : ''}${kpis.salesChangePercent}%`}
        pillTone={kpis.salesChangePercent !== null && kpis.salesChangePercent < 0 ? 'red' : 'green'}
        value={compactMoney(kpis.salesThisMonthRwf)} label={t('dash.sales')}
        note={t(kpis.deliveredOrdersThisMonth === 1 ? 'dash.delivered.one' : 'dash.delivered.other', { count: kpis.deliveredOrdersThisMonth })} />
      <Kpi icon={Package} tone="amber" pill={kpis.lowSeedCount > 0 ? t('dash.restock') : undefined} pillTone="amber"
        value={fmt(kpis.lowSeedCount)} label={t('dash.lowSeed')} note={kpis.lowSeedCrops.length ? kpis.lowSeedCrops.join(' · ') : t('dash.seedOk')} />
    </div>

    {/* ---- Pipeline + attention ---- */}
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <SupplyPipeline weeks={supplyPipeline} />
      <section className={card + ' p-6'}>
        <NeedsAttention data={needsAttention} />
      </section>
    </div>

    <FarmRatingsCard farmerId={farmerId} className={card} />

    {/* ---- Upcoming harvests ---- */}
    <section className={card + ' p-6'}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{t('dash.upcoming')}</h2>
          <p className="text-xs text-[#637169]">{t('dash.upcomingText')}</p>
        </div>
        <Link to="/farmer/planting-batches" className="text-sm font-semibold text-[#1b5e3a] hover:underline">{t('dash.viewAllBatches')}</Link>
      </header>
      {upcomingHarvests.length === 0
        ? <p className="mt-4 text-sm text-[#637169]">{t('dash.noBatches')}</p>
        : <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[52rem] border-separate border-spacing-0 text-left text-sm">
            <thead>
              <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#637169]">
                {[t('dash.col.batch'), t('dash.col.field'), t('dash.col.expected'), t('dash.col.yield'), t('dash.col.reserved'), t('dash.col.status'), t('dash.col.action')].map((label, index, all) =>
                  <th key={label} scope="col" className={`bg-[#eef4ef] px-4 py-3 ${index === 0 ? 'rounded-l-[10px]' : ''} ${index === all.length - 1 ? 'rounded-r-[10px]' : ''}`}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {upcomingHarvests.map((batch, index) => {
                const unit = batch.unit ?? '';
                return <tr key={batch.batchId} className="[&>td]:border-b [&>td]:border-[#e6ece7] [&>td]:px-4 [&>td]:py-4 last:[&>td]:border-b-0">
                  <td>
                    <div className="flex items-center gap-3">
                      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-[10px] text-sm font-semibold ${tones[avatarTones[index % avatarTones.length]]}`}>
                        {(batch.crop ?? '?').charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <p className="font-semibold">{batch.batchCode} · {batch.crop ?? t('dash.unknownCrop')}</p>
                        {batch.grade && <p className="text-xs text-[#637169]">{t('dash.grade', { grade: batch.grade })}</p>}
                      </div>
                    </div>
                  </td>
                  <td>{batch.fieldName ?? '—'}</td>
                  <td>{longDate(batch.expectedHarvestDate)}</td>
                  <td>
                    {batch.estimatedQty === null ? '—' : <>
                      <p className="font-semibold">{batch.estimatedTonnes !== null ? '≈ ' + tonnes(batch.estimatedTonnes) : '≈ ' + fmt(batch.estimatedQty) + ' ' + plural(unit, batch.estimatedQty)}</p>
                      {batch.estimatedTonnes !== null && unit && !/^(kg|t|tonnes?)$/i.test(unit) &&
                        <p className="text-xs text-[#637169]">{fmt(batch.estimatedQty)} {plural(unit, batch.estimatedQty)}{batch.unitSizeKg ? ` (${fmt(batch.unitSizeKg)} kg)` : ''}</p>}
                    </>}
                  </td>
                  <td>
                    {batch.reservedQty > 0 ? <>
                      <p className="font-semibold">{batch.reservedTonnes !== null ? tonnes(batch.reservedTonnes) : fmt(batch.reservedQty) + ' ' + plural(unit, batch.reservedQty)}</p>
                      {batch.reservedTonnes !== null && unit && !/^(kg|t|tonnes?)$/i.test(unit) && <p className="text-xs text-[#637169]">{fmt(batch.reservedQty)} {plural(unit, batch.reservedQty)}</p>}
                    </> : <p className="text-xs text-[#637169]">{batch.estimatedQty === null ? '—' : t('dash.openPreorder')}</p>}
                  </td>
                  <td><Pill tone={batch.expectedHarvestDate.slice(0, 10) <= today ? 'green' : 'blue'}>{t(batch.expectedHarvestDate.slice(0, 10) <= today ? 'dash.ready' : 'dash.growing')}</Pill></td>
                  <td>{batch.expectedHarvestDate.slice(0, 10) <= today
                    ? <button type="button" onClick={() => setSelectedBatch(batch)} className="inline-flex items-center gap-1 text-sm font-semibold text-[#1b5e3a] hover:underline">
                        {t('dash.recordHarvest')} <ArrowRight size={14} />
                      </button>
                    : <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#637169]">{t('dash.viewBatch')} <ArrowRight size={14} /></span>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
    </section>
  </section>
  {selectedBatch && user?.userId && <RecordHarvestModal
    batch={{
      ...selectedBatch,
      plantingDate: selectedBatch.plantingDate || undefined,
      listingCode: selectedBatch.listingCode || undefined,
    }}
    farmerId={farmerId}
    onClose={() => setSelectedBatch(null)}
    onSuccess={message => {
      addToast(message, 'success');
      setAttempt(value => value + 1);
    }}
  />}
  <ToastContainer toasts={toasts} onRemove={id => setToasts(items => items.filter(item => item.id !== id))} />
  </>;
}

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tones[tone]}`}>
    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{children}
  </span>;
}

function Kpi({ icon: Icon, tone, pill, pillTone = 'green', value, label, note }: {
  icon: LucideIcon; tone: Tone; pill?: string; pillTone?: Tone; value: string; label: string; note: string;
}) {
  return <div className={card + ' p-5'}>
    <div className="flex items-start justify-between gap-2">
      <span className={`grid size-10 place-items-center rounded-[10px] ${tones[tone]}`}><Icon size={19} aria-hidden="true" /></span>
      {pill && <Pill tone={pillTone}>{pill}</Pill>}
    </div>
    <p className="mt-4 break-words text-[28px] font-bold leading-tight tabular-nums">{value}</p>
    <p className="mt-1 text-sm font-semibold">{label}</p>
    <p className="mt-1 text-xs text-[#637169]">{note}</p>
  </div>;
}

function SupplyPipeline({ weeks }: { weeks: FarmDashboardData['supplyPipeline'] }) {
  const max = Math.max(...weeks.map(week => Math.max(week.expectedTonnes, week.reservedTonnes)), 0);
  const chartHeight = 190;
  const { t } = useT();
  return <section className={card + ' p-6'}>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold">{t('dash.pipeline')}</h2>
        <p className="text-xs text-[#637169]">{t('dash.pipelineText')}</p>
      </div>
      <div className="flex items-center gap-4 text-xs text-[#637169]">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#1b5e3a]" />{t('dash.legendReserved')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#b5e0c1]" />{t('dash.legendOpen')}</span>
      </div>
    </header>
    {max === 0
      ? <p className="mt-6 text-sm text-[#637169]">{t('dash.noPipeline')}</p>
      : <>
        <div className="mt-6 overflow-x-auto" aria-hidden="true">
          <div className="flex min-w-[28rem] items-end justify-between gap-3 border-b border-[#e2e8f0]" style={{ height: chartHeight + 24 }}>
            {weeks.map(week => {
              const total = Math.max(week.expectedTonnes, week.reservedTonnes);
              const reserved = Math.min(week.reservedTonnes, total);
              const totalHeight = total > 0 ? Math.max((total / max) * chartHeight, 6) : 0;
              const reservedHeight = total > 0 ? (reserved / total) * totalHeight : 0;
              return <div key={week.weekStart} className="flex flex-1 flex-col items-center justify-end">
                {total > 0 && <span className="mb-1 text-xs font-semibold">{tonnes(total)}</span>}
                <div className="flex w-full max-w-9 flex-col justify-end overflow-hidden rounded-t-[4px]" style={{ height: totalHeight }}>
                  <div className="bg-[#b5e0c1]" style={{ height: totalHeight - reservedHeight }} />
                  <div className="bg-[#1b5e3a]" style={{ height: reservedHeight }} />
                </div>
              </div>;
            })}
          </div>
          <div className="flex min-w-[28rem] justify-between gap-3 pt-3">
            {weeks.map(week => <span key={week.weekStart} className="flex-1 text-center text-xs text-[#637169]">{shortDate(week.weekStart)}</span>)}
          </div>
        </div>
        <table className="sr-only">
          <caption>{t('dash.pipelineCaption')}</caption>
          <thead><tr><th scope="col">{t('dash.weekOf')}</th><th scope="col">{t('dash.col.expected')}</th><th scope="col">{t('dash.col.reserved')}</th></tr></thead>
          <tbody>{weeks.map(week => <tr key={week.weekStart}><th scope="row">{shortDate(week.weekStart)}</th><td>{tonnes(week.expectedTonnes)}</td><td>{tonnes(week.reservedTonnes)}</td></tr>)}</tbody>
        </table>
      </>}
  </section>;
}

function NeedsAttention({ data }: { data: FarmDashboardData['needsAttention'] }) {
  const awaiting = data.deliveriesAwaitingBuyerCheck;
  const { t } = useT();
  const n = (count: number, one: Parameters<typeof t>[0], other: Parameters<typeof t>[0]) => t(count === 1 ? one : other, { count });
  const all: { key: string; count: number; icon: LucideIcon; tone: Tone; title: string; detail: string; action: string; to: string }[] = [
    {
      key: 'orders', count: data.ordersToConfirm.count, icon: Truck, tone: 'blue',
      title: n(data.ordersToConfirm.count, 'dash.toConfirm.one', 'dash.toConfirm.other'),
      detail: data.ordersToConfirm.buyers.join(', '), action: t('dash.review'), to: '/farmer/orders',
    },
    {
      key: 'batches', count: data.batchesReadyToHarvest.count, icon: Sprout, tone: 'green',
      title: n(data.batchesReadyToHarvest.count, 'dash.readyToHarvest.one', 'dash.readyToHarvest.other'),
      detail: data.batchesReadyToHarvest.crops.join(t('dash.and')), action: t('dash.view'), to: '/farmer/planting-batches',
    },
    {
      key: 'seed', count: data.lowSeedStocks.count, icon: Package, tone: 'amber',
      title: n(data.lowSeedStocks.count, 'dash.seedLow.one', 'dash.seedLow.other'),
      detail: data.lowSeedStocks.items.join(' · '), action: t('dash.restock'), to: '/farmer/seed-stock',
    },
    {
      key: 'delivery', count: awaiting.count, icon: CircleCheck, tone: 'purple',
      title: n(awaiting.count, 'dash.awaitingCheck.one', 'dash.awaitingCheck.other'),
      detail: awaiting.first ? `${awaiting.first.orderNumber} · ${awaiting.first.crop} · ${fmt(awaiting.first.quantity)} ${plural(awaiting.first.unit, awaiting.first.quantity)}` : '',
      action: t('dash.view'), to: '/farmer/orders?status=Dispatched',
    },
  ];
  const items = all.filter(item => item.count > 0);

  return <>
    <header className="flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold">{t('dash.attention')}</h2>
      {items.length > 0 && <Pill tone="amber">{n(items.length, 'dash.items.one', 'dash.items.other')}</Pill>}
    </header>
    {items.length === 0
      ? <p className="mt-4 text-sm text-[#637169]">{t('dash.caughtUp')}</p>
      : <ul className="mt-3 divide-y divide-[#e6ece7]">
        {items.map(({ key, icon: Icon, tone, title, detail, action, to }) => <li key={key} className="flex items-start gap-3 py-4">
          <span className={`grid size-9 shrink-0 place-items-center rounded-[10px] ${tones[tone]}`}><Icon size={17} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{title}</p>
            {detail && <p className="text-xs text-[#637169]">{detail}</p>}
          </div>
          <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[#1b5e3a] hover:underline">{action} <ArrowRight size={14} /></Link>
        </li>)}
      </ul>}
  </>;
}
