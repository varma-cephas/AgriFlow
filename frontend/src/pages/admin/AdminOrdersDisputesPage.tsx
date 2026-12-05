import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Ban, ChevronDown, ChevronLeft, ChevronRight, Download, Scale, Search, TriangleAlert, Truck, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { ResolveDisputeModal } from '../../components/admin/ResolveDisputeModal';
import { adminOrdersApi } from '../../api/adminOrdersApi';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import { disputeError, disputesApi } from '../../api/disputesApi';
import type {
  AdminDisputeRow,
  AdminDisputesResponse,
  AdminOrderStatus,
  AdminOrdersResponse,
  DisputeStatus,
} from '../../types/dispute';
import { OUTCOME_LABELS } from '../../types/dispute';

/*
 * Orders & disputes   /admin/orders
 * Every order on the platform, plus delivery disputes between farms and buyers.
 */

type Tab = 'disputes' | 'orders' | 'cancelled';

const SEARCH_DEBOUNCE_MS = 350;
const ORDER_STATUSES: AdminOrderStatus[] = [
  'Reserved', 'Placed', 'Confirmed', 'Dispatched', 'Delivered', 'Invoiced', 'Paid', 'Cancelled',
];

// ---------- helpers ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const inputClass =
  'rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]';
const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

// The API sends UTC timestamps without a zone suffix.
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const shortDate = (iso: string) => toDate(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
const formatRwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;
const compactRwf = (n: number) =>
  `RWF ${new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`;
const formatQty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const plural = (unit: string, n: number) => (n === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : `${unit}s`);
const qty = (n: number | null, unit: string) => (n === null ? '—' : `${formatQty(n)} ${plural(unit, n)}`);

const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Open: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
  Resolved: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Reserved: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Placed: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]' },
  Confirmed: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Dispatched: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Delivered: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Invoiced: { pill: 'bg-[#EFE9FB] text-[#6B46C1]', dot: 'bg-[#6B46C1]' },
  Paid: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Cancelled: { pill: 'bg-[#EEF1EF] text-[#637169]', dot: 'bg-[#637169]' },
};

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone = STATUS_TONES[status] ?? STATUS_TONES.Placed;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {status}
    </span>
  );
};

interface KpiCardProps {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: number | string;
  subtitle?: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon: Icon, tone, label, value, subtitle }) => (
  <div className={`${cardClass} p-4 flex items-start gap-3.5`}>
    <div className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 ${tone}`}>
      <Icon className="w-5 h-5" />
    </div>
    <div className="min-w-0">
      <p className="text-xs text-[#637169]">{label}</p>
      <p className="text-[22px] font-bold leading-tight text-[#1B2B22] mt-0.5">{value}</p>
      {subtitle && <p className="text-xs text-[#637169] mt-1 truncate">{subtitle}</p>}
    </div>
  </div>
);

const TabPill: React.FC<{ label: string; count?: number; active: boolean; onClick: () => void }> = ({
  label,
  count,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
      active ? 'bg-[#1E6B45] border-[#1E6B45] text-white' : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
    }`}
  >
    {label}
    {count !== undefined && (
      <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{count}</span>
    )}
  </button>
);

// ---------- page ----------

