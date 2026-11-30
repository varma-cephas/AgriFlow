import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Download, Search, Truck } from 'lucide-react';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { CancelOrderModal } from '../../components/buyer/CancelOrderModal';
import { buyerOrdersApi } from '../../api/buyerOrdersApi';
import type {
  BuyerOrder,
  BuyerOrderFilters,
  BuyerOrderStatusCounts,
  BuyerOrderStatusFilter,
  BuyerOrdersResponse,
} from '../../types/buyer';

// B4 · My orders (AGRI-25)

const SEARCH_DEBOUNCE_MS = 300;

// ---------- Formatting helpers ----------

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function unitLabel(unit: string, qty: number): string {
  if (qty === 1 || unit.endsWith('s')) return unit;
  return `${unit}s`;
}

// "20 crates" or "50 of 60 bags" when the farm confirmed less than requested
function quantityLabel(o: BuyerOrder): string {
  if (o.qtyConfirmed !== null && o.qtyConfirmed < o.qtyRequested) {
    return `${formatQty(o.qtyConfirmed)} of ${formatQty(o.qtyRequested)} ${unitLabel(o.unit, o.qtyRequested)}`;
  }
  return `${formatQty(o.qtyRequested)} ${unitLabel(o.unit, o.qtyRequested)}`;
}

function formatRwf(amount: number): string {
  return `RWF ${Math.round(amount).toLocaleString('en-US')}`;
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

type DateRange = 'last30' | 'last90' | 'year' | 'all';

const DATE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: 'last30', label: 'Last 30 days' },
  { value: 'last90', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
];

function dateRangeToFrom(range: DateRange): string | undefined {
  const today = new Date();
  switch (range) {
    case 'last30':
      return isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30));
    case 'last90':
      return isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 90));
    case 'year':
      return isoDay(new Date(today.getFullYear(), 0, 1));
    default:
      return undefined;
  }
}

// Reads { message } from an error whose body came back as a Blob (CSV download).
async function blobErrorMessage(err: any, fallback: string): Promise<string> {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text())?.message || fallback;
    } catch {
      return fallback;
    }
  }
  return data?.message || fallback;
}

// ---------- Presentational pieces ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';

const actionLinkClass =
  'text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline cursor-pointer whitespace-nowrap';

const STEPS = ['Placed', 'Confirmed', 'Dispatched', 'Delivered & checked', 'Invoiced', 'Paid'];

const OrderFlow: React.FC = () => (
  <div className={`${cardClass} p-6`}>
    <h2 className="text-base font-bold text-[#1B2B22]">How an order moves</h2>
    <p className="text-xs text-[#637169] mt-1">
      Reservations become orders automatically when the farmer records the harvest.
    </p>
    <ol className="mt-5 flex items-start">
      {STEPS.map((label, i) => (
        <li key={label} className={`flex items-start ${i < STEPS.length - 1 ? 'flex-1' : ''}`}>
          <div className="flex flex-col items-center gap-2 shrink-0">
            <span className="w-7 h-7 rounded-full border border-[#DDE5DE] bg-[#F5F8F5] text-xs font-semibold text-[#637169] flex items-center justify-center">
              {i + 1}
            </span>
            <span className="text-xs text-[#637169] whitespace-nowrap">{label}</span>
          </div>
          {i < STEPS.length - 1 && <span className="flex-1 h-px bg-[#DDE5DE] mt-3.5 mx-2" />}
        </li>
      ))}
    </ol>
  </div>
);

interface FilterPillProps {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}

