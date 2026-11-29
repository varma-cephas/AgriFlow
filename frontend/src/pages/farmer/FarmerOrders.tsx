import { useCallback, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CircleCheck, Download, RefreshCw, TriangleAlert, Truck, Wallet } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { farmerOrdersApi, farmerOrdersError } from '../../api/farmerOrdersApi';
import type { FarmerOrder, OrderChange, OrderFilter } from '../../api/farmerOrdersApi';
import { Avatar, Badge, dateLabel, Modal, SearchField, useAgentQuery } from '../agent/agentUi';
import '../agent/agent.css';
import './farmerOrders.css';

const filters = [
  { value: 'ToConfirm', label: 'To confirm', count: 'toConfirm' },
  { value: 'Confirmed', label: 'Confirmed', count: 'confirmed' },
  { value: 'Dispatched', label: 'Dispatched', count: 'dispatched' },
  { value: 'Delivered', label: 'Delivered', count: 'delivered' },
  { value: 'Cancelled', label: 'Cancelled', count: 'cancelled' },
  { value: 'Reserved', label: 'Reserved' },
  { value: 'All', label: 'All', count: 'total' },
] as const;

const actions = { confirm: 'Confirm', dispatch: 'Mark dispatched', cancel: 'Cancel order' };
const outcomes = { confirm: 'confirmed', dispatch: 'dispatched', cancel: 'cancelled' };
const statusTone = { Placed: 'amber', Reserved: 'blue', Confirmed: 'green', Dispatched: 'blue', Delivered: 'green', Cancelled: 'red' };
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
const money = (value: number) => 'RWF ' + formatNumber(value);
const quantity = (value: number, unit: string) => formatNumber(value) + ' ' + unit;
const statusLabel = (status: FarmerOrder['status']) => status === 'Placed' ? 'To confirm' : status;

