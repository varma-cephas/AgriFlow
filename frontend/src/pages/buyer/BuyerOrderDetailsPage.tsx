import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ClipboardCheck, Info, Phone, Scale, TriangleAlert, Truck } from 'lucide-react';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { DeliveryCheckModal } from '../../components/buyer/DeliveryCheckModal';
import { AddBuyerSideModal } from '../../components/buyer/AddBuyerSideModal';
import { RateFarmCard } from '../../components/buyer/RateFarmCard';
import { disputesApi } from '../../api/disputesApi';
import type { BuyerOrderDispute } from '../../types/dispute';
import { OUTCOME_LABELS } from '../../types/dispute';
import {
  cardClass,
  cropTone,
  formatQty,
  formatRwf,
  qtyWithUnit,
  STATUS_TONES,
} from '../../components/buyer/orderFormat';
import { buyerOrdersApi } from '../../api/buyerOrdersApi';
import type { BuyerOrderDetails, BuyerOrderItemDetail, DeliveryCheckLine } from '../../types/buyer';

// B5 · Order details & delivery check (AGRI-34)

const MAX_REASON = 300;
const MAX_NOTE = 300;

// ---------- Date helpers ----------

// The API sends UTC timestamps without a zone suffix; mark them as UTC so they show in local time.
function parseUtc(iso: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
}

