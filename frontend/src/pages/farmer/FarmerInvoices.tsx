import { useCallback } from 'react';
import { Clock, Download, TriangleAlert, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { invoicesApi } from '../../api/invoicesApi';
import type { FarmerInvoice, InvoiceStatusFilter } from '../../types/invoice';
import { downloadCsv, INVOICE_STATUS_TONES, plural, shortDay } from '../../components/invoiceFormat';
import { formatRwf, qtyWithUnit, formatQty } from '../../components/buyer/orderFormat';
import { Avatar, Badge, useFarmerQuery } from './farmerUi';
import './farmerUi.css';
import './farmerOrders.css';
import './farmerInvoices.css';

// F7 · Invoices & payments (AGRI-35)

const tabs = [
  { value: 'Unpaid', count: 'unpaid' },
  { value: 'Paid', count: 'paid' },
  { value: 'All', count: 'all' },
] as const;

function exportInvoices(rows: FarmerInvoice[]) {
  downloadCsv('agriflow-invoices', [
    ['Invoice', 'Issued', 'Buyer', 'City', 'Order', 'Accepted', 'Rejected', 'Unit', 'Amount (RWF)', 'Due', 'Status', 'Paid'],
    ...rows.map((i) => [
      i.invoiceNumber,
      i.issuedAt.slice(0, 10),
      i.buyerBusiness,
      i.buyerCity,
      i.orderNumber,
      i.qtyAccepted,
      i.qtyRejected,
      i.unit,
      i.amount,
      i.dueDate,
      i.status,
      i.paidAt?.slice(0, 10),
    ]),
  ]);
}

export function FarmerInvoicesPage() {
  const [params, setParams] = useSearchParams();
  const status: InvoiceStatusFilter = tabs.find((tab) => tab.value === params.get('status'))?.value ?? 'Unpaid';
  const load = useCallback((signal: AbortSignal) => invoicesApi.getFarmerInvoices(status, undefined, signal), [status]);
  const { data, error, retry } = useFarmerQuery(load);
  const loadError = error
    ? ((error as any)?.response?.data?.message ?? 'Unable to load your invoices. Please try again.')
    : '';
  const rows = data?.invoices;
  const totals = data?.totals;

  const metrics = [
    {
      icon: Wallet, tone: 'green', label: 'Paid this month',
      value: totals && formatRwf(totals.paidThisMonth),
      note: totals && plural(totals.paidThisMonthCount, 'invoice'),
    },
    {
      icon: Clock, tone: 'amber', label: 'Waiting for payment',
      value: totals && formatRwf(totals.waitingForPayment),
      note: totals && plural(totals.waitingCount, 'invoice'),
    },
    {
      icon: TriangleAlert, tone: 'red', label: 'Overdue',
      value: totals && (totals.overdueCount > 0 ? formatRwf(totals.overdue) : '0'),
      note: totals && (totals.overdueCount > 0 ? plural(totals.overdueCount, 'invoice') : 'Nothing overdue'),
    },
  ];

  return (
    <div className="farmer-orders farmer-invoices space-y-5">
      <div className="aw-heading-row aw-page-heading">
        <div className="aw-person">
          <span className="aw-symbol aw-green"><Wallet size={23} /></span>
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Invoices &amp; payments</h1>
            <p className="aw-muted text-sm">Payments for your delivered orders. Buyers are billed only for what they accepted.</p>
          </div>
        </div>
        <button type="button" className="aw-button" disabled={!rows?.length} onClick={() => rows && exportInvoices(rows)}>
          <Download size={16} /> Export CSV
        </button>
      </div>

      <div className="aw-metrics">
        {metrics.map((metric) => (
          <div key={metric.label} className="aw-card fw-kpi">
            <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={19} /></span>
            <div><small>{metric.label}</small><strong>{metric.value ?? '—'}</strong>{metric.note && <small>{metric.note}</small>}</div>
          </div>
        ))}
      </div>

      <nav className="aw-tabs" aria-label="Invoice status filters">
        {tabs.map((tab) => (
          <button type="button" key={tab.value} aria-pressed={status === tab.value}
            onClick={() => setParams((previous) => {
              const next = new URLSearchParams(previous);
              next.set('status', tab.value);
              return next;
            })}>
            {tab.value}{data && <span className="ml-1.5 tabular-nums opacity-75">{data.counts[tab.count]}</span>}
          </button>
        ))}
      </nav>

      <section className="aw-card" aria-label="Invoices">
        {loadError && <div role="alert" className="aw-empty">{loadError} <button type="button" className="aw-button" onClick={retry}>Retry</button></div>}
        {!data && !loadError && <p role="status" className="aw-empty">Loading invoices…</p>}
        {rows?.length === 0 && <p className="aw-empty">
          {status === 'Unpaid' ? 'No unpaid invoices. An invoice is created when the buyer checks a delivery.' : 'No invoices here yet.'}
        </p>}
        {!!rows?.length && <div className="aw-table-wrap fw-order-table fw-invoice-table" role="region" aria-label="Invoice results" tabIndex={0}>
          <table className="aw-table">
            <thead><tr>{['Invoice', 'Buyer', 'Order', 'Accepted', 'Amount', 'Due', 'Status', 'Action'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map((inv, index) => (
              <tr key={inv.id}>
                <td><strong>{inv.invoiceNumber}</strong><small>{shortDay(inv.issuedAt, true)}</small></td>
                <td><div className="aw-person"><Avatar name={inv.buyerBusiness} tone={['blue', 'purple', 'green'][index % 3]} /><span><strong>{inv.buyerBusiness}</strong><small>{inv.buyerCity}</small></span></div></td>
                <td>{inv.orderNumber}</td>
                <td>
                  {qtyWithUnit(inv.qtyAccepted, inv.unit)}
                  {inv.qtyRejected > 0 && <small>{formatQty(inv.qtyRejected)} rejected</small>}
                </td>
                <td className="tabular-nums"><strong>{formatRwf(inv.amount)}</strong></td>
                <td>{shortDay(inv.dueDate)}</td>
                <td><Badge tone={INVOICE_STATUS_TONES[inv.status].badge}>{inv.status}</Badge>
                  {inv.paidAt && <small className="mt-1">Paid {shortDay(inv.paidAt, true)}</small>}
                  {inv.paymentPending && <small className="mt-1">Buyer reported paying – awaiting confirmation</small>}</td>
                <td><Link className="aw-text-link" to={`/farmer/invoices/${inv.id}/receipt`}>{inv.status === 'Paid' ? 'Receipt' : 'View invoice'}</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </section>
    </div>
  );
}