export const AdminOrdersDisputesPage: React.FC = () => {
  const [tab, setTab] = useState<Tab>('disputes');
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 5000);
  }, []);

  // ---- orders (also the source of the KPIs) ----
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<AdminOrderStatus | ''>('');
  const [buyer, setBuyer] = useState('');
  const [farm, setFarm] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<AdminOrdersResponse | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  // Loading = the last finished request is not the one for the current filters.
  const ordersQuery = {
    status: tab === 'cancelled' ? ('Cancelled' as const) : status,
    search,
    buyer: buyer.trim(),
    farm: farm.trim(),
    from,
    to,
    page,
  };
  const requestKey = JSON.stringify([ordersQuery, reloadKey]);

  // Server builds the CSV of every order matching the filters (all pages)
  const handleExport = async () => {
    setExporting(true);
    try {
      const { page: _page, ...filters } = ordersQuery;
      await downloadExport('admin/orders', filters);
    } catch (err) {
      showToast(await exportErrorMessage(err, 'Unable to export orders. Please try again.'));
    } finally {
      setExporting(false);
    }
  };
  const [finishedKey, setFinishedKey] = useState<string | null>(null);
  const ordersLoading = finishedKey !== requestKey;

  useEffect(() => {
    const id = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const [query] = JSON.parse(requestKey) as [typeof ordersQuery, number];
    adminOrdersApi
      .getOrders(query, controller.signal)
      .then((result) => {
        setOrders(result);
        setOrdersError(null);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setOrdersError(disputeError(err, 'Unable to load orders. Please try again.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setFinishedKey(requestKey);
      });
    return () => controller.abort();
    // requestKey captures every filter and the reload counter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  // ---- disputes ----
  const [disputeStatus, setDisputeStatus] = useState<DisputeStatus>('Open');
  const [disputes, setDisputes] = useState<AdminDisputesResponse | null>(null);
  const [disputesError, setDisputesError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [resolving, setResolving] = useState<AdminDisputeRow | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    disputesApi
      .getAdminDisputes(disputeStatus, controller.signal)
      .then((result) => {
        setDisputes(result);
        setDisputesError(null);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setDisputesError(disputeError(err, 'Unable to load disputes. Please try again.'));
      });
    return () => controller.abort();
  }, [disputeStatus, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const disputeRows = disputes?.disputes ?? [];
  const selected = disputeRows.find((d) => d.id === selectedId) ?? disputeRows[0] ?? null;
  const kpis = orders?.kpis;
  const changeFilter = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  return (
    <AdminLayout breadcrumb={['Orders & disputes']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex items-start gap-4">
        <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
          <Scale className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Orders &amp; disputes</h1>
          <p className="text-sm text-[#637169] mt-1">
            See every order on the platform and resolve delivery disputes between farms and buyers.
          </p>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={Truck}
          tone="bg-[#E4EDFB] text-[#2558A8]"
          label="Orders this month"
          value={kpis?.ordersThisMonth ?? '—'}
          subtitle={kpis ? `${compactRwf(kpis.ordersThisMonthValue)} in value` : undefined}
        />
        <KpiCard
          icon={TriangleAlert}
          tone="bg-[#FBE6E3] text-[#B3392F]"
          label="Open disputes"
          value={kpis?.openDisputes ?? '—'}
          subtitle={
            disputeStatus === 'Open' && disputeRows.length
              ? disputeRows.map((d) => d.orderNumber).slice(0, 3).join(', ')
              : undefined
          }
        />
        <KpiCard
          icon={Ban}
          tone="bg-[#FFF3D6] text-[#9A6B12]"
          label="Cancelled"
          value={kpis?.cancelledThisMonth ?? '—'}
          subtitle="This month"
        />
        <KpiCard
          icon={Wallet}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="Unpaid invoices"
          value={kpis?.unpaidInvoicesCount ?? '—'}
          subtitle={kpis ? `${compactRwf(kpis.unpaidInvoicesTotal)} outstanding` : undefined}
        />
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        <TabPill label="Disputes" count={disputes?.counts.open} active={tab === 'disputes'} onClick={() => setTab('disputes')} />
        <TabPill
          label="All orders"
          count={tab === 'orders' ? orders?.totalCount : undefined}
          active={tab === 'orders'}
          onClick={() => { setTab('orders'); setPage(1); }}
        />
        <TabPill
          label="Cancelled"
          count={tab === 'cancelled' ? orders?.totalCount : undefined}
          active={tab === 'cancelled'}
          onClick={() => { setTab('cancelled'); setPage(1); }}
        />
      </div>

      {tab === 'disputes' ? (
        <>
          <div className="mt-5 inline-flex rounded-[10px] border border-[#DDE5DE] bg-white p-1">
            {(['Open', 'Resolved'] as DisputeStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={disputeStatus === s}
                onClick={() => { setDisputeStatus(s); setSelectedId(null); }}
                className={`rounded-[8px] px-3 py-1.5 text-sm font-semibold cursor-pointer ${
                  disputeStatus === s ? 'bg-[#E3F1E7] text-[#1E6B45]' : 'text-[#637169] hover:text-[#1B2B22]'
                }`}
              >
                {s}
                <span className="ml-1.5 text-xs font-medium opacity-75">
                  {s === 'Open' ? disputes?.counts.open ?? '' : disputes?.counts.resolved ?? ''}
                </span>
              </button>
            ))}
          </div>

          {disputesError && (
            <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
              <span>{disputesError}</span>
              <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">Retry</button>
            </div>
          )}

          <div className={`${cardClass} mt-4 p-6`}>
            {!disputes && !disputesError && <p className="py-8 text-center text-sm text-[#637169]">Loading disputes…</p>}
            {disputes && disputeRows.length === 0 && (
              <p className="py-8 text-center text-sm text-[#637169]">
                {disputeStatus === 'Open' ? 'No open disputes. Nice.' : 'No resolved disputes yet.'}
              </p>
            )}
            {disputeRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left">
                  <thead>
                    <tr className="bg-[#F5F8F5]">
                      <th className={`${thClass} rounded-l-[10px]`}>Order</th>
                      <th className={thClass}>Buyer → farm</th>
                      <th className={thClass}>Item</th>
                      <th className={thClass}>Issue</th>
                      <th className={thClass}>Invoice</th>
                      <th className={thClass}>Status</th>
                      <th className={`${thClass} rounded-r-[10px]`}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {disputeRows.map((d) => (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedId(d.id)}
                        className={`border-b border-[#DDE5DE] last:border-b-0 align-middle cursor-pointer ${
                          selected?.id === d.id ? 'bg-[#F5F8F5]' : 'hover:bg-[#FAFCFA]'
                        }`}
                      >
                        <td className="px-4 py-4">
                          <p className="text-sm font-semibold text-[#1B2B22]">{d.orderNumber}</p>
                          <p className="text-xs text-[#637169]">{shortDate(d.createdAt)}</p>
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-sm font-semibold text-[#1B2B22]">{d.buyerBusiness}</p>
                          <p className="text-xs text-[#637169]">→ {d.farmName}</p>
                        </td>
                        <td className="px-4 py-4">
                          <p className="text-sm font-semibold text-[#1B2B22]">{d.cropName}</p>
                          <p className="text-xs text-[#637169]">
                            {qty(d.qtyDispatched, d.unit)} dispatched · {qty(d.qtyAccepted, d.unit)} accepted
                          </p>
                        </td>
                        <td className="px-4 py-4 max-w-[260px]">
                          <p className="text-sm font-semibold text-[#1B2B22]">
                            {qty(d.qtyRejected, d.unit)} rejected{d.rejectReason ? ` · ${d.rejectReason}` : ''}
                          </p>
                          {d.farmerStatement && <p className="text-xs text-[#637169] truncate">Farm: {d.farmerStatement}</p>}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          {d.invoiceNumber ? (
                            <>
                              <p className="text-sm text-[#1B2B22]">{formatRwf(d.invoiceAmount ?? 0)}</p>
                              <p className="text-xs text-[#637169]">{d.invoiceNumber} · {d.invoiceStatus}</p>
                            </>
                          ) : (
                            <span className="text-sm text-[#637169]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <StatusPill status={d.status} />
                          {d.outcome && <p className="mt-1 text-xs text-[#637169]">{OUTCOME_LABELS[d.outcome]}</p>}
                        </td>
                        <td className="px-4 py-4">
                          {d.status === 'Open' ? (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setResolving(d); }}
                              className="inline-flex items-center gap-1 text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer"
                            >
                              Resolve <ArrowRight className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-xs text-[#637169]">
                              Billed {qty(d.billedQty, d.unit)}
                              {d.resolvedAt ? ` · ${shortDate(d.resolvedAt)}` : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selected && (
            <div className={`${cardClass} mt-6 p-6`}>
              <h2 className="text-base font-bold text-[#1B2B22]">{selected.orderNumber} · what each side says</h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-xl bg-[#E4EDFB] px-4 py-4">
                  <p className="text-sm font-semibold text-[#2558A8]">{selected.buyerBusiness} (buyer)</p>
                  <p className="mt-2 text-sm text-[#1B2B22]">
                    {selected.buyerStatement ? `“${selected.buyerStatement}”` : (
                      <span className="text-[#637169]">
                        No statement yet. Reject reason: {selected.rejectReason ?? '—'}
                      </span>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-[#E3F1E7] px-4 py-4">
                  <p className="text-sm font-semibold text-[#1E6B45]">{selected.farmName} (farmer)</p>
                  <p className="mt-2 text-sm text-[#1B2B22]">
                    {selected.farmerStatement ? `“${selected.farmerStatement}”` : <span className="text-[#637169]">No statement.</span>}
                  </p>
                </div>
              </div>
              {selected.status === 'Resolved' && selected.resolutionNote && (
                <p className="mt-4 text-sm text-[#637169]">
                  <span className="font-semibold text-[#1B2B22]">Admin note:</span> {selected.resolutionNote}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {/* Filters */}
          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:flex-wrap">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search order number, buyer or farm…"
                aria-label="Search orders"
                className={`${inputClass} w-full pl-10`}
              />
            </div>
            {tab === 'orders' && (
              <div className="relative">
                <select
                  aria-label="Status"
                  value={status}
                  onChange={(e) => changeFilter(setStatus)(e.target.value as AdminOrderStatus | '')}
                  className={`${inputClass} appearance-none pr-9 font-medium cursor-pointer`}
                >
                  <option value="">Status: All</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>Status: {s}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}
            <input aria-label="Buyer" placeholder="Buyer" value={buyer} onChange={(e) => changeFilter(setBuyer)(e.target.value)} className={`${inputClass} lg:w-40`} />
            <input aria-label="Farm" placeholder="Farm" value={farm} onChange={(e) => changeFilter(setFarm)(e.target.value)} className={`${inputClass} lg:w-40`} />
            <label className="flex items-center gap-2 text-sm text-[#637169]">
              From
              <input type="date" value={from} max={to || undefined} onChange={(e) => changeFilter(setFrom)(e.target.value)} className={inputClass} />
            </label>
            <label className="flex items-center gap-2 text-sm text-[#637169]">
              To
              <input type="date" value={to} min={from || undefined} onChange={(e) => changeFilter(setTo)(e.target.value)} className={inputClass} />
            </label>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !orders?.totalCount}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>

          {ordersError && (
            <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
              <span>{ordersError}</span>
              <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">Retry</button>
            </div>
          )}

          <div className={`${cardClass} mt-4 p-6`}>
            {!orders && ordersLoading && <p className="py-8 text-center text-sm text-[#637169]">Loading orders…</p>}
            {orders && orders.orders.length === 0 && (
              <p className="py-8 text-center text-sm text-[#637169]">No orders match these filters.</p>
            )}
            {orders && orders.orders.length > 0 && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left">
                    <thead>
                      <tr className="bg-[#F5F8F5]">
                        <th className={`${thClass} rounded-l-[10px]`}>Order</th>
                        <th className={thClass}>Buyer → farm</th>
                        <th className={thClass}>Item</th>
                        <th className={thClass}>Quantity</th>
                        <th className={thClass}>Total</th>
                        <th className={`${thClass} rounded-r-[10px]`}>Status</th>
                      </tr>
                    </thead>
                    <tbody className={ordersLoading ? 'opacity-60 transition-opacity' : undefined}>
                      {orders.orders.map((o) => (
                        <tr key={o.id} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                          <td className="px-4 py-4">
                            <p className="text-sm font-semibold text-[#1B2B22]">{o.orderNumber}</p>
                            <p className="text-xs text-[#637169]">{shortDate(o.createdAt)}</p>
                          </td>
                          <td className="px-4 py-4">
                            <p className="text-sm font-semibold text-[#1B2B22]">{o.buyerBusiness}</p>
                            <p className="text-xs text-[#637169]">→ {o.farmName || '—'}</p>
                          </td>
                          <td className="px-4 py-4 text-sm text-[#1B2B22]">{o.item || '—'}</td>
                          <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                            {formatQty(o.quantity)} {o.unit}
                          </td>
                          <td className="px-4 py-4 text-sm font-semibold text-[#1B2B22] whitespace-nowrap">
                            {formatRwf(o.totalAmount)}
                          </td>
                          <td className="px-4 py-4">
                            <StatusPill status={o.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between text-sm text-[#637169]">
                  <span>
                    {orders.totalCount} order{orders.totalCount === 1 ? '' : 's'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1 || ordersLoading}
                      onClick={() => setPage((p) => p - 1)}
                      className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-1.5 font-semibold text-[#1B2B22] disabled:opacity-50 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <span className="px-1">
                      Page {orders.page} of {Math.max(orders.totalPages, 1)}
                    </span>
                    <button
                      type="button"
                      disabled={page >= orders.totalPages || ordersLoading}
                      onClick={() => setPage((p) => p + 1)}
                      className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-1.5 font-semibold text-[#1B2B22] disabled:opacity-50 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {resolving && (
        <ResolveDisputeModal
          dispute={resolving}
          onClose={() => setResolving(null)}
          onResolved={(result) => {
            setResolving(null);
            showToast(
              `Dispute on ${resolving.orderNumber} resolved. Invoice ${result.invoiceNumber}: ${formatRwf(
                result.previousInvoiceAmount
              )} → ${formatRwf(result.invoiceAmount)}.`
            );
            reload();
          }}
        />
      )}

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
