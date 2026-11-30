import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarDays, Coins, MapPin, Package, ShieldCheck, Sprout, Tag, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { dashboardError, getFarmerDashboard } from '../../api/farmerDashboardApi';
import type { FarmDashboardData } from '../../api/farmerDashboardApi';

const number = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const formatDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const date = (value: string) => formatDate.format(new Date(value.slice(0, 10) + 'T00:00:00Z'));
const money = (value: number) => 'RWF ' + number.format(value);
const panel = 'min-w-0 rounded-xl border border-[#dce6dd] bg-white p-4 shadow-sm sm:p-5';
const muted = 'text-sm text-slate-600';

type DashboardResponse =
  | { farmerId?: number; attempt: number; data: FarmDashboardData }
  | { farmerId?: number; attempt: number; error: string };

export function FarmerDashboard({ farmerId }: { farmerId?: number }) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<DashboardResponse>();
  useEffect(() => {
    const controller = new AbortController();
    getFarmerDashboard(farmerId, controller.signal).then(
      data => { if (!controller.signal.aborted) setResponse({ farmerId, attempt, data }); },
      error => { if (!controller.signal.aborted) setResponse({ farmerId, attempt, error: dashboardError(error) }); },
    );
    return () => controller.abort();
  }, [farmerId, attempt]);

  const current = response && response.farmerId === farmerId && response.attempt === attempt ? response : undefined;
  if (!current) return <p className={panel} role="status">Loading farm dashboard…</p>;
  if ('error' in current) return <div className={panel}>
    <p role="alert" className="text-sm text-red-800">{current.error}</p>
    <button className="mt-3 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold" onClick={() => setAttempt(value => value + 1)}>Retry</button>
  </div>;

  const { farmer, kpis, needsAttention, supplyPipeline, upcomingHarvests, ordersToConfirm } = current.data;
  const listingsPath = farmerId === undefined ? '/farmer/listings' : '/agent/farmers/' + farmerId + '/listings';
  const metrics = [
    { label: 'Active batches', value: number.format(kpis.activeBatches), icon: Sprout, color: 'bg-emerald-100 text-emerald-800' },
    { label: 'Ready within 14 days', value: number.format(kpis.batchesReadyWithin14Days), icon: CalendarDays, color: 'bg-amber-100 text-amber-900' },
    { label: 'Quantity reserved', value: number.format(kpis.quantityReservedByBuyers), icon: Package, color: 'bg-blue-100 text-blue-900' },
    { label: 'Sales this month', value: money(kpis.salesThisMonthRwf), icon: Coins, color: 'bg-emerald-100 text-emerald-800' },
    { label: 'Low seed stocks', value: number.format(kpis.lowSeedCount), icon: Sprout, color: 'bg-amber-100 text-amber-900' },
  ];

  return <section className="grid gap-5" aria-label="Farm overview">
    <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-linear-to-br from-[#236d4a] to-[#123827] p-5 text-white sm:p-7">
      <div>
        <p className="text-sm font-medium text-emerald-100">Farm overview</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{farmer.farm}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-emerald-50">
          <span>{farmer.name}</span><span className="inline-flex items-center gap-1"><MapPin size={15} />{farmer.district}</span>
        </p>
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm">
          {farmer.verificationStatus === 'Verified' && <ShieldCheck size={15} />} Farm verification · {farmer.verificationStatus}
        </span>
        {farmerId === undefined && farmer.verificationStatus !== 'Verified' &&
          <Link to="/pending" className="ml-3 text-sm underline">View verification status</Link>}
      </div>
      <Link to={listingsPath} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"><Tag size={16} /> Manage listings</Link>
    </header>

    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {metrics.map(({ label, value, icon: Icon, color }) => <div className={panel} key={label}>
        <span className={'mb-2 inline-grid size-9 place-items-center rounded-lg ' + color}><Icon aria-hidden="true" size={19} /></span>
        <dt className={muted}>{label}</dt><dd className="mt-1 break-words text-xl font-bold tabular-nums">{value}</dd>
      </div>)}
    </dl>

    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className={panel}>
        <h2 className="text-lg font-bold">Supply pipeline</h2>
        <p className={muted}>Expected harvest and buyer reservations over the next eight weeks.</p>
        {supplyPipeline.length ? <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="bg-[#eef4ef] text-slate-700"><tr>
              {['Week', 'Expected batches', 'Expected quantity', 'Reserved quantity'].map(label =>
                <th className="px-3 py-2 font-semibold" scope="col" key={label}>{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {supplyPipeline.map(week => <tr key={week.weekStart}>
                <th scope="row" className="px-3 py-2 font-medium">{date(week.weekStart)} – {date(week.weekEnd)}</th>
                <td className="px-3 py-2 tabular-nums">{number.format(week.expectedHarvest)}</td>
                <td className="px-3 py-2 tabular-nums">{number.format(week.expectedHarvestQuantity)}</td>
                <td className="px-3 py-2 tabular-nums">{number.format(week.quantityReserved)}</td>
              </tr>)}
            </tbody>
          </table>
        </div> : <p className="mt-4 text-sm text-slate-600">No harvest or reservation forecasts yet.</p>}
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold">Needs attention</h2>
        <dl className="mt-3 grid divide-y divide-slate-100">
          <Attention label="Orders to confirm" count={needsAttention.ordersToConfirm.count}>
            <span className={muted}>{money(needsAttention.ordersToConfirm.totalValueRwf)} total</span>
          </Attention>
          <Attention label="Batches ready to harvest" count={needsAttention.batchesReadyToHarvest} />
          <Attention label="Low seed stocks" count={needsAttention.lowSeedStocks} />
          <Attention label="Deliveries awaiting buyer check" count={needsAttention.deliveriesAwaitingBuyerCheck} />
        </dl>
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-2">
      <section className={panel}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarDays size={19} />Upcoming harvests</h2>
        {upcomingHarvests.length ? <ul className="mt-2 divide-y divide-slate-100">
          {upcomingHarvests.map(batch => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={batch.batchId}>
            <div><p className="font-semibold">{batch.crop ?? 'Crop unavailable'}</p><p className={muted}>{batch.batchCode} · {batch.status} · {number.format(batch.quantityPlanted)} planted</p></div>
            <time dateTime={batch.expectedHarvestDate.slice(0, 10)}>{date(batch.expectedHarvestDate)}</time>
          </li>)}
        </ul> : <p className="mt-3 text-sm text-slate-600">No upcoming harvests.</p>}
      </section>
      <section className={panel}>
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Truck size={19} />Orders to confirm</h2>
          {farmerId === undefined && <Link to="/farmer/orders" className="text-sm font-semibold text-agri-800 hover:underline">View orders</Link>}
        </header>
        {ordersToConfirm.length ? <ul className="mt-2 divide-y divide-slate-100">
          {ordersToConfirm.map(order => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={order.orderId + ':' + order.listingId}>
            <div><p className="font-semibold">{order.orderNumber} · {order.listingCode}</p><p className={muted}>{order.status} · {number.format(order.quantity)} requested</p></div>
            <div className="text-right"><p className="font-semibold">{money(order.valueRwf)}</p><p className={muted}>{order.deliveryDate ? 'Delivery ' + date(order.deliveryDate) : 'Created ' + date(order.createdAt)}</p></div>
          </li>)}
        </ul> : <p className="mt-3 text-sm text-slate-600">No orders to confirm.</p>}
      </section>
    </div>
  </section>;
}

function Attention({ label, count, children }: { label: string; count: number; children?: ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 py-3">
    <dt className="text-sm font-semibold">{label}</dt>
    <dd className={'rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums ' + (count > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700')}>{number.format(count)}</dd>
    {children && <dd className="col-span-2">{children}</dd>}
  </div>;
}
