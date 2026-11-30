import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sprout, Truck, FileText, Building2, Clock, ShieldCheck, Store } from 'lucide-react';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { useAuth } from '../../context/AuthContext';
import { buyerApi } from '../../api/buyerApi';
import type { BuyerAttentionKind, BuyerDashboardResponse } from '../../types/buyer';

const rwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;

const rwfCompact = (n: number) => {
  if (n >= 1_000_000) return `RWF ${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `RWF ${Math.round(n / 1_000)}k`;
  return `RWF ${Math.round(n)}`;
};

const tonnes = (kg: number) => (kg / 1000).toFixed(1);

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const STATUS_STYLES: Record<string, string> = {
  Reserved: 'bg-indigo-50 text-indigo-700',
  Placed: 'bg-blue-50 text-blue-700',
  Confirmed: 'bg-emerald-50 text-emerald-700',
  Dispatched: 'bg-amber-50 text-amber-700',
  Delivered: 'bg-teal-50 text-teal-700',
  Invoiced: 'bg-purple-50 text-purple-700',
  Paid: 'bg-emerald-50 text-emerald-700',
  Cancelled: 'bg-slate-100 text-slate-600',
};

const TILE_COLORS = [
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
  'bg-emerald-100 text-emerald-700',
  'bg-sky-100 text-sky-700',
  'bg-purple-100 text-purple-700',
];

const ATTENTION_CONFIG: Record<
  BuyerAttentionKind,
  { icon: React.ReactNode; tile: string; action: string }
> = {
  DeliveryCheck: {
    icon: <ShieldCheck className="w-4 h-4" />,
    tile: 'bg-emerald-50 text-emerald-700',
    action: 'Check',
  },
  InvoiceDue: {
    icon: <FileText className="w-4 h-4" />,
    tile: 'bg-red-50 text-red-600',
    action: 'Pay',
  },
  PartlyFilled: {
    icon: <Clock className="w-4 h-4" />,
    tile: 'bg-amber-50 text-amber-700',
    action: 'View',
  },
  NewSupply: {
    icon: <Sprout className="w-4 h-4" />,
    tile: 'bg-blue-50 text-blue-700',
    action: 'Reserve',
  },
};

interface KpiCardProps {
  icon: React.ReactNode;
  tile: string;
  value: string;
  label: string;
  sub: string;
  badge?: string;
  badgeClass?: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon, tile, value, label, sub, badge, badgeClass }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-4">
    <div className="flex items-start justify-between">
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${tile}`}>{icon}</div>
      {badge && (
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
          {badge}
        </span>
      )}
    </div>
    <p className="mt-3 text-2xl font-bold text-slate-900">{value}</p>
    <p className="text-xs font-semibold text-slate-700 mt-0.5">{label}</p>
    <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>
  </div>
);

