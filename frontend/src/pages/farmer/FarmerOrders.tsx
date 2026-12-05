import { useCallback, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Ban, CalendarDays, CircleCheck, Download, TriangleAlert, Truck, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { farmerOrdersApi, farmerOrdersError } from '../../api/farmerOrdersApi';
import type { FarmerOrder, OrderChange, OrderFilter } from '../../api/farmerOrdersApi';
import { disputesApi } from '../../api/disputesApi';
import type { FarmerDisputableItem } from '../../types/dispute';
import { OUTCOME_LABELS } from '../../types/dispute';
import { RaiseDisputeModal } from '../../components/farmer/RaiseDisputeModal';
import { Avatar, Badge, Modal, useFarmerQuery } from './farmerUi';
import './farmerUi.css';
import './farmerOrders.css';

const filters = [
  { value: 'ToConfirm', label: 'To confirm', count: 'toConfirm' },
  { value: 'Reserved', label: 'Reserved', count: 'reserved' },
  { value: 'Confirmed', label: 'Confirmed', count: 'confirmed' },
  { value: 'Dispatched', label: 'Dispatched', count: 'dispatched' },
  { value: 'Delivered', label: 'Delivered', count: 'delivered' },
  { value: 'Cancelled', label: 'Cancelled', count: 'cancelled' },
] as const;

const outcomes = { confirm: 'confirmed', dispatch: 'marked dispatched', cancel: 'cancelled' };
const statusTone = { Placed: 'amber', Reserved: 'blue', Confirmed: 'green', Dispatched: 'blue', Delivered: 'green', Cancelled: 'red' };
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
const money = (value: number) => 'RWF ' + formatNumber(value);
const compactMoney = (value: number) => 'RWF ' + new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const quantity = (value: number, unit: string) => formatNumber(value) + ' ' + plural(unit, value);
const plural = (unit: string, value: number) => value === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : unit + 's';
const statusLabel = (status: FarmerOrder['status']) => status === 'Placed' ? 'To confirm' : status;
const shortDate = (value: string) => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const crop = (order: FarmerOrder) => order.item.cropName;

function exportOrders(orders: FarmerOrder[]) {
  const rows = [
    ['Order', 'Buyer', 'City', 'Listing', 'Crop', 'Grade', 'Requested', 'Confirmed', 'Dispatched', 'Unit', 'Value (RWF)', 'Deliver by', 'Status'],
    ...orders.map(order => [order.orderNumber, order.buyer.business, order.buyer.city, order.item.listingCode, order.item.cropName,
      order.item.grade, order.requestedQty, order.confirmedQty, order.dispatchedQty, order.item.unit, order.valueRwf,
      order.deliverBy?.slice(0, 10), statusLabel(order.status)]),
  ];
  const csv = rows.map(row => row.map(value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'agriflow-orders.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FarmerOrdersPage() {
  return <div className="farmer-orders space-y-5"><FarmerOrders /></div>;
}

export function FarmerOrders({ farmerId }: { farmerId?: number }) {
  const [params, setParams] = useSearchParams();
  const filter: OrderFilter = filters.find(tab => tab.value === params.get('status'))?.value ?? 'ToConfirm';
  const [selection, setSelection] = useState<{ action: OrderChange['action']; order: FarmerOrder; partial?: boolean }>();
  const [notice, setNotice] = useState('');
  const load = useCallback((signal: AbortSignal) => farmerOrdersApi.list(filter, farmerId, signal), [filter, farmerId]);
  const { data, error, status, retry } = useFarmerQuery(load);
  const loadError = status === 404 ? 'The farmer orders API is unavailable on this server.' : error ? farmerOrdersError(error) : '';
  const rows = data?.orders;
  const invoices = data?.totals.paidInvoicesThisMonth ?? 0;

  // Delivered items with a rejected quantity, keyed by order item id (only needed on the Delivered tab)
  const [disputing, setDisputing] = useState<FarmerDisputableItem>();
  const loadDisputes = useCallback((signal: AbortSignal) =>
    filter === 'Delivered' ? disputesApi.getFarmerDisputes(farmerId, signal) : Promise.resolve([]), [filter, farmerId]);
  const disputes = useFarmerQuery(loadDisputes);
  const disputable = new Map((disputes.data ?? []).map(item => [item.orderItemId, item]));

  return <>
    <div className="aw-heading-row aw-page-heading">
      <div className="aw-person">
        <span className="aw-symbol aw-green"><Truck size={23} /></span>
        <div>
          {farmerId === undefined && <h1 className="text-[28px] font-bold tracking-tight">Sales &amp; orders</h1>}
          <p className="aw-muted text-sm">Confirm what you can supply, then mark orders dispatched. Buyers check quantities on delivery.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {farmerId === undefined && <Link className="aw-button" to="/farmer/invoices"><Wallet size={16} /> Invoices &amp; payments</Link>}
        <button type="button" className="aw-button" disabled={!rows?.length} onClick={() => rows && exportOrders(rows)}><Download size={16} /> Export CSV</button>
      </div>
    </div>

    <div className="aw-metrics">
      {[
        { icon: Truck, tone: 'blue', label: 'To confirm', value: data?.counts.toConfirm, note: data && 'Worth ' + compactMoney(data.totals.toConfirmValueRwf) },
        { icon: CircleCheck, tone: 'green', label: 'Confirmed', value: data?.counts.confirmed, note: 'Ready to dispatch' },
        { icon: Truck, tone: 'amber', label: 'Dispatched', value: data?.counts.dispatched, note: 'Awaiting buyer check' },
        { icon: Wallet, tone: 'purple', label: 'Paid this month', value: data && compactMoney(data.totals.paidThisMonthRwf), note: data && invoices + (invoices === 1 ? ' invoice' : ' invoices') },
      ].map(metric => <div key={metric.label} className="aw-card fw-kpi">
        <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={19} /></span>
        <div><small>{metric.label}</small><strong>{metric.value ?? '—'}</strong>{metric.note && <small>{metric.note}</small>}</div>
      </div>)}
    </div>

    <nav className="aw-tabs" aria-label="Order status filters">
      {filters.map(tab => <button type="button" key={tab.value} aria-pressed={filter === tab.value}
        onClick={() => setParams(previous => {
          const next = new URLSearchParams(previous);
          next.set('status', tab.value);
          return next;
        })}>
        {tab.label}{data && <span className="ml-1.5 tabular-nums opacity-75">{data.counts[tab.count]}</span>}
      </button>)}
    </nav>
    {notice && <p role="status" className="rounded-[10px] bg-[#e3f1e7] px-3 py-2 text-sm text-[#1e6b45]">{notice}</p>}

    <section className="aw-card" aria-label="Order items">
      {loadError && <div role="alert" className="aw-empty">{loadError} <button type="button" className="aw-button" onClick={retry}>Retry</button></div>}
      {!data && !loadError && <p role="status" className="aw-empty">Loading orders…</p>}
      {rows?.length === 0 && <p className="aw-empty">No orders with this status.</p>}
      {!!rows?.length && <div className="aw-table-wrap fw-order-table" role="region" aria-label="Order results" tabIndex={0}>
        <table className="aw-table">
          <thead><tr>{['Order', 'Buyer', 'Item', 'Requested', 'Value', 'Deliver by', 'Status', 'Action'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((order, index) => {
            const reserved = order.status === 'Reserved';
            const canConfirm = order.status === 'Placed';
            const canDispatch = order.status === 'Confirmed';
            const rejected = order.status === 'Delivered' ? disputable.get(order.itemId) : undefined;
            const dispute = rejected?.dispute;
            return <tr key={order.itemId}>
              <td><strong>{order.orderNumber}</strong>
                <small>{reserved && order.reservedAt ? 'Reserved ' + shortDate(order.reservedAt) : 'Placed ' + shortDate(order.createdAt)}</small></td>
              <td><div className="aw-person"><Avatar name={order.buyer.business} tone={['blue', 'purple', 'green'][index % 3]} /><span><strong>{order.buyer.business}</strong><small>{order.buyer.city}</small></span></div></td>
              <td><strong>{crop(order)} · {order.item.grade}</strong><small>{order.item.listingCode}</small></td>
              <td>
                <div>{quantity(order.requestedQty, order.item.unit)}</div>
                {order.confirmedQty != null && order.confirmedQty !== order.requestedQty && <small>{quantity(order.confirmedQty, order.item.unit)} confirmed</small>}
              </td>
              <td className="tabular-nums"><strong>{money(order.valueRwf)}</strong></td>
              <td>{order.deliverBy ? shortDate(order.deliverBy) : '—'}</td>
              <td><Badge tone={statusTone[order.status]}>{statusLabel(order.status)}</Badge>
                {reserved && <small className="mt-1">Confirms at harvest</small>}
                {order.vehicleInfo && <small className="mt-1">{order.vehicleInfo}</small>}
                {rejected && <small className="mt-1 text-[#b3392f]">{quantity(rejected.qtyRejected ?? 0, order.item.unit)} rejected</small>}</td>
              <td><div className="grid justify-items-start gap-1">
                {canConfirm && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order })}>Confirm</button>}
                {canConfirm && order.requestedQty > 0.01 && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order, partial: true })}>Partly confirm</button>}
                {canDispatch && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'dispatch', order })}>Mark dispatched</button>}
                {(canConfirm || canDispatch) && <button type="button" className="aw-text-link fw-cancel" onClick={() => setSelection({ action: 'cancel', order })}>Cancel</button>}
                {reserved && <Link className="aw-text-link" to="/farmer/listings">View</Link>}
                {rejected && dispute?.status === 'Open' && <Badge tone="amber">Dispute open</Badge>}
                {rejected && dispute?.status === 'Resolved' && <>
                  <Badge tone="green">Dispute resolved</Badge>
                  {dispute.outcome && <small>{OUTCOME_LABELS[dispute.outcome]}{dispute.billedQty != null && ' · billed ' + quantity(dispute.billedQty, order.item.unit)}</small>}
                </>}
                {rejected && !dispute && <button type="button" className="aw-text-link" onClick={() => setDisputing(rejected)}>Dispute</button>}
                {!canConfirm && !canDispatch && !reserved && !rejected && <span className="aw-muted">—</span>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    </section>

    {filter === 'ToConfirm' && <aside className="aw-notice fw-banner">
      <TriangleAlert size={18} /><div><strong>Can’t supply the full quantity?</strong>
        <p>Use Partly confirm. The buyer is told straight away and only pays for what you confirm. The rest goes back to your listing.</p></div>
    </aside>}

    {disputing && <RaiseDisputeModal item={disputing} farmerId={farmerId} onClose={() => setDisputing(undefined)}
      onSaved={() => {
        setDisputing(undefined);
        setNotice('Dispute on order ' + disputing.orderNumber + ' sent to the admin.');
        disputes.retry();
      }} />}

    {selection && <OrderDialog {...selection} farmerId={farmerId} onClose={() => setSelection(undefined)}
      onSaved={() => {
        setSelection(undefined);
        setNotice('Order ' + selection.order.orderNumber + ' ' + outcomes[selection.action] + '.');
        retry();
      }} />}
  </>;
}