const FilterPill: React.FC<FilterPillProps> = ({ label, count, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
      active
        ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
        : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
    }`}
  >
    {label}
    <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{count}</span>
  </button>
);

interface FilterSelectProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

const FilterSelect: React.FC<FilterSelectProps> = ({ label, value, options, onChange }) => (
  <div className="relative">
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="appearance-none rounded-[10px] border border-[#DDE5DE] bg-white pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {label}: {o.label}
        </option>
      ))}
    </select>
    <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
  </div>
);

const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Reserved: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Placed: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Confirmed: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Dispatched: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]' },
  Delivered: { pill: 'bg-[#EFE9FB] text-[#6B46C1]', dot: 'bg-[#6B46C1]' },
  Cancelled: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
};

const StatusCell: React.FC<{ order: BuyerOrder }> = ({ order }) => {
  const tone = STATUS_TONES[order.status] ?? STATUS_TONES.Placed;
  return (
    <div className="max-w-[180px]">
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
        {order.status}
      </span>
      {order.statusNote && <p className="mt-1 text-xs text-[#637169] leading-snug">{order.statusNote}</p>}
    </div>
  );
};

const CROP_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]',
  'bg-[#FBE6E3] text-[#B3392F]',
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#EFE9FB] text-[#6B46C1]',
];

function cropTone(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CROP_TONES[hash % CROP_TONES.length];
}

const STATUS_PILLS: { key: BuyerOrderStatusFilter; countKey: keyof BuyerOrderStatusCounts }[] = [
  { key: 'All', countKey: 'all' },
  { key: 'Reserved', countKey: 'reserved' },
  { key: 'Placed', countKey: 'placed' },
  { key: 'Confirmed', countKey: 'confirmed' },
  { key: 'Dispatched', countKey: 'dispatched' },
  { key: 'Delivered', countKey: 'delivered' },
  { key: 'Cancelled', countKey: 'cancelled' },
];

const EMPTY_COUNTS: BuyerOrderStatusCounts = {
  all: 0,
  reserved: 0,
  placed: 0,
  confirmed: 0,
  dispatched: 0,
  delivered: 0,
  cancelled: 0,
};

// ---------- Page ----------

export const BuyerOrdersPage: React.FC = () => {
  const [status, setStatus] = useState<BuyerOrderStatusFilter>('All');
  const [farm, setFarm] = useState('');
  const [dateRange, setDateRange] = useState<DateRange>('last90');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<BuyerOrdersResponse | null>(null);
  // Key of the last finished request; "loading" is derived instead of set inside the effect.
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<BuyerOrder | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const requestId = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Debounce the search box; any filter change returns to page 1
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const filters: BuyerOrderFilters = { status, search, farm, from: dateRangeToFrom(dateRange) };

  const requestKey = JSON.stringify([status, search, farm, dateRange, page, reloadKey]);
  const loading = settled?.key !== requestKey;
  const loadError = loading ? null : settled.error;

  useEffect(() => {
    const id = ++requestId.current;

    buyerOrdersApi
      .getOrders(filters, page)
      .then((result) => {
        if (id !== requestId.current) return;
        setData(result);
        setSettled({ key: requestKey, error: null });
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setSettled({
          key: requestKey,
          error: err.response?.data?.message || 'Unable to load your orders. Please try again.',
        });
      });
    // requestKey already encodes every input below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const changeFilter =
    <T,>(setter: (v: T) => void) =>
    (value: T) => {
      setter(value);
      setPage(1);
    };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await buyerOrdersApi.exportCsv(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      a.href = url;
      a.download = `agriflow-orders-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(await blobErrorMessage(err, 'Unable to export orders. Please try again.'));
    } finally {
      setExporting(false);
    }
  };

  const handleCancel = async (reason: string) => {
    if (!cancelTarget) return;
    // Errors are shown inside the pop-up (it catches them)
    await buyerOrdersApi.cancelOrder(cancelTarget.id, reason);
    showToast(`Order ${cancelTarget.orderNumber} cancelled. The quantity went back to the listing.`);
    setCancelTarget(null);
    reload();
  };

  const comingSoon = (label: string) => showToast(`${label} is coming soon.`);

  const counts = data?.counts ?? EMPTY_COUNTS;
  const items = data?.items ?? [];
  const pageSize = data?.pageSize ?? 10;
  const totalCount = data?.totalCount ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);
  const firstRow = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, totalCount);

  const farmOptions = [{ value: '', label: 'All' }, ...(data?.farms ?? []).map((f) => ({ value: f, label: f }))];

  const renderActions = (o: BuyerOrder) => {
    if (o.canCancel) {
      return (
        <div className="flex flex-col items-start gap-1">
          <button type="button" onClick={() => comingSoon('Order details')} className={actionLinkClass}>
            View
          </button>
          <button
            type="button"
            onClick={() => setCancelTarget(o)}
            className="text-sm font-semibold text-[#B3392F] hover:text-[#962E26] hover:underline cursor-pointer whitespace-nowrap"
          >
            Cancel order
          </button>
        </div>
      );
    }
    if (o.canCheckDelivery) {
      return (
        <button
          type="button"
          onClick={() => comingSoon('Delivery check')}
          className={`${actionLinkClass} inline-flex items-center gap-1`}
        >
          Check delivery <ArrowRight className="w-4 h-4" />
        </button>
      );
    }
    if (o.canViewInvoice) {
      return (
        <button type="button" onClick={() => comingSoon('Invoices')} className={actionLinkClass}>
          View invoice
        </button>
      );
    }
    return (
      <button type="button" onClick={() => comingSoon('Order details')} className={actionLinkClass}>
        View
      </button>
    );
  };

  return (
    <BuyerLayout breadcrumb={['My orders']} onComingSoon={comingSoon}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">My orders</h1>
            <p className="text-sm text-[#637169] mt-1">Orders and reservations, from placed to paid.</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      <div className="mt-6">
        <OrderFlow />
      </div>

      {/* Status pills */}
      <div className="mt-6 flex flex-wrap gap-2">
        {STATUS_PILLS.map((p) => (
          <FilterPill
            key={p.key}
            label={p.key}
            count={counts[p.countKey]}
            active={status === p.key}
            onClick={() => changeFilter(setStatus)(p.key)}
          />
        ))}
      </div>

      {/* Search + filters */}
      <div className="mt-5 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search order number, crop or farm…"
            aria-label="Search orders"
            className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
          />
        </div>
        <FilterSelect label="Farm" value={farm} options={farmOptions} onChange={changeFilter(setFarm)} />
        <FilterSelect
          label="Date"
          value={dateRange}
          options={DATE_OPTIONS}
          onChange={(v) => changeFilter(setDateRange)(v as DateRange)}
        />
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className={`${cardClass} mt-6 p-6`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Order</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Farm</th>
                <th className="px-4 py-3">Quantity</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 rounded-r-[10px]">Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {items.map((o) => (
                <tr key={o.id} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                  <td className="px-4 py-4">
                    <p className="text-sm font-semibold text-[#1B2B22]">{o.orderNumber}</p>
                    <p className="text-xs text-[#637169] mt-0.5">{shortDate(o.createdAt)}</p>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-[10px] flex items-center justify-center text-sm font-bold shrink-0 ${cropTone(o.cropName)}`}
                      >
                        {o.cropName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1B2B22] truncate">
                          {o.cropName} · {o.grade}
                        </p>
                        <p className="text-xs text-[#637169] truncate">{o.listingCode}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{o.farmName}</td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">{quantityLabel(o)}</td>
                  <td className="px-4 py-4 text-sm font-semibold text-[#1B2B22] whitespace-nowrap">
                    {o.status === 'Reserved' ? '≈ ' : ''}
                    {formatRwf(o.total)}
                  </td>
                  <td className="px-4 py-4">
                    <StatusCell order={o} />
                  </td>
                  <td className="px-4 py-4">{renderActions(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading orders…</div>}
          {!loading && data && items.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">No orders match these filters.</div>
          )}
        </div>

        {/* Paging */}
        {totalCount > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#637169]">
            <span>
              Showing {firstRow}–{lastRow} of {totalCount}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="px-1">
                Page {page} of {Math.max(totalPages, 1)}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {cancelTarget && (
        <CancelOrderModal
          order={cancelTarget}
          quantityLabel={quantityLabel(cancelTarget)}
          onConfirm={handleCancel}
          onClose={() => setCancelTarget(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </BuyerLayout>
  );
};