function exportOrders(orders: FarmerOrder[]) {
  const rows = [
    ['Order', 'Buyer', 'City', 'Listing', 'Crop ID', 'Grade', 'Requested', 'Confirmed', 'Dispatched', 'Unit', 'Value (RWF)', 'Deliver by', 'Status'],
    ...orders.map(order => [order.orderNumber, order.buyer.business, order.buyer.city, order.item.listingCode, order.item.cropId,
      order.item.grade, order.requestedQty, order.confirmedQty, order.dispatchedQty, order.item.unit, order.valueRwf,
      order.deliverBy?.slice(0, 10), statusLabel(order.status)]),
  ];
  const csv = rows.map(row => row.map(value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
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
  const search = params.get('search') ?? '';
  const [selection, setSelection] = useState<{ action: OrderChange['action']; order: FarmerOrder; partial?: boolean }>();
  const [notice, setNotice] = useState('');
  const load = useCallback((signal: AbortSignal) => farmerOrdersApi.list(filter, farmerId, signal), [filter, farmerId]);
  const { data, error, status, retry } = useAgentQuery(load);
  const loadError = status === 404 ? 'The farmer orders API is unavailable on this server.' : error ? farmerOrdersError(error) : '';
  const rows = data?.orders.filter(order =>
    [order.orderNumber, order.buyer.business, order.buyer.city, order.item.listingCode]
      .some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));

  return <>
    <div className="aw-heading-row aw-page-heading">
      <div className="aw-person">
        <span className="aw-symbol aw-green"><Truck size={23} /></span>
        <div>{farmerId === undefined && <h1 className="text-2xl font-bold tracking-tight">Sales &amp; orders</h1>}<p className="aw-muted text-sm">Confirm what you can supply, then mark orders as dispatched.</p></div>
      </div>
      <button type="button" className="aw-button" disabled={!rows?.length} onClick={() => rows && exportOrders(rows)}><Download size={16} /> Export CSV</button>
    </div>
    <div className="aw-metrics">
      {[
        { icon: Truck, tone: 'blue', label: 'To confirm', value: data?.counts.toConfirm, note: data && 'Worth ' + money(data.totals.toConfirmValueRwf) },
        { icon: CircleCheck, tone: 'green', label: 'Confirmed', value: data?.counts.confirmed, note: 'Ready to dispatch' },
        { icon: Truck, tone: 'amber', label: 'Dispatched', value: data?.counts.dispatched, note: 'Awaiting delivery' },
        { icon: Wallet, tone: 'purple', label: 'Paid this month', value: data && money(data.totals.paidThisMonthRwf) },
      ].map(metric => <div key={metric.label} className="aw-card fw-kpi">
        <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={19} /></span>
        <div><small>{metric.label}</small><strong>{metric.value ?? '—'}</strong>{metric.note && <small>{metric.note}</small>}</div>
      </div>)}
    </div>
      <div className="aw-heading-row gap-3 flex-wrap">
        <nav className="aw-tabs" aria-label="Order status filters">
          {filters.map(tab => <button type="button" key={tab.value} aria-pressed={filter === tab.value}
            onClick={() => setParams(previous => {
              const next = new URLSearchParams(previous);
              next.set('status', tab.value);
              return next;
            })}>
            {tab.label}{data && 'count' in tab && <span className="ml-1.5 tabular-nums opacity-75">{data.counts[tab.count]}</span>}
          </button>)}
        </nav>
        <button className="aw-button" type="button" onClick={retry}><RefreshCw size={15} /> Refresh</button>
      </div>
      {notice && <p role="status" className="rounded-lg bg-agri-50 px-3 py-2 text-agri-800">{notice}</p>}
    <section className="aw-card" aria-label="Order items">
      <div className="mb-4 max-w-sm">
        <SearchField label="Search order, buyer or listing" value={search} onChange={value => setParams(previous => {
          const next = new URLSearchParams(previous);
          if (value) next.set('search', value);
          else next.delete('search');
          return next;
        }, { replace: true })} />
      </div>
      {loadError && <div role="alert" className="aw-empty">{loadError} <button type="button" className="aw-button" onClick={retry}>Retry</button></div>}
      {!data && !loadError && <p role="status" className="aw-empty">Loading orders…</p>}
      {rows?.length === 0 && <p className="aw-empty">No order items match {search ? 'your search' : 'this status'}.</p>}
      {!!rows?.length && <div className="aw-table-wrap fw-order-table" role="region" aria-label="Order results" tabIndex={0}>
        <table className="aw-table">
          <thead><tr>{['Order', 'Buyer', 'Item', 'Requested', 'Value', 'Deliver by', 'Status', 'Action'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((order, index) => {
            const canConfirm = order.status === 'Placed' || order.status === 'Reserved';
            const canDispatch = order.status === 'Confirmed';
            return <tr key={order.itemId}>
              <td><strong>{order.orderNumber}</strong>{order.createdAt && <small>{dateLabel(order.createdAt)}</small>}</td>
              <td><div className="aw-person"><Avatar name={order.buyer.business} tone={['blue', 'purple', 'green'][index % 3]} /><span><strong>{order.buyer.business}</strong><small>{order.buyer.city}</small></span></div></td>
              <td><strong>Crop #{order.item.cropId} · {order.item.grade}</strong><small>{order.item.listingCode}</small></td>
              <td>
                <div>{quantity(order.requestedQty, order.item.unit)}</div>
                {order.confirmedQty != null && <small>{quantity(order.confirmedQty, order.item.unit)} confirmed</small>}
                {order.dispatchedQty != null && <small>{quantity(order.dispatchedQty, order.item.unit)} dispatched</small>}
              </td>
              <td className="tabular-nums"><strong>{money(order.valueRwf)}</strong></td>
              <td>{order.deliverBy ? dateLabel(order.deliverBy) : '—'}</td>
              <td><Badge tone={statusTone[order.status]}>{statusLabel(order.status)}</Badge>{order.vehicleInfo && <small className="mt-1">{order.vehicleInfo}</small>}</td>
              <td><div className="grid justify-items-start gap-1">
                {canConfirm && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order })}>Confirm</button>}
                {canConfirm && order.requestedQty > 0.01 && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order, partial: true })}>Partly confirm</button>}
                {canDispatch && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'dispatch', order })}>Mark dispatched</button>}
                {(canConfirm || canDispatch) && <button type="button" className="aw-text-link fw-cancel" onClick={() => setSelection({ action: 'cancel', order })}>Cancel</button>}
                {!canConfirm && !canDispatch && <span className="aw-muted">—</span>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    </section>
    {filter === 'ToConfirm' && Boolean(rows?.length) && <aside className="aw-notice border border-amber-200 bg-amber-50 text-amber-900">
      <TriangleAlert size={18} /><div><strong>Can’t supply the full quantity?</strong><p>Use Partly confirm to enter what you can supply. The remaining quantity returns to your listing.</p></div>
    </aside>}
    {selection && <OrderDialog {...selection} farmerId={farmerId} onClose={() => setSelection(undefined)}
      onSaved={() => {
        setSelection(undefined);
        setNotice('Order ' + selection.order.orderNumber + ' item ' + outcomes[selection.action] + '.');
        retry();
      }} />}
  </>;
}

const fieldClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2';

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
  const title = {
    confirm: 'Confirm order ' + order.orderNumber,
    dispatch: 'Mark ' + order.orderNumber + ' as dispatched?',
    cancel: 'Cancel order ' + order.orderNumber + '?',
  }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (action === 'confirm' && (!validAmount || !date || date < today)) {
      setError('Enter a quantity within the requested amount and a delivery date from today onward.');
      return;
    }
    if (action === 'cancel' && !details.trim()) {
      setError('Enter a reason for cancelling.');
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

  return <Modal title={title}
    onClose={() => { if (!busy.current) onClose(); }}>
    <p className="aw-muted mt-2">
      {action === 'confirm' && <>{order.buyer.business} requested {quantity(order.requestedQty, unit)} from listing {order.item.listingCode}{order.deliverBy && ' by ' + dateLabel(order.deliverBy)}.</>}
      {action === 'dispatch' && <>Mark {quantity(order.confirmedQty ?? order.requestedQty, unit)} for {order.buyer.business} as dispatched.</>}
      {action === 'cancel' && <>{quantity(order.confirmedQty ?? order.requestedQty, unit)} for {order.buyer.business} will return to listing {order.item.listingCode}.</>}
    </p>
    <form onSubmit={submit} className="mt-4">
      <fieldset disabled={saving} className="grid gap-3">
        {action === 'confirm' && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 font-medium">
              Quantity you can supply ({unit})
              <input className={fieldClass} type="number" min="0.01" max={maximum} step="0.01" required readOnly={!partial}
                autoFocus={partial} placeholder={'Up to ' + formatNumber(maximum)} value={amount} onChange={event => setAmount(event.target.value)} />
            </label>
            <label className="grid gap-1 font-medium">
              Delivery date
              <input className={fieldClass} type="date" min={today} required autoFocus={!partial} value={date} onChange={event => setDate(event.target.value)} />
            </label>
          </div>
          {validAmount && (partial ? <div className="aw-notice" aria-live="polite">
            <TriangleAlert size={17} /><div><strong>Partial confirmation · {quantity(amountNumber, unit)} · {money(amountNumber * order.unitPriceRwf)}</strong>
              <p>{quantity(returned, unit)} will return to listing {order.item.listingCode}.</p></div>
          </div> : <p className="aw-muted">Confirmed value {money(amountNumber * order.unitPriceRwf)}</p>)}
        </>}
        {action === 'dispatch' && <>
          <label className="grid gap-1 font-medium">
            Vehicle and driver (optional)
            <input className={fieldClass} maxLength={100} value={details} onChange={event => setDetails(event.target.value)} />
          </label>
        </>}
        {action === 'cancel' && <>
          <label className="grid gap-1 font-medium">
            Reason for the buyer
            <textarea className={fieldClass} rows={3} required maxLength={500} value={details} onChange={event => setDetails(event.target.value)} />
          </label>
        </>}
      </fieldset>
      {error && <p className="mt-3 text-red-700" role="alert">{error}</p>}
      <footer>
        <button type="button" className="aw-button" disabled={saving} onClick={onClose}>{action === 'cancel' ? 'Keep order' : 'Cancel'}</button>
        <button type="submit" className={'aw-button ' + (action === 'cancel' ? 'aw-danger' : 'aw-primary')} disabled={saving}>
          {saving ? 'Saving…' : action === 'confirm' && validAmount ? 'Confirm ' + quantity(amountNumber, unit) : actions[action]}
        </button>
      </footer>
    </form>
  </Modal>;
}