const fieldClass = 'w-full rounded-[10px] border border-[#dde5de] bg-white px-3 py-2.5 font-normal focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]';

function OrderDialog({ action, order, partial = false, farmerId, onClose, onSaved }: {
  action: OrderChange['action']; order: FarmerOrder; partial?: boolean; farmerId?: number; onClose: () => void; onSaved: () => void;
}) {
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Kigali' }));
  const previousDate = order.deliverBy?.slice(0, 10);
  const [date, setDate] = useState(previousDate && previousDate >= today ? previousDate : today);
  const [amount, setAmount] = useState(partial ? '' : String(order.requestedQty));
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const amountNumber = Number(amount);
  const maximum = partial ? Math.round(order.requestedQty * 100 - 1) / 100 : order.requestedQty;
  const validAmount = amountNumber >= 0.01 && amountNumber <= maximum && /^\d*(\.\d{1,2})?$/.test(amount);
  const returned = order.requestedQty - amountNumber;
  const unit = order.item.unit;
  const supplied = order.confirmedQty ?? order.requestedQty;

  const header = {
    confirm: {
      title: 'Confirm order ' + order.orderNumber, icon: <CircleCheck size={22} />, tone: 'green',
      subtitle: `${order.buyer.business} requested ${quantity(order.requestedQty, unit)} of ${crop(order)} (Grade ${order.item.grade})${order.deliverBy ? ' by ' + shortDate(order.deliverBy) : ''}.`,
    },
    dispatch: {
      title: 'Mark ' + order.orderNumber + ' as dispatched?', icon: <Truck size={22} />, tone: 'green',
      subtitle: `${quantity(supplied, unit)} of ${crop(order)} to ${order.buyer.business}. The buyer will be asked to check quantities on delivery.`,
    },
    cancel: {
      title: 'Cancel order ' + order.orderNumber + '?', icon: <Ban size={22} />, tone: 'red',
      subtitle: `${order.buyer.business} will be notified straight away. ${quantity(supplied, unit)} of ${crop(order)} go back to listing ${order.item.listingCode}. This can’t be undone.`,
    },
  }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (action === 'confirm' && (!validAmount || !date || date < today)) {
      setError('Enter a quantity within the requested amount and a delivery date from today onward.');
      return;
    }
    if (action === 'cancel' && !details.trim()) {
      setError('Enter a reason for the buyer.');
      return;
    }
    const change: OrderChange = action === 'confirm'
      ? { action, body: { quantityToSupply: amountNumber, deliveryDate: date } }
      : action === 'dispatch'
        ? { action, body: { vehicleInfo: details.trim() || undefined } }
        : { action, body: { reason: details.trim() } };
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      await farmerOrdersApi.update(order.itemId, change, farmerId);
      onSaved();
    } catch (failure) {
      setError(farmerOrdersError(failure));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return <Modal title={header.title} subtitle={header.subtitle} icon={header.icon} tone={header.tone}
    onClose={() => { if (!busy.current) onClose(); }}>
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="grid gap-4">
        {action === 'confirm' && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              <span>Quantity you can supply<span className="aw-required">*</span></span>
              <span className="relative block">
                <input className={fieldClass + ' pr-24'} type="number" min="0.01" max={maximum} step="0.01" required readOnly={!partial}
                  autoFocus={partial} value={amount} onChange={event => setAmount(event.target.value)} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-normal text-[#637169]">of {quantity(order.requestedQty, unit)}</span>
              </span>
            </label>
            <label className="grid gap-1.5">
              <span>Delivery date<span className="aw-required">*</span></span>
              <span className="relative block">
                <CalendarDays size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#637169]" />
                <input className={fieldClass + ' pl-9'} type="date" min={today} required autoFocus={!partial} value={date} onChange={event => setDate(event.target.value)} />
              </span>
            </label>
          </div>
          {validAmount && partial && <div className="aw-notice fw-banner" aria-live="polite">
            <TriangleAlert size={18} /><div>
              <strong>Partial confirmation: {formatNumber(amountNumber)} of {quantity(order.requestedQty, unit)} · {money(amountNumber * order.unitPriceRwf)}</strong>
              <p>The buyer is notified now and pays only for {quantity(amountNumber, unit)}. {quantity(returned, unit)} return to listing {order.item.listingCode}.</p>
            </div>
          </div>}
        </>}
        {action === 'dispatch' && <label className="grid gap-1.5">
          Vehicle and driver (optional)
          <input className={fieldClass} maxLength={100} placeholder="e.g. RAD 452 B · driver name" value={details} onChange={event => setDetails(event.target.value)} />
        </label>}
        {action === 'cancel' && <label className="grid gap-1.5">
          <span>Reason for the buyer<span className="aw-required">*</span></span>
          <input className={fieldClass} required maxLength={500} value={details} onChange={event => setDetails(event.target.value)} />
        </label>}
      </fieldset>
      {error && <p className="mt-3 text-sm text-[#b3392f]" role="alert">{error}</p>}
      <footer>
        <button type="button" className="aw-button" disabled={saving} onClick={onClose}>{action === 'cancel' ? 'Keep order' : 'Cancel'}</button>
        <button type="submit" className={'aw-button ' + (action === 'cancel' ? 'aw-danger' : 'aw-primary')} disabled={saving}>
          {action === 'dispatch' && <Truck size={16} />}
          {saving ? 'Saving…'
            : action === 'confirm' ? (validAmount ? 'Confirm ' + quantity(amountNumber, unit) : 'Confirm')
            : action === 'dispatch' ? 'Mark dispatched' : 'Cancel order'}
        </button>
      </footer>
    </form>
  </Modal>;
}
