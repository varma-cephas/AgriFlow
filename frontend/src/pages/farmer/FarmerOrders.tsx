import { useCallback, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Ban, CalendarDays, CircleCheck, Download, TriangleAlert, Truck, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import { farmerOrdersApi, farmerOrdersError } from '../../api/farmerOrdersApi';
import type { FarmerOrder, OrderChange, OrderFilter } from '../../api/farmerOrdersApi';
import { disputesApi } from '../../api/disputesApi';
import type { FarmerDisputableItem } from '../../types/dispute';
import { useT } from '../../i18n/LanguageContext';
import { RaiseDisputeModal } from '../../components/farmer/RaiseDisputeModal';
import { Avatar, Badge, Modal, useFarmerQuery } from './farmerUi';
import './farmerUi.css';
import './farmerOrders.css';

const filters = [
  { value: 'ToConfirm', label: 'orders.tab.ToConfirm', count: 'toConfirm' },
  { value: 'Reserved', label: 'status.order.Reserved', count: 'reserved' },
  { value: 'Confirmed', label: 'status.order.Confirmed', count: 'confirmed' },
  { value: 'Dispatched', label: 'status.order.Dispatched', count: 'dispatched' },
  { value: 'Delivered', label: 'status.order.Delivered', count: 'delivered' },
  { value: 'Cancelled', label: 'status.order.Cancelled', count: 'cancelled' },
] as const;

const statusTone = { Placed: 'amber', Reserved: 'blue', Confirmed: 'green', Dispatched: 'blue', Delivered: 'green', Cancelled: 'red' };
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
const money = (value: number) => 'RWF ' + formatNumber(value);
const compactMoney = (value: number) => 'RWF ' + new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const quantity = (value: number, unit: string) => formatNumber(value) + ' ' + plural(unit, value);
const plural = (unit: string, value: number) => value === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : unit + 's';
const shortDate = (value: string, locale = 'en-GB') => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' });
const crop = (order: FarmerOrder) => order.item.cropName;

export function FarmerOrdersPage() {
  return <div className="farmer-orders space-y-5"><FarmerOrders /></div>;
}

export function FarmerOrders({ farmerId }: { farmerId?: number }) {
  const [params, setParams] = useSearchParams();
  const { t, locale } = useT();
  const filter: OrderFilter = filters.find(tab => tab.value === params.get('status'))?.value ?? 'ToConfirm';
  const [selection, setSelection] = useState<{ action: OrderChange['action']; order: FarmerOrder; partial?: boolean }>();
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const load = useCallback((signal: AbortSignal) => farmerOrdersApi.list(filter, farmerId, signal), [filter, farmerId]);
  const { data, error, status, retry } = useFarmerQuery(load);
  const loadError = status === 404 ? t('orders.apiMissing') : error ? farmerOrdersError(error) : '';
  const rows = data?.orders;
  const invoices = data?.totals.paidInvoicesThisMonth ?? 0;

  // Server builds the CSV for the current tab (and farmer, when an agent is viewing)
  const exportCsv = async () => {
    setExporting(true);
    setExportError('');
    try {
      await downloadExport('farmer-orders', { status: filter, farmerId });
    } catch (failure) {
      setExportError(await exportErrorMessage(failure));
    } finally {
      setExporting(false);
    }
  };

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
          {farmerId === undefined && <h1 className="text-[28px] font-bold tracking-tight">{t('orders.title')}</h1>}
          <p className="aw-muted text-sm">{t('orders.subtitle')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {farmerId === undefined && <Link className="aw-button" to="/farmer/invoices"><Wallet size={16} /> {t('orders.invoices')}</Link>}
        <button type="button" className="aw-button" disabled={!rows?.length || exporting} onClick={exportCsv}><Download size={16} /> {exporting ? t('common.exporting') : t('common.exportCsv')}</button>
      </div>
    </div>

    <div className="aw-metrics">
      {[
        { icon: Truck, tone: 'blue', label: t('orders.tab.ToConfirm'), value: data?.counts.toConfirm, note: data && t('orders.worth', { value: compactMoney(data.totals.toConfirmValueRwf) }) },
        { icon: CircleCheck, tone: 'green', label: t('status.order.Confirmed'), value: data?.counts.confirmed, note: t('orders.readyDispatch') },
        { icon: Truck, tone: 'amber', label: t('status.order.Dispatched'), value: data?.counts.dispatched, note: t('orders.awaitingCheck') },
        { icon: Wallet, tone: 'purple', label: t('orders.paidMonth'), value: data && compactMoney(data.totals.paidThisMonthRwf), note: data && t(invoices === 1 ? 'orders.invoice.one' : 'orders.invoice.other', { count: invoices }) },
      ].map(metric => <div key={metric.label} className="aw-card fw-kpi">
        <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={19} /></span>
        <div><small>{metric.label}</small><strong>{metric.value ?? '—'}</strong>{metric.note && <small>{metric.note}</small>}</div>
      </div>)}
    </div>

    <nav className="aw-tabs" aria-label={t('orders.filters')}>
      {filters.map(tab => <button type="button" key={tab.value} aria-pressed={filter === tab.value}
        onClick={() => setParams(previous => {
          const next = new URLSearchParams(previous);
          next.set('status', tab.value);
          return next;
        })}>
        {t(tab.label)}{data && <span className="ml-1.5 tabular-nums opacity-75">{data.counts[tab.count]}</span>}
      </button>)}
    </nav>
    {exportError && <p role="alert" className="rounded-[10px] bg-[#fbeeed] px-3 py-2 text-sm text-[#8b2822]">{exportError}</p>}
    {notice && <p role="status" className="rounded-[10px] bg-[#e3f1e7] px-3 py-2 text-sm text-[#1e6b45]">{notice}</p>}

    <section className="aw-card" aria-label={t('orders.items')}>
      {loadError && <div role="alert" className="aw-empty">{loadError} <button type="button" className="aw-button" onClick={retry}>{t('common.retry')}</button></div>}
      {!data && !loadError && <p role="status" className="aw-empty">{t('orders.loading')}</p>}
      {rows?.length === 0 && <p className="aw-empty">{t('orders.empty')}</p>}
      {!!rows?.length && <div className="aw-table-wrap fw-order-table" role="region" aria-label={t('orders.results')} tabIndex={0}>
        <table className="aw-table">
          <thead><tr>{[t('orders.col.order'), t('orders.col.buyer'), t('orders.col.item'), t('orders.col.requested'), t('orders.col.value'), t('orders.col.deliverBy'), t('orders.col.status'), t('orders.col.action')].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((order, index) => {
            const reserved = order.status === 'Reserved';
            const canConfirm = order.status === 'Placed';
            const canDispatch = order.status === 'Confirmed';
            const rejected = order.status === 'Delivered' ? disputable.get(order.itemId) : undefined;
            const dispute = rejected?.dispute;
            return <tr key={order.itemId}>
              <td><strong>{order.orderNumber}</strong>
                <small>{reserved && order.reservedAt ? t('orders.reservedOn', { date: shortDate(order.reservedAt, locale) }) : t('orders.placedOn', { date: shortDate(order.createdAt, locale) })}</small></td>
              <td><div className="aw-person"><Avatar name={order.buyer.business} tone={['blue', 'purple', 'green'][index % 3]} /><span><strong>{order.buyer.business}</strong><small>{order.buyer.city}</small></span></div></td>
              <td><strong>{crop(order)} · {order.item.grade}</strong><small>{order.item.listingCode}</small></td>
              <td>
                <div>{quantity(order.requestedQty, order.item.unit)}</div>
                {order.confirmedQty != null && order.confirmedQty !== order.requestedQty && <small>{t('orders.confirmedQty', { qty: quantity(order.confirmedQty, order.item.unit) })}</small>}
              </td>
              <td className="tabular-nums"><strong>{money(order.valueRwf)}</strong></td>
              <td>{order.deliverBy ? shortDate(order.deliverBy, locale) : '—'}</td>
              <td><Badge tone={statusTone[order.status]}>{t(`status.order.${order.status}`)}</Badge>
                {reserved && <small className="mt-1">{t('orders.confirmsAtHarvest')}</small>}
                {order.vehicleInfo && <small className="mt-1">{order.vehicleInfo}</small>}
                {rejected && <small className="mt-1 text-[#b3392f]">{t('orders.rejectedQty', { qty: quantity(rejected.qtyRejected ?? 0, order.item.unit) })}</small>}</td>
              <td><div className="grid justify-items-start gap-1">
                {canConfirm && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order })}>{t('orders.confirm')}</button>}
                {canConfirm && order.requestedQty > 0.01 && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'confirm', order, partial: true })}>{t('orders.partly')}</button>}
                {canDispatch && <button type="button" className="aw-text-link" onClick={() => setSelection({ action: 'dispatch', order })}>{t('orders.markDispatched')}</button>}
                {(canConfirm || canDispatch) && <button type="button" className="aw-text-link fw-cancel" onClick={() => setSelection({ action: 'cancel', order })}>{t('orders.cancel')}</button>}
                {reserved && <Link className="aw-text-link" to="/farmer/listings">{t('orders.view')}</Link>}
                {rejected && dispute?.status === 'Open' && <Badge tone="amber">{t('orders.disputeOpen')}</Badge>}
                {rejected && dispute?.status === 'Resolved' && <>
                  <Badge tone="green">{t('orders.disputeResolved')}</Badge>
                  {dispute.outcome && <small>{t(`outcome.${dispute.outcome}`)}{dispute.billedQty != null && t('orders.billed', { qty: quantity(dispute.billedQty, order.item.unit) })}</small>}
                </>}
                {rejected && !dispute && <button type="button" className="aw-text-link" onClick={() => setDisputing(rejected)}>{t('orders.dispute')}</button>}
                {!canConfirm && !canDispatch && !reserved && !rejected && <span className="aw-muted">—</span>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    </section>

    {filter === 'ToConfirm' && <aside className="aw-notice fw-banner">
      <TriangleAlert size={18} /><div><strong>{t('orders.partialTitle')}</strong>
        <p>{t('orders.partialText')}</p></div>
    </aside>}

    {disputing && <RaiseDisputeModal item={disputing} farmerId={farmerId} onClose={() => setDisputing(undefined)}
      onSaved={() => {
        setDisputing(undefined);
        setNotice(t('orders.disputeSent', { order: disputing.orderNumber }));
        disputes.retry();
      }} />}

    {selection && <OrderDialog {...selection} farmerId={farmerId} onClose={() => setSelection(undefined)}
      onSaved={() => {
        setSelection(undefined);
        setNotice(t(`orders.done.${selection.action}`, { order: selection.order.orderNumber }));
        retry();
      }} />}
  </>;
}

const fieldClass = 'w-full rounded-[10px] border border-[#dde5de] bg-white px-3 py-2.5 font-normal focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]';

function OrderDialog({ action, order, partial = false, farmerId, onClose, onSaved }: {
  action: OrderChange['action']; order: FarmerOrder; partial?: boolean; farmerId?: number; onClose: () => void; onSaved: () => void;
}) {
  const { t, locale } = useT();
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
      title: t('orders.dlg.confirmTitle', { order: order.orderNumber }), icon: <CircleCheck size={22} />, tone: 'green',
      subtitle: t(order.deliverBy ? 'orders.dlg.confirmTextBy' : 'orders.dlg.confirmText', {
        buyer: order.buyer.business, qty: quantity(order.requestedQty, unit), crop: crop(order), grade: order.item.grade,
        date: order.deliverBy ? shortDate(order.deliverBy, locale) : '',
      }),
    },
    dispatch: {
      title: t('orders.dlg.dispatchTitle', { order: order.orderNumber }), icon: <Truck size={22} />, tone: 'green',
      subtitle: t('orders.dlg.dispatchText', { qty: quantity(supplied, unit), crop: crop(order), buyer: order.buyer.business }),
    },
    cancel: {
      title: t('orders.dlg.cancelTitle', { order: order.orderNumber }), icon: <Ban size={22} />, tone: 'red',
      subtitle: t('orders.dlg.cancelText', { buyer: order.buyer.business, qty: quantity(supplied, unit), crop: crop(order), listing: order.item.listingCode }),
    },
  }[action];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (action === 'confirm' && (!validAmount || !date || date < today)) {
      setError(t('orders.dlg.invalidConfirm'));
      return;
    }
    if (action === 'cancel' && !details.trim()) {
      setError(t('orders.dlg.reasonRequired'));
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
              <span>{t('orders.dlg.supply')}<span className="aw-required">*</span></span>
              <span className="relative block">
                <input className={fieldClass + ' pr-24'} type="number" min="0.01" max={maximum} step="0.01" required readOnly={!partial}
                  autoFocus={partial} value={amount} onChange={event => setAmount(event.target.value)} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-normal text-[#637169]">{t('orders.dlg.of', { qty: quantity(order.requestedQty, unit) })}</span>
              </span>
            </label>
            <label className="grid gap-1.5">
              <span>{t('orders.dlg.date')}<span className="aw-required">*</span></span>
              <span className="relative block">
                <CalendarDays size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#637169]" />
                <input className={fieldClass + ' pl-9'} type="date" min={today} required autoFocus={!partial} value={date} onChange={event => setDate(event.target.value)} />
              </span>
            </label>
          </div>
          {validAmount && partial && <div className="aw-notice fw-banner" aria-live="polite">
            <TriangleAlert size={18} /><div>
              <strong>{t('orders.dlg.partial', { amount: formatNumber(amountNumber), qty: quantity(order.requestedQty, unit), value: money(amountNumber * order.unitPriceRwf) })}</strong>
              <p>{t('orders.dlg.partialText', { qty: quantity(amountNumber, unit), returned: quantity(returned, unit), listing: order.item.listingCode })}</p>
            </div>
          </div>}
        </>}
        {action === 'dispatch' && <label className="grid gap-1.5">
          {t('orders.dlg.vehicle')}
          <input className={fieldClass} maxLength={100} placeholder={t('orders.dlg.vehiclePlaceholder')} value={details} onChange={event => setDetails(event.target.value)} />
        </label>}
        {action === 'cancel' && <label className="grid gap-1.5">
          <span>{t('orders.dlg.reason')}<span className="aw-required">*</span></span>
          <input className={fieldClass} required maxLength={500} value={details} onChange={event => setDetails(event.target.value)} />
        </label>}
      </fieldset>
      {error && <p className="mt-3 text-sm text-[#b3392f]" role="alert">{error}</p>}
      <footer>
        <button type="button" className="aw-button" disabled={saving} onClick={onClose}>{action === 'cancel' ? t('orders.dlg.keep') : t('common.cancel')}</button>
        <button type="submit" className={'aw-button ' + (action === 'cancel' ? 'aw-danger' : 'aw-primary')} disabled={saving}>
          {action === 'dispatch' && <Truck size={16} />}
          {saving ? t('common.saving')
            : action === 'confirm' ? (validAmount ? t('orders.dlg.confirmQty', { qty: quantity(amountNumber, unit) }) : t('orders.confirm'))
            : action === 'dispatch' ? t('orders.markDispatched') : t('orders.dlg.cancelOrder')}
        </button>
      </footer>
    </form>
  </Modal>;
}