// "2026-11-22" (date only) – parse as a local date so it never shifts a day.
function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const dayTime = (d: Date) =>
  `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

// ---------- Delivery check form ----------

interface CheckRow {
  accepted: string;
  rejected: string;
  reason: string;
}

type CheckForm = Record<number, CheckRow>;

function initialForm(items: BuyerOrderItemDetail[]): CheckForm {
  const form: CheckForm = {};
  for (const i of items) {
    if (i.status === 'Dispatched') {
      form[i.orderItemId] = { accepted: formatQty(i.qtyDispatched ?? 0), rejected: '0', reason: '' };
    }
  }
  return form;
}

// Returns the parsed number, or null when the text isn't a valid quantity (≥ 0, at most 2 decimals).
function parseQty(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Number(t);
}

// Rounded to cents so 0.1 + 0.2 style float noise never breaks "accepted + rejected = dispatched".
const cents = (n: number) => Math.round(n * 100);

interface RowError {
  field: 'qty' | 'reason';
  message: string;
}

function rowError(item: BuyerOrderItemDetail, row: CheckRow): RowError | null {
  const dispatched = item.qtyDispatched ?? 0;
  const accepted = parseQty(row.accepted);
  const rejected = parseQty(row.rejected);
  if (accepted === null || rejected === null)
    return { field: 'qty', message: 'Enter whole or decimal numbers (max 2 decimals).' };
  if (cents(accepted) + cents(rejected) !== cents(dispatched))
    return { field: 'qty', message: `Accepted + rejected must equal ${qtyWithUnit(dispatched, item.unit)}.` };
  if (rejected > 0 && !row.reason.trim()) return { field: 'reason', message: 'Give a reason for the rejected goods.' };
  return null;
}

// ---------- Presentational pieces ----------

const STEPS = ['Placed', 'Confirmed', 'Dispatched', 'Delivered & checked', 'Invoiced', 'Paid'];

function completedSteps(order: BuyerOrderDetails): number {
  if (order.status === 'Reserved' || order.status === 'Cancelled') return 0;
  if (order.invoice?.status === 'Paid') return 6;
  if (order.invoice) return 5;
  if (order.status === 'Delivered') return 4;
  if (order.status === 'Dispatched') return 3;
  if (order.status === 'Confirmed') return 2;
  return 1;
}

const ProgressSteps: React.FC<{ order: BuyerOrderDetails }> = ({ order }) => {
  const done = completedSteps(order);
  const cancelled = order.status === 'Cancelled';
  return (
    <ol className="mt-6 flex items-start overflow-x-auto pb-1">
      {STEPS.map((label, i) => {
        const isDone = i < done;
        const isCurrent = !cancelled && i === done;
        return (
          <li key={label} className={`flex items-start ${i < STEPS.length - 1 ? 'flex-1 min-w-[96px]' : ''}`}>
            <div className="flex flex-col items-center gap-2 shrink-0">
              <span
                className={`w-7 h-7 rounded-full text-xs font-semibold flex items-center justify-center border ${
                  isDone
                    ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
                    : isCurrent
                      ? 'bg-[#FFF3D6] border-[#9A6B12] text-[#9A6B12]'
                      : 'bg-[#F5F8F5] border-[#DDE5DE] text-[#637169]'
                }`}
              >
                {isDone ? <Check className="w-4 h-4" /> : i + 1}
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  isDone || isCurrent ? 'font-semibold text-[#1B2B22]' : 'text-[#637169]'
                }`}
              >
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <span className={`flex-1 h-0.5 mt-3.5 mx-2 ${i < done - 1 ? 'bg-[#1E6B45]' : 'bg-[#DDE5DE]'}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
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

const ItemCell: React.FC<{ item: BuyerOrderItemDetail }> = ({ item }) => (
  <div className="flex items-center gap-3 min-w-0">
    <div
      className={`w-9 h-9 rounded-[10px] flex items-center justify-center text-sm font-bold shrink-0 ${cropTone(item.cropName)}`}
    >
      {item.cropName.charAt(0).toUpperCase()}
    </div>
    <div className="min-w-0">
      <p className="text-sm font-semibold text-[#1B2B22]">
        {item.cropName} · {item.grade}
      </p>
      <p className="text-xs text-[#637169] capitalize">{item.unit}</p>
    </div>
  </div>
);

const SummaryRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex items-start justify-between gap-4 border-b border-[#DDE5DE] py-3.5 last:border-b-0">
    <dt className="text-sm text-[#637169]">{label}</dt>
    <dd className="text-sm font-semibold text-[#1B2B22] text-right">{value}</dd>
  </div>
);

const qtyInputClass = (invalid: boolean) =>
  `w-full rounded-[10px] border bg-white py-2.5 pl-3 pr-14 text-sm text-[#1B2B22] focus:outline-none focus:ring-1 ${
    invalid
      ? 'border-[#B3392F] focus:border-[#B3392F] focus:ring-[#B3392F]'
      : 'border-[#DDE5DE] focus:border-[#1E6B45] focus:ring-[#1E6B45]'
  }`;

const textInputClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] disabled:bg-[#F5F8F5]';

const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

// ---------- Page ----------

export const BuyerOrderDetailsPage: React.FC = () => {
  const { orderId: orderIdParam } = useParams();
  const orderId = /^[1-9]\d{0,9}$/.test(orderIdParam ?? '') ? Number(orderIdParam) : null;

  const [order, setOrder] = useState<BuyerOrderDetails | null>(null);
  const [loadError, setLoadError] = useState<{ status?: number; message: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState<CheckForm>({});
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 5000);
  }, []);

  const comingSoon = (label: string) => showToast(`${label} is coming soon.`);

  useEffect(() => {
    if (orderId === null) return;
    const controller = new AbortController();

    buyerOrdersApi
      .getOrderDetails(orderId, controller.signal)
      .then((result) => {
        setOrder(result);
        setLoadError(null);
        setForm(initialForm(result.items));
        setNote('');
        setShowErrors(false);
      })
      .catch((err: any) => {
        if (controller.signal.aborted) return;
        setLoadError({
          status: err.response?.status,
          message: err.response?.data?.message || 'Unable to load this order. Please try again.',
        });
      });

    return () => controller.abort();
  }, [orderId, reloadKey]);

  // Disputes the farm raised on this order (empty for most orders)
  const [disputes, setDisputes] = useState<BuyerOrderDispute[]>([]);
  const [answering, setAnswering] = useState<BuyerOrderDispute | null>(null);

  useEffect(() => {
    if (orderId === null) return;
    const controller = new AbortController();
    disputesApi
      .getBuyerOrderDisputes(orderId, controller.signal)
      .then(setDisputes)
      .catch(() => {
        if (!controller.signal.aborted) setDisputes([]);
      });
    return () => controller.abort();
  }, [orderId, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  // ---- not found / error / loading ----
  if (orderId === null || loadError?.status === 404) {
    return (
      <BuyerLayout breadcrumb="My orders" onComingSoon={comingSoon}>
        <BackLink />
        <div className={`${cardClass} mt-5 p-10 text-center`}>
          <p className="text-base font-bold text-[#1B2B22]">Order not found</p>
          <p className="mt-1 text-sm text-[#637169]">This order doesn't exist or belongs to another business.</p>
        </div>
      </BuyerLayout>
    );
  }

  if (!order) {
    return (
      <BuyerLayout breadcrumb="My orders" onComingSoon={comingSoon}>
        <BackLink />
        {loadError ? (
          <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
            <span>{loadError.message}</span>
            <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
              Retry
            </button>
          </div>
        ) : (
          <div className="py-20 text-center text-sm text-[#637169]">Loading order…</div>
        )}
      </BuyerLayout>
    );
  }

  // ---- derived values ----
  const items = order.items;
  const first = items[0];
  const checkItems = items.filter((i) => i.status === 'Dispatched');
  const canCheck = order.canCheckDelivery && checkItems.length > 0;
  const isChecked = order.status === 'Delivered' || order.invoice !== null;

  const errors: Record<number, RowError | null> = {};
  for (const i of checkItems) errors[i.orderItemId] = form[i.orderItemId] ? rowError(i, form[i.orderItemId]) : null;
  const formValid = checkItems.every((i) => !errors[i.orderItemId]);

  const lineFor = (i: BuyerOrderItemDetail) => {
    const row = form[i.orderItemId];
    return {
      item: i,
      accepted: parseQty(row?.accepted ?? '') ?? 0,
      rejected: parseQty(row?.rejected ?? '') ?? 0,
      reason: row?.reason.trim() ?? '',
    };
  };
  const lines = checkItems.map(lineFor);
  const invoiceAmount = lines.reduce((sum, l) => sum + l.accepted * l.item.unitPrice, 0);

  const updateRow = (item: BuyerOrderItemDetail, field: keyof CheckRow, value: string) => {
    setForm((prev) => {
      const row = { ...prev[item.orderItemId], [field]: value };
      // Keep accepted + rejected equal to the dispatched quantity while the buyer types.
      const dispatched = item.qtyDispatched ?? 0;
      const typed = parseQty(value);
      if ((field === 'accepted' || field === 'rejected') && typed !== null && typed <= dispatched) {
        const other = formatQty((cents(dispatched) - cents(typed)) / 100);
        if (field === 'accepted') row.rejected = other;
        else row.accepted = other;
      }
      return { ...prev, [item.orderItemId]: row };
    });
  };

  const openConfirm = () => {
    setShowErrors(true);
    if (formValid) setConfirming(true);
  };

  const handleSubmit = async () => {
    const trimmedNote = note.trim();
    const payload: DeliveryCheckLine[] = lines.map((l, idx) => ({
      orderItemId: l.item.orderItemId,
      qtyAccepted: l.accepted,
      qtyRejected: l.rejected,
      rejectReason: l.rejected > 0 ? l.reason : undefined,
      // One notes box on the page – sent once so it isn't repeated in the audit log.
      note: idx === 0 && trimmedNote ? trimmedNote : undefined,
    }));
    // Errors (400/409) are shown inside the pop-up, which catches them.
    const result = await buyerOrdersApi.submitDeliveryCheck(order.id, payload);
    setConfirming(false);
    showToast(`Delivery checked. Invoice ${result.invoiceNumber} for ${formatRwf(result.amount)} was created.`);
    reload();
  };

  const joinLabels = (parts: string[]) => (parts.length ? parts.join(' · ') : 'None');
  const multi = lines.length > 1;
  const acceptedLabel = joinLabels(
    lines.map((l) => (multi ? `${l.item.cropName} ` : '') + qtyWithUnit(l.accepted, l.item.unit)),
  );
  const rejectedLabel = joinLabels(
    lines
      .filter((l) => l.rejected > 0)
      .map(
        (l) =>
          `${multi ? `${l.item.cropName} ` : ''}${qtyWithUnit(l.rejected, l.item.unit)} · ${l.reason.toLowerCase()}`,
      ),
  );

  // ---- activity (newest first) ----
  const farmName = order.farm?.name ?? 'the farm';
  const confirmedInFull = items.every((i) => i.qtyConfirmed === null || i.qtyConfirmed >= i.qtyRequested);
  const activity = [
    order.timeline.deliveredAt && { label: 'Delivery checked by you', at: order.timeline.deliveredAt },
    order.timeline.dispatchedAt && { label: `Dispatched by ${farmName}`, at: order.timeline.dispatchedAt },
    order.timeline.confirmedAt && {
      label: confirmedInFull ? 'Confirmed in full' : 'Confirmed in part',
      at: order.timeline.confirmedAt,
    },
    { label: 'Order placed', at: order.timeline.placedAt },
  ].filter(Boolean) as { label: string; at: string }[];

  const subtitle = [
    first ? `${first.cropName} · Grade ${first.grade}` : null,
    items.length > 1 ? `+${items.length - 1} more` : null,
    order.farm?.name,
    `placed ${longDate(parseUtc(order.timeline.placedAt))}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <BuyerLayout breadcrumb={`My orders / ${order.orderNumber}`} onComingSoon={comingSoon}>
      <BackLink />

      {/* Header + progress */}
      <div className={`${cardClass} mt-5 p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-[#FFF3D6] text-[#9A6B12] flex items-center justify-center shrink-0">
              <Truck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Order {order.orderNumber}</h1>
                <StatusPill status={order.status} />
              </div>
              <p className="text-sm text-[#637169] mt-1">{subtitle}</p>
            </div>
          </div>

          {order.farm?.phone && (
            <a
              href={`tel:${order.farm.phone.replace(/\s+/g, '')}`}
              title={`Call ${order.farm.farmer} · ${order.farm.phone}`}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5]"
            >
              <Phone className="w-4 h-4" />
              Contact farm
            </a>
          )}
        </div>

        {order.status === 'Cancelled' ? (
          <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">This order was cancelled.</div>
        ) : (
          <ProgressSteps order={order} />
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        {/* Left column */}
        <div className={`${cardClass} p-6`}>
          {canCheck ? (
            <>
              <h2 className="text-base font-bold text-[#1B2B22]">Delivery check</h2>
              <p className="text-xs text-[#637169] mt-1">Count what arrived. You're invoiced only for what you accept.</p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left">
                  <thead>
                    <tr className="bg-[#F5F8F5]">
                      <th className={`${thClass} rounded-l-[10px]`}>Item</th>
                      <th className={thClass}>Dispatched</th>
                      <th className={`${thClass} w-[130px]`}>Accepted</th>
                      <th className={`${thClass} w-[130px]`}>Rejected</th>
                      <th className={`${thClass} rounded-r-[10px] w-[200px]`}>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkItems.map((i) => {
                      const row = form[i.orderItemId];
                      if (!row) return null;
                      const error = showErrors ? errors[i.orderItemId] : null;
                      const rejected = parseQty(row.rejected) ?? 0;
                      const unit = i.unit.endsWith('s') ? i.unit : `${i.unit}s`;
                      return (
                        <React.Fragment key={i.orderItemId}>
                          <tr className="align-middle">
                            <td className="px-4 pt-4 pb-2">
                              <ItemCell item={i} />
                            </td>
                            <td className="px-4 pt-4 pb-2 text-sm font-semibold text-[#1B2B22] whitespace-nowrap">
                              {qtyWithUnit(i.qtyDispatched ?? 0, i.unit)}
                            </td>
                            <td className="px-4 pt-4 pb-2">
                              <div className="relative">
                                <input
                                  inputMode="decimal"
                                  aria-label={`Accepted ${i.cropName}`}
                                  value={row.accepted}
                                  onChange={(e) => updateRow(i, 'accepted', e.target.value)}
                                  className={qtyInputClass(error?.field === 'qty')}
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#637169]">
                                  {unit}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 pt-4 pb-2">
                              <div className="relative">
                                <input
                                  inputMode="decimal"
                                  aria-label={`Rejected ${i.cropName}`}
                                  value={row.rejected}
                                  onChange={(e) => updateRow(i, 'rejected', e.target.value)}
                                  className={qtyInputClass(error?.field === 'qty')}
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#637169]">
                                  {unit}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 pt-4 pb-2">
                              <input
                                aria-label={`Reject reason ${i.cropName}`}
                                value={row.reason}
                                maxLength={MAX_REASON}
                                disabled={rejected === 0}
                                onChange={(e) => updateRow(i, 'reason', e.target.value)}
                                placeholder={rejected === 0 ? '—' : 'e.g. Damaged in transit'}
                                className={`${textInputClass} ${
                                  error?.field === 'reason' ? 'border-[#B3392F] focus:border-[#B3392F] focus:ring-[#B3392F]' : ''
                                }`}
                              />
                            </td>
                          </tr>
                          <tr className="border-b border-[#DDE5DE]">
                            <td colSpan={5} className="px-4 pb-3">
                              {error && <p className="text-xs text-[#B3392F]">{error.message}</p>}
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <label htmlFor="delivery-note" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
                Notes for the farm (optional)
              </label>
              <textarea
                id="delivery-note"
                rows={3}
                maxLength={MAX_NOTE}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything the farm should know about this delivery…"
                className={`${textInputClass} resize-none px-4 py-3`}
              />
              <p className="mt-1 text-right text-[11px] text-[#637169]">
                {note.length}/{MAX_NOTE}
              </p>

              <div className="mt-3 rounded-xl border border-[#C9D9F2] bg-[#EEF3FC] px-4 py-3.5 flex items-start gap-3">
                <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  {lines.length === 1 ? (
                    <p className="text-sm font-semibold text-[#1B2B22]">
                      Invoice: {qtyWithUnit(lines[0].accepted, lines[0].item.unit)} ×{' '}
                      {formatRwf(lines[0].item.unitPrice)} = {formatRwf(invoiceAmount)}
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-[#1B2B22]">Invoice: {formatRwf(invoiceAmount)}</p>
                      <ul className="mt-1 text-xs text-[#1B2B22]">
                        {lines.map((l) => (
                          <li key={l.item.orderItemId}>
                            {l.item.cropName}: {qtyWithUnit(l.accepted, l.item.unit)} × {formatRwf(l.item.unitPrice)}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="mt-0.5 text-xs text-[#637169]">
                    Rejected goods are not billed and do not return to the farm's stock.
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => comingSoon('Report a problem')}
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] cursor-pointer"
                >
                  <TriangleAlert className="w-4 h-4" />
                  Report a problem
                </button>
                <button
                  type="button"
                  onClick={openConfirm}
                  disabled={showErrors && !formValid}
                  className="inline-flex items-center gap-2 rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  Submit delivery check
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="text-base font-bold text-[#1B2B22]">{isChecked ? 'Delivery check' : 'Items'}</h2>
              <p className="text-xs text-[#637169] mt-1">
                {isChecked
                  ? 'What you accepted on arrival. You are invoiced only for accepted goods.'
                  : order.status === 'Cancelled'
                    ? 'Items on this order.'
                    : 'You can check the delivery once the farm dispatches it.'}
              </p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[600px] text-left">
                  <thead>
                    <tr className="bg-[#F5F8F5]">
                      <th className={`${thClass} rounded-l-[10px]`}>Item</th>
                      <th className={thClass}>Ordered</th>
                      <th className={thClass}>{isChecked ? 'Dispatched' : 'Confirmed'}</th>
                      {isChecked && <th className={thClass}>Accepted</th>}
                      <th className={`${thClass} rounded-r-[10px]`}>{isChecked ? 'Rejected' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.orderItemId} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                        <td className="px-4 py-4">
                          <ItemCell item={i} />
                        </td>
                        <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                          {qtyWithUnit(i.qtyRequested, i.unit)}
                        </td>
                        <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                          {isChecked
                            ? i.qtyDispatched !== null
                              ? qtyWithUnit(i.qtyDispatched, i.unit)
                              : '—'
                            : i.qtyConfirmed !== null
                              ? qtyWithUnit(i.qtyConfirmed, i.unit)
                              : '—'}
                        </td>
                        {isChecked && (
                          <td className="px-4 py-4 text-sm font-semibold text-[#1E6B45] whitespace-nowrap">
                            {i.qtyAccepted !== null ? qtyWithUnit(i.qtyAccepted, i.unit) : '—'}
                          </td>
                        )}
                        <td className="px-4 py-4 text-sm text-[#1B2B22]">
                          {isChecked ? (
                            i.qtyRejected ? (
                              <>
                                <span className="font-semibold text-[#B3392F]">{qtyWithUnit(i.qtyRejected, i.unit)}</span>
                                {i.rejectReason && <p className="text-xs text-[#637169] mt-0.5">{i.rejectReason}</p>}
                              </>
                            ) : (
                              'None'
                            )
                          ) : (
                            <StatusPill status={i.status} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {disputes.map((d) => (
                <div
                  key={d.dispute.id}
                  className={`mt-5 rounded-xl border px-4 py-3.5 flex items-start gap-3 ${
                    d.dispute.status === 'Open' ? 'border-[#F0DDA8] bg-[#FFF8E6]' : 'border-[#CFE3D6] bg-[#EEF7F1]'
                  }`}
                >
                  <Scale
                    className={`w-5 h-5 shrink-0 mt-0.5 ${d.dispute.status === 'Open' ? 'text-[#9A6B12]' : 'text-[#1E6B45]'}`}
                  />
                  <div className="flex-1 min-w-0">
                    {d.dispute.status === 'Open' ? (
                      <>
                        <p className="text-sm font-semibold text-[#1B2B22]">
                          {d.farmName} disputes your check on {d.cropName} ({qtyWithUnit(d.qtyRejected ?? 0, d.unit)}{' '}
                          rejected)
                        </p>
                        {d.dispute.farmerStatement && (
                          <p className="mt-1 text-xs text-[#637169]">Farm: “{d.dispute.farmerStatement}”</p>
                        )}
                        {d.dispute.buyerStatement && (
                          <p className="mt-1 text-xs text-[#637169]">You: “{d.dispute.buyerStatement}”</p>
                        )}
                        <p className="mt-1 text-xs text-[#637169]">An admin will decide.</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-[#1B2B22]">
                          Dispute resolved · {d.dispute.outcome ? OUTCOME_LABELS[d.dispute.outcome] : 'Resolved'}
                          {d.dispute.billedQty !== null && ` · billed ${qtyWithUnit(d.dispute.billedQty, d.unit)}`}
                        </p>
                        {d.dispute.resolutionNote && (
                          <p className="mt-1 text-xs text-[#637169]">Admin note: {d.dispute.resolutionNote}</p>
                        )}
                      </>
                    )}
                  </div>
                  {d.dispute.status === 'Open' && (
                    <button
                      type="button"
                      onClick={() => setAnswering(d)}
                      className="shrink-0 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 text-xs font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] cursor-pointer"
                    >
                      {d.dispute.buyerStatement ? 'Edit your side' : 'Add your side'}
                    </button>
                  )}
                </div>
              ))}

              {order.invoice && (
                <div className="mt-5 rounded-xl border border-[#C9D9F2] bg-[#EEF3FC] px-4 py-3.5 flex items-start gap-3">
                  <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#1B2B22]">
                      Invoice {order.invoice.invoiceNumber} · {formatRwf(order.invoice.amount)} ·{' '}
                      {order.invoice.status}
                    </p>
                    <p className="mt-0.5 text-xs text-[#637169]">
                      {order.invoice.status === 'Paid'
                        ? 'Paid. Thank you.'
                        : `Due ${longDate(parseDay(order.invoice.dueDate))}.`}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-6">
          <RateFarmCard orderId={orderId} reloadKey={reloadKey} className={cardClass} />
          <div className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">Order summary</h2>
            <dl className="mt-3">
              {items.length === 1 && first && (
                <>
                  <SummaryRow label="Unit price" value={`${formatRwf(first.unitPrice)} / ${first.unit}`} />
                  <SummaryRow label="Ordered" value={qtyWithUnit(first.qtyRequested, first.unit)} />
                  <SummaryRow
                    label="Confirmed by farm"
                    value={first.qtyConfirmed !== null ? qtyWithUnit(first.qtyConfirmed, first.unit) : '—'}
                  />
                </>
              )}
              {order.timeline.dispatchedAt && (
                <SummaryRow label="Dispatched" value={longDate(parseUtc(order.timeline.dispatchedAt))} />
              )}
              {order.vehicleInfo && <SummaryRow label="Vehicle" value={order.vehicleInfo} />}
              {order.deliveryDate && <SummaryRow label="Delivery date" value={longDate(parseDay(order.deliveryDate))} />}
              <SummaryRow label="Delivery address" value={order.deliveryAddress} />
              {order.farm && (
                <SummaryRow
                  label="Farm"
                  value={
                    <>
                      {order.farm.name}
                      <span className="block text-xs font-normal text-[#637169]">
                        {order.farm.farmer} · {order.farm.district}
                        {order.farm.phone ? ` · ${order.farm.phone}` : ''}
                      </span>
                    </>
                  }
                />
              )}
              <SummaryRow label="Order value" value={formatRwf(order.totalAmount)} />
            </dl>
          </div>

          <div className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">Activity</h2>
            <ul className="mt-4 flex flex-col gap-4">
              {activity.map((a) => (
                <li key={a.label} className="flex items-start gap-3">
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-[#1E6B45] shrink-0" />
                  <div>
                    <p className="text-sm text-[#1B2B22]">{a.label}</p>
                    <p className="text-xs text-[#637169] mt-0.5">{dayTime(parseUtc(a.at))}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {confirming && (
        <DeliveryCheckModal
          orderNumber={order.orderNumber}
          acceptedLabel={acceptedLabel}
          rejectedLabel={rejectedLabel}
          invoiceAmountLabel={formatRwf(invoiceAmount)}
          onConfirm={handleSubmit}
          onClose={() => setConfirming(false)}
        />
      )}

      {answering && (
        <AddBuyerSideModal
          orderNumber={order.orderNumber}
          item={answering}
          onConfirm={async (statement) => {
            await disputesApi.addBuyerStatement(answering.dispute.id, statement);
            setAnswering(null);
            showToast('Your side was sent. An admin will decide.');
            reload();
          }}
          onClose={() => setAnswering(null)}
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
    </BuyerLayout>
  );
};

const BackLink: React.FC = () => (
  <Link
    to="/buyer/orders"
    className="inline-flex items-center gap-2 text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline"
  >
    <ArrowLeft className="w-4 h-4" />
    Back to my orders
  </Link>
);