export const BuyerDashboard: React.FC = () => {
  const { user, profile } = useAuth();
  const [data, setData] = useState<BuyerDashboardResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    buyerApi
      .getDashboard()
      .then((d) => {
        if (active) setData(d);
      })
      .catch(() => {
        if (active) setError('We could not load your dashboard. Please try again.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const notify = (label: string) => setNotice(`${label} is coming soon.`);

  const firstName = (user?.fullName ?? 'there').split(' ')[0];
  const firstNameCap = firstName.charAt(0).toUpperCase() + firstName.slice(1);
  const city = profile?.buyerBusiness?.city;
  const subtitle = [city ? `${city} branch` : null, profile?.jobTitle ?? 'Procurement']
    .filter(Boolean)
    .join(' · ');

  const status = data?.verificationStatus ?? 'Pending';

  const maxKg = data
    ? Math.max(1, ...data.incomingSupply.map((w) => w.confirmedKg + w.reservedKg))
    : 1;

  return (
    <BuyerLayout
      breadcrumb="Overview"
      businessName={data?.businessName}
      hasNotifications={(data?.needsAttention.items.length ?? 0) > 0}
      onComingSoon={notify}
    >
      {notice && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#0d3520] px-4 py-2 text-xs font-medium text-white shadow-lg">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          {error}
        </div>
      )}

      {!data && !error && <p className="text-xs text-slate-500">Loading your dashboard...</p>}

      {data && (
        <div className="space-y-5">
          {status !== 'Verified' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <p className="font-semibold text-amber-900">
                  Business verification status: {status}
                </p>
                <p className="text-amber-800 mt-0.5">
                  You can browse available produce now. Reserving harvests and placing bulk orders
                  unlock once your RDB code is verified.
                </p>
              </div>
              <Link to="/pending" className="text-xs font-semibold text-amber-900 underline shrink-0">
                View status timeline
              </Link>
            </div>
          )}

          {/* Greeting banner */}
          <section className="rounded-2xl bg-[linear-gradient(135deg,#1a7a4a,#0d3520)] p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/80">
                {data.businessName} · {status === 'Verified' ? 'Verified business' : status}
              </p>
              <h1 className="text-2xl font-bold mt-1">
                {greeting()}, {firstNameCap}
              </h1>
              <p className="text-xs text-emerald-100/75 mt-0.5">{subtitle}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to="/buyer/marketplace"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#0d3520] hover:bg-emerald-50 transition"
                >
                  <Store className="w-3.5 h-3.5" />
                  Browse marketplace
                </Link>
                <button
                  type="button"
                  onClick={() => notify('My orders')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 transition cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  View my orders
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/15 bg-white/10 p-4 flex items-start gap-3 lg:max-w-sm">
              <div className="w-9 h-9 rounded-lg bg-emerald-300/90 text-[#0d3520] flex items-center justify-center shrink-0">
                <Sprout className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold">
                  {data.upcomingHarvestsAvailable} upcoming harvest
                  {data.upcomingHarvestsAvailable === 1 ? '' : 's'} you can reserve
                </p>
                <p className="text-[11px] text-emerald-100/75 mt-0.5">
                  From verified farms. Reserve now to secure supply before harvest.
                </p>
              </div>
            </div>
          </section>

          {/* KPI cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              icon={<Truck className="w-4 h-4" />}
              tile="bg-blue-50 text-blue-600"
              value={String(data.kpis.openOrders)}
              label="Open orders"
              sub={`${data.kpis.openOrdersArrivingThisWeek} arriving this week`}
              badge={data.kpis.openOrders > 0 ? 'On track' : undefined}
              badgeClass="bg-emerald-50 text-emerald-700"
            />
            <KpiCard
              icon={<Sprout className="w-4 h-4" />}
              tile="bg-emerald-50 text-emerald-700"
              value={`${tonnes(data.kpis.reservedKg)} t`}
              label="Reserved supply"
              sub={`Across ${data.kpis.reservedFarms} farm${
                data.kpis.reservedFarms === 1 ? '' : 's'
              } · ${data.kpis.reservedCrops} crop${data.kpis.reservedCrops === 1 ? '' : 's'}`}
            />
            <KpiCard
              icon={<Building2 className="w-4 h-4" />}
              tile="bg-purple-50 text-purple-600"
              value={rwfCompact(data.kpis.spendThisMonth)}
              label="Spend this month"
              sub="Only accepted goods are billed"
            />
            <KpiCard
              icon={<FileText className="w-4 h-4" />}
              tile="bg-red-50 text-red-600"
              value={String(data.kpis.unpaidInvoices)}
              label="Unpaid invoices"
              sub={`${rwfCompact(data.kpis.amountDueThisWeek)} due this week`}
              badge={data.kpis.amountDueThisWeek > 0 ? 'Due soon' : undefined}
              badgeClass="bg-red-50 text-red-600"
            />
          </section>

          {/* Chart + attention */}
          <section className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Incoming supply · next 6 weeks</h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Confirmed orders and reservations by expected delivery week (tonnes)
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-slate-500 shrink-0">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#2457b5]" /> Confirmed
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#b9cbf0]" /> Reserved
                  </span>
                </div>
              </div>

              <div className="mt-6 flex items-end gap-4 h-52">
                {data.incomingSupply.map((w) => {
                  const total = w.confirmedKg + w.reservedKg;
                  return (
                    <div key={w.week} className="flex-1 flex flex-col items-center justify-end gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-700 h-3">
                        {total > 0 ? `${tonnes(total)} t` : ''}
                      </span>
                      <div
                        className="w-9 flex flex-col overflow-hidden rounded-t-md"
                        style={{ height: `${(total / maxKg) * 150}px` }}
                      >
                        <div className="bg-[#b9cbf0]" style={{ flex: `${w.reservedKg} 1 0%` }} />
                        <div className="bg-[#2457b5]" style={{ flex: `${w.confirmedKg} 1 0%` }} />
                      </div>
                      <span className="text-[10px] text-slate-500">{shortDate(w.from)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              id="attention-section"
              className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Needs your attention</h2>
                {data.needsAttention.items.length > 0 && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    {data.needsAttention.items.length} item
                    {data.needsAttention.items.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              {data.needsAttention.items.length === 0 ? (
                <p className="mt-4 text-xs text-slate-400">You are all caught up.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {data.needsAttention.items.map((item, index) => {
                    const config = ATTENTION_CONFIG[item.kind];
                    return (
                      <li key={`${item.kind}-${index}`} className="py-3 flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${config.tile}`}
                        >
                          {config.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">{item.detail}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => notify(config.action)}
                          className="text-xs font-semibold text-agri-700 hover:text-agri-900 shrink-0 cursor-pointer"
                        >
                          {config.action} →
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Recent orders */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Recent orders</h2>
              <button
                type="button"
                onClick={() => notify('All orders')}
                className="text-xs font-semibold text-agri-700 hover:text-agri-900 cursor-pointer"
              >
                All orders
              </button>
            </div>

            {data.recentOrders.length === 0 ? (
              <p className="mt-4 text-xs text-slate-400">
                You have no orders yet. Browse the marketplace to place your first order.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <div className="min-w-[760px]">
                  <div className="grid grid-cols-[1.1fr_1.7fr_1.3fr_1.1fr_1.1fr_1.3fr] gap-3 rounded-lg bg-slate-50 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Order</span>
                    <span>Item</span>
                    <span>Farm</span>
                    <span>Quantity</span>
                    <span>Total</span>
                    <span>Status</span>
                  </div>

                  {data.recentOrders.map((order) => (
                    <div
                      key={order.id}
                      className="grid grid-cols-[1.1fr_1.7fr_1.3fr_1.1fr_1.1fr_1.3fr] gap-3 items-center px-4 py-3 border-b border-slate-100 last:border-b-0 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{order.orderNumber}</p>
                        <p className="text-[11px] text-slate-400">
                          {isToday(order.createdAt) ? 'Today' : shortDate(order.createdAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                            TILE_COLORS[order.itemName.charCodeAt(0) % TILE_COLORS.length]
                          }`}
                        >
                          {order.itemName.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{order.itemName}</p>
                          <p className="text-[11px] text-slate-400">{order.listingCode}</p>
                        </div>
                      </div>

                      <span className="text-slate-700 truncate">{order.farmName}</span>
                      <span className="text-slate-700">{order.quantityText}</span>
                      <span className="font-semibold text-slate-900">{rwf(order.totalAmount)}</span>

                      <div>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            STATUS_STYLES[order.status] ?? 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {order.status}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">{order.statusNote}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </BuyerLayout>
  );
};