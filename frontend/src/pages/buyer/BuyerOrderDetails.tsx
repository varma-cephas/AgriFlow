import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buyerOrdersApi, buyerOrdersError, isBuyerOrderId } from '../../api/buyerOrdersApi';
import type { BuyerOrder, BuyerOrderItem, DeliveryCheckResult } from '../../api/buyerOrdersApi';

const card = 'rounded-2xl border border-slate-200 bg-white p-5 sm:p-6';
const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const button = 'rounded-lg bg-agri-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const quantities = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const currency = new Intl.NumberFormat('en-RW', {
  style: 'currency', currency: 'RWF', currencyDisplay: 'code', maximumFractionDigits: 2,
});

function formatDate(value: string | null) {
  return value ? new Date(value.slice(0, 10) + 'T00:00:00').toLocaleDateString() : '—';
}

function Detail({ label, value }: { label: string; value: string | number | null }) {
  return <div className="min-w-0 break-words">
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="mt-1 text-sm font-medium text-slate-900">
      {typeof value === 'number' ? quantities.format(value) : value || '—'}
    </dd>
  </div>;
}

function DeliveryCheckForm({ item, submit, busy }: {
  item: BuyerOrderItem & { dispatchedQty: number };
  submit: (itemId: number, acceptedQty: number, rejectedQty: number, rejectionReason: string, note: string) => Promise<void>;
  busy: boolean;
}) {
  const [accepted, setAccepted] = useState(String(item.dispatchedQty));
  const [rejected, setRejected] = useState('0');
  const [error, setError] = useState('');
  const rejectsGoods = Number(rejected) > 0;
  const dispatched = item.dispatchedQty;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const acceptedQty = Number(accepted);
    const rejectedQty = Number(rejected);
    if (![accepted, rejected].every(value => /^\d+(\.\d{1,2})?$/.test(value))) {
      setError('Enter non-negative quantities with up to two decimal places.');
      return;
    }
    if (Math.round(acceptedQty * 100) + Math.round(rejectedQty * 100) !== Math.round(dispatched * 100)) {
      setError('Accepted and rejected quantities must add up to the dispatched quantity.');
      return;
    }
    const data = new FormData(event.currentTarget);
    const reason = String(data.get('reason') ?? '').trim();
    if (rejectsGoods && !reason) {
      setError('Enter a reason for the rejected goods.');
      return;
    }
    setError('');
    await submit(item.itemId, acceptedQty, rejectedQty, reason, String(data.get('note') ?? '').trim());
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <fieldset disabled={busy} className="space-y-3">
        <legend className="font-semibold text-slate-900">Delivery check</legend>
        <p className="text-sm text-slate-600">
          Account for all {quantities.format(dispatched)} dispatched. Saving records this item and updates the invoice; quantities are locked.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">Accepted quantity
            <input className={field} type="number" min="0" max={dispatched} step="0.01" required
              value={accepted} onChange={event => setAccepted(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium">Rejected quantity
            <input className={field} type="number" min="0" max={dispatched} step="0.01" required
              value={rejected} onChange={event => setRejected(event.target.value)} />
          </label>
        </div>
        {rejectsGoods && <label className="grid gap-1 text-sm font-medium">Rejection reason
          <textarea name="reason" className={field} required maxLength={300} rows={2} />
        </label>}
        <label className="grid gap-1 text-sm font-medium">Note (optional)
          <textarea name="note" className={field} maxLength={1000} rows={2} />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className={button} type="submit">{busy ? 'Saving…' : 'Save check and update invoice'}</button>
      </fieldset>
    </form>
  );
}

function OrderContent({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<BuyerOrder>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState<{ itemId: number; message: string }>();
  const [result, setResult] = useState<DeliveryCheckResult>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    buyerOrdersApi.details(orderId, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setOrder(data);
      })
      .catch(error => {
        if (!controller.signal.aborted) setLoadError(buyerOrdersError(error, 'Could not load order details. Try again.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [orderId, refresh]);

  function reload() {
    setLoading(true);
    setLoadError('');
    setRefresh(value => value + 1);
  }

  async function submit(itemId: number, acceptedQty: number, rejectedQty: number, rejectionReason: string, note: string) {
    if (saving || loading) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      setResult(await buyerOrdersApi.deliveryCheck(orderId, {
        itemId, acceptedQty, rejectedQty, rejectionReason: rejectionReason || undefined, note: note || undefined,
      }));
      reload();
    } catch (error) {
      setSaveError({ itemId, message: buyerOrdersError(error, 'Could not confirm the save. Refresh the order before trying again.') });
    } finally {
      setSaving(false);
    }
  }

  const invoice = order?.invoice ?? (result && {
    invoiceNumber: result.invoiceNumber, amount: result.amountRwf, status: result.invoiceStatus, dueDate: result.dueDate,
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{order ? `Order ${order.orderNumber}` : 'Order details'}</h1>
        <button type="button" onClick={reload} disabled={loading || saving}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50">Refresh order</button>
      </div>
      {loading && <p role="status" className="text-sm text-slate-600">Loading order details…</p>}
      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
      {result && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
        Delivery check saved. Invoice {result.invoiceNumber} now totals {currency.format(result.amountRwf)}.
      </p>}
      {order && <dl className={`${card} grid gap-4 sm:grid-cols-2 lg:grid-cols-4`}>
        <Detail label="Order status" value={order.status} />
        <Detail label="Delivery date" value={formatDate(order.deliveryDate)} />
        <Detail label="Delivery address" value={order.deliveryAddress} />
        <Detail label="Order total" value={currency.format(order.totalAmountRwf)} />
      </dl>}
      {invoice && <section className={card}>
        <h2 className="mb-4 text-lg font-bold">Invoice</h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Invoice number" value={invoice.invoiceNumber} />
          <Detail label="Amount" value={currency.format(invoice.amount)} />
          <Detail label="Payment status" value={invoice.status} />
          <Detail label="Due date" value={formatDate(invoice.dueDate)} />
        </dl>
      </section>}
      {order?.items.length === 0 && <p className={card}>No items were returned for this order.</p>}
      {order?.items.map(item => {
        const saved = result?.itemId === item.itemId ? result : undefined;
        return <section key={item.itemId} className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{item.item || `Item #${item.itemId}`}</h2>
            <span className="rounded-full bg-agri-50 px-3 py-1 text-xs font-semibold text-agri-800">{saved?.status ?? item.status}</span>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Detail label="Farm" value={item.farm} />
            <Detail label="Unit price" value={currency.format(item.unitPriceRwf)} />
            <Detail label="Vehicle" value={item.vehicle} />
            <Detail label="Ordered" value={item.orderedQty} />
            <Detail label="Confirmed" value={item.confirmedQty} />
            <Detail label="Dispatched" value={item.dispatchedQty} />
            <Detail label="Accepted" value={saved?.acceptedQty ?? item.acceptedQty} />
            <Detail label="Rejected" value={saved?.rejectedQty ?? item.rejectedQty} />
            {item.rejectionReason && <Detail label="Rejection reason" value={item.rejectionReason} />}
          </dl>
          {item.activityTimeline.length > 0 && <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="mb-2 text-sm font-semibold">Activity timeline</h3>
            <ol className="space-y-2 border-l border-slate-200 pl-3 text-sm">
              {item.activityTimeline.map(({ eventName, at }, index) => <li key={`${eventName}-${at}-${index}`}>
                <span className="font-medium">{eventName.replace(/([a-z])([A-Z])/g, '$1 $2')}</span>{' '}
                <time dateTime={at} className="text-slate-500">{new Date(at).toLocaleString()}</time>
              </li>)}
            </ol>
          </div>}
          {item.status === 'Dispatched' && item.dispatchedQty !== null && item.dispatchedQty > 0 &&
            <DeliveryCheckForm item={{ ...item, dispatchedQty: item.dispatchedQty }} submit={submit} busy={saving || loading || Boolean(loadError)} />}
          {saveError?.itemId === item.itemId && item.status === 'Dispatched' &&
            <p role="alert" className="mt-3 text-sm text-red-700">{saveError.message}</p>}
        </section>;
      })}
    </>
  );
}

export function BuyerOrderDetails() {
  const { orderId = '' } = useParams();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <Link to="/buyer/dashboard" className="text-sm font-semibold text-agri-800 hover:underline">Back to buyer dashboard</Link>
        {isBuyerOrderId(orderId)
          ? <OrderContent key={orderId} orderId={orderId} />
          : <p role="alert" className={card}>Enter a valid order ID from the buyer dashboard.</p>}
      </main>
    </div>
  );
}
