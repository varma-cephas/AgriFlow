import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Download,
  Flag,
  Link as LinkIcon,
  ShieldCheck,
  Sprout,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { adminDashboardApi, dashboardError } from '../../api/adminDashboardApi';
import type { AdminDashboardResponse, AdminOrdersWeek, AdminRecentActivity } from '../../types/adminDashboard';

/*
 * Admin overview   /admin/dashboard
 * Platform KPIs, weekly orders, items that need the admin, and the latest audit rows.
 */

// ---------- helpers ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The API sends UTC timestamps without a zone suffix.
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);

// DateOnly values ("2026-11-20") are calendar dates, so read them as local dates.
const dayLabel = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const activityTime = (iso: string) => {
  const date = toDate(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
};

const formatRwfShort = (n: number) => {
  if (n >= 1_000_000_000) return `RWF ${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (n >= 1_000_000) return `RWF ${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `RWF ${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return `RWF ${Math.round(n).toLocaleString('en-US')}`;
};

const formatKg = (kg: number) =>
  kg >= 1000
    ? `${(kg / 1000).toFixed(1).replace(/\.0$/, '')} t`
    : `${Math.round(kg).toLocaleString('en-US')} kg`;

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const ROLE_TONES: Record<string, string> = {
  Farmer: 'bg-[#E3F1E7] text-[#1E6B45]',
  Buyer: 'bg-[#E4EDFB] text-[#2558A8]',
  Agent: 'bg-[#FFF3D6] text-[#9A6B12]',
  Admin: 'bg-[#EFE9FB] text-[#6B46C1]',
};

const ROLE_LABELS: Record<string, string> = { Admin: 'Administrator' };

// ---------- pieces ----------

interface KpiCardProps {
  icon: LucideIcon;
  tone: string;
  value: string;
  label: string;
  subtitle: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon: Icon, tone, value, label, subtitle }) => (
  <div className={`${cardClass} p-5`}>
    <div className={`w-10 h-10 rounded-[10px] flex items-center justify-center ${tone}`}>
      <Icon className="w-5 h-5" />
    </div>
    <p className="mt-3 text-[28px] font-bold leading-tight text-[#1B2B22]">{value}</p>
    <p className="mt-1 text-sm font-semibold text-[#1B2B22]">{label}</p>
    <p className="mt-1 text-xs text-[#637169] truncate">{subtitle}</p>
  </div>
);

const OrdersChart: React.FC<{ weeks: AdminOrdersWeek[] }> = ({ weeks }) => {
  const max = Math.max(1, ...weeks.map((w) => w.delivered + w.inProgress));
  const empty = weeks.every((w) => w.delivered + w.inProgress === 0);

  return (
    <div className="relative mt-6">
      {empty && (
        <p className="absolute inset-x-0 top-16 text-center text-sm text-[#637169]">
          No orders in the last 8 weeks.
        </p>
      )}
      <div className="h-56 flex items-end gap-3 border-b border-[#DDE5DE]">
        {weeks.map((w) => {
          const total = w.delivered + w.inProgress;
          return (
            <div
              key={w.week}
              className="flex-1 h-full flex flex-col items-center justify-end"
              title={`${dayLabel(w.from)} – ${dayLabel(w.to)}: ${w.delivered} delivered, ${w.inProgress} in progress`}
            >
              {total > 0 && <span className="mb-1.5 text-xs font-semibold text-[#1B2B22]">{total}</span>}
              <div className="w-full max-w-9 flex flex-col" style={{ height: `${(total / max) * 85}%` }}>
                {w.inProgress > 0 && (
                  <div
                    className={`bg-[#B9DFC4] rounded-t-md ${w.delivered > 0 ? 'border-b-2 border-white' : ''}`}
                    style={{ flexGrow: w.inProgress }}
                  />
                )}
                {w.delivered > 0 && (
                  <div
                    className={`bg-[#1E6B45] ${w.inProgress > 0 ? '' : 'rounded-t-md'}`}
                    style={{ flexGrow: w.delivered }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-3">
        {weeks.map((w) => (
          <span key={w.week} className="flex-1 text-center text-xs text-[#637169]">
            {dayLabel(w.to)}
          </span>
        ))}
      </div>
    </div>
  );
};

interface AttentionRow {
  key: string;
  icon: LucideIcon;
  tone: string;
  title: string;
  detail: string;
  action: string;
  to: string;
  count: number;
}

const ResultPill: React.FC<{ result: string }> = ({ result }) => {
  const blocked = result === 'Blocked';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        blocked ? 'bg-[#FBE6E3] text-[#B3392F]' : 'bg-[#E3F1E7] text-[#1E6B45]'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${blocked ? 'bg-[#B3392F]' : 'bg-[#1E6B45]'}`} />
      {result}
    </span>
  );
};

const ActivityRow: React.FC<{ row: AdminRecentActivity }> = ({ row }) => (
  <tr className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
    <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">{activityTime(row.at)}</td>
    <td className="px-4 py-4">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
            ROLE_TONES[row.role] ?? 'bg-[#EEF1EF] text-[#637169]'
          }`}
        >
          {getInitials(row.userName)}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#1B2B22] truncate">{row.userName}</p>
          <p className="text-xs text-[#637169] truncate">{ROLE_LABELS[row.role] ?? row.role}</p>
        </div>
      </div>
    </td>
    <td className="px-4 py-4 text-sm text-[#1B2B22]">
      {row.summary ? `${row.action} · ${row.summary}` : row.action}
    </td>
    <td className="px-4 py-4">
      <ResultPill result={row.result} />
    </td>
  </tr>
);

// ---------- page ----------

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [reloadKey, setReloadKey] = useState(0);
  // Each result remembers which request it answers, so "loading" is derived instead of stored.
  const [result, setResult] = useState<{ key: number; data?: AdminDashboardResponse; error?: string } | null>(null);
  const loading = result?.key !== reloadKey;
  const data = result?.data ?? null;
  const error = !loading ? (result?.error ?? null) : null;

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 5000);
  }, []);
  const comingSoon = useCallback((label: string) => showToast(`${label} is coming soon.`), [showToast]);

  useEffect(() => {
    const controller = new AbortController();
    const key = reloadKey;
    adminDashboardApi
      .getDashboard(controller.signal)
      .then((res) => setResult({ key, data: res }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setResult({ key, error: dashboardError(err, 'Unable to load the dashboard.') });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const kpis = data?.kpis;
  const roles = kpis?.usersByRole;
  const waitingBusinesses = data?.waitingVerification.businesses ?? 0;
  const att = data?.attention;

  const attentionRows: AttentionRow[] = att
    ? [
        {
          key: 'businesses',
          icon: ShieldCheck,
          tone: 'bg-[#E4EDFB] text-[#2558A8]',
          title: `${plural(att.businessesToVerify, 'buyer')} to verify`,
          detail: 'They can browse, but can’t reserve or order until approved',
          action: 'Review',
          to: '/admin/verification/businesses',
          count: att.businessesToVerify,
        },
        {
          key: 'farms',
          icon: Sprout,
          tone: 'bg-[#E3F1E7] text-[#1E6B45]',
          title: `${plural(att.farmsToVerify, 'farm')} to verify`,
          detail: 'Self-registered farms waiting for review',
          action: 'Review',
          to: '/admin/verification/farms',
          count: att.farmsToVerify,
        },
        {
          key: 'reports',
          icon: Flag,
          tone: 'bg-[#FBE6E3] text-[#B3392F]',
          title: `${plural(att.openListingReports, 'listing report')} open`,
          detail: 'Reported by buyers, waiting for a decision',
          action: 'Moderate',
          to: '/admin/moderation',
          count: att.openListingReports,
        },
        {
          key: 'agents',
          icon: LinkIcon,
          tone: 'bg-[#FFF3D6] text-[#9A6B12]',
          title: `${plural(att.farmersWithoutAgent, 'farmer')} without an agent`,
          detail: 'Verified farmers with no field agent assigned',
          action: 'Assign',
          to: '/admin/assignments',
          count: att.farmersWithoutAgent,
        },
        {
          key: 'disputes',
          icon: TriangleAlert,
          tone: 'bg-[#EFE9FB] text-[#6B46C1]',
          title: `${plural(att.openDisputes, 'delivery dispute')} open`,
          detail: 'Buyer and farm disagree on a delivery',
          action: 'Resolve',
          to: '/admin/orders',
          count: att.openDisputes,
        },
      ].filter((row) => row.count > 0)
    : [];

  return (
    <AdminLayout breadcrumb={['Overview']} onComingSoon={comingSoon}>
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E6B45] to-[#123B28] px-8 py-8 text-white">
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9BE2AE]">
              Administration · last 30 days
            </p>
            <h1 className="mt-2 text-[30px] font-bold leading-tight">Platform overview</h1>
            <p className="mt-1.5 text-sm text-white/80">Farms, buyers and marketplace activity across AgriFlow</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('/admin/verification/businesses')}
                className="inline-flex items-center gap-2 rounded-[10px] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E6B45] hover:bg-[#F5F8F5] transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Review buyers
              </button>
              <button
                type="button"
                onClick={() => comingSoon('Export report')}
                className="inline-flex items-center gap-2 rounded-[10px] border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export report
              </button>
            </div>
          </div>

          {waitingBusinesses > 0 && (
            <div className="lg:max-w-sm rounded-xl border border-white/20 bg-white/10 p-4 flex items-start gap-3">
              <div className="w-10 h-10 rounded-[10px] bg-[#9BE2AE] text-[#123B28] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">
                  {waitingBusinesses === 1
                    ? '1 business is waiting for verification'
                    : `${waitingBusinesses} businesses are waiting for verification`}
                </p>
                <p className="mt-1 text-xs text-white/75">
                  They can browse, but can’t reserve or order until you approve them.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI cards */}
      <div className={`mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 ${loading && data ? 'opacity-60' : ''}`}>
        <KpiCard
          icon={Users}
          tone="bg-[#E3F1E7] text-[#1E6B45]"
          value={roles ? roles.total.toLocaleString('en-US') : '—'}
          label="Users"
          subtitle={
            roles
              ? `${plural(roles.farmer, 'farmer')} · ${plural(roles.buyer, 'buyer')} · ${plural(roles.agent, 'agent')}`
              : 'Loading…'
          }
        />
        <KpiCard
          icon={ShieldCheck}
          tone="bg-[#E4EDFB] text-[#2558A8]"
          value={kpis ? kpis.verifiedBuyers.toLocaleString('en-US') : '—'}
          label="Verified buyers"
          subtitle={kpis ? `${kpis.buyersWaiting} waiting for review` : 'Loading…'}
        />
        <KpiCard
          icon={Sprout}
          tone="bg-[#FFF3D6] text-[#9A6B12]"
          value={kpis ? formatKg(kpis.supplyListedKg) : '—'}
          label="Supply listed"
          subtitle={
            kpis ? `${kpis.liveListings} live · ${plural(kpis.upcomingListings, 'upcoming listing')}` : 'Loading…'
          }
        />
        <KpiCard
          icon={Wallet}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          value={kpis ? formatRwfShort(kpis.orderValueLast30Days) : '—'}
          label="Order value"
          subtitle="Invoiced in the last 30 days"
        />
      </div>

      {/* Chart + attention */}
      <div className="mt-6 grid grid-cols-1 xl:grid-cols-[1.7fr_1fr] gap-6">
        <section className={`${cardClass} p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#1B2B22]">Marketplace orders · last 8 weeks</h2>
              <p className="mt-0.5 text-xs text-[#637169]">Number of orders, delivered vs still in progress</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#637169]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#1E6B45]" /> Delivered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#B9DFC4]" /> In progress
              </span>
            </div>
          </div>
          {data ? (
            <OrdersChart weeks={data.ordersPerWeek} />
          ) : (
            <div className="mt-6 h-64 rounded-xl bg-[#F5F8F5] animate-pulse" />
          )}
        </section>

        <section className={`${cardClass} p-6`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#1B2B22]">Needs your attention</h2>
            {data && attentionRows.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3D6] px-2.5 py-1 text-xs font-semibold text-[#9A6B12]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#9A6B12]" />
                {plural(attentionRows.length, 'item')}
              </span>
            )}
          </div>

          {!data ? (
            <div className="mt-4 space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-xl bg-[#F5F8F5] animate-pulse" />
              ))}
            </div>
          ) : attentionRows.length === 0 ? (
            <p className="mt-6 text-sm text-[#637169]">All caught up. Nothing needs your attention right now.</p>
          ) : (
            <ul className="mt-2">
              {attentionRows.map(({ key, icon: Icon, tone, title, detail, action, to }) => (
                <li key={key} className="py-4 border-b border-[#DDE5DE] last:border-b-0 flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${tone}`}>
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#1B2B22]">{title}</p>
                    <p className="mt-0.5 text-xs text-[#637169]">{detail}</p>
                  </div>
                  <Link
                    to={to}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-[#1E6B45] hover:underline shrink-0 self-center"
                  >
                    {action}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent activity */}
      <section className={`${cardClass} mt-6 p-6`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#1B2B22]">Recent activity</h2>
          <button
            type="button"
            onClick={() => comingSoon('Audit log')}
            className="text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer"
          >
            Open audit log
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-[#F5F8F5]">
              <tr>
                <th className={`${thClass} rounded-l-[10px] w-28`}>Time</th>
                <th className={thClass}>User</th>
                <th className={thClass}>Action</th>
                <th className={`${thClass} rounded-r-[10px] w-32`}>Result</th>
              </tr>
            </thead>
            <tbody>
              {!data && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#637169]">
                    {error ? '—' : 'Loading…'}
                  </td>
                </tr>
              )}
              {data && data.recentActivity.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#637169]">
                    No activity yet.
                  </td>
                </tr>
              )}
              {data?.recentActivity.map((row, i) => <ActivityRow key={`${row.at}-${i}`} row={row} />)}
            </tbody>
          </table>
        </div>
      </section>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </AdminLayout>
  );
};
