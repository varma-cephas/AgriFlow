import { useCallback } from 'react';
import { Clock, Download, TriangleAlert, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { invoicesApi } from '../../api/invoicesApi';
import type { FarmerInvoice, InvoiceStatusFilter } from '../../types/invoice';
import { downloadCsv, INVOICE_STATUS_TONES, shortDay } from '../../components/invoiceFormat';
import { formatRwf, qtyWithUnit, formatQty } from '../../components/buyer/orderFormat';
import { Avatar, Badge, useFarmerQuery } from './farmerUi';
import { useT } from '../../i18n/LanguageContext';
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
  const { t } = useT();
  const invoiceCount = (count: number) => t(count === 1 ? 'orders.invoice.one' : 'orders.invoice.other', { count });
  const status: InvoiceStatusFilter = tabs.find((tab) => tab.value === params.get('status'))?.value ?? 'Unpaid';
  const load = useCallback((signal: AbortSignal) => invoicesApi.getFarmerInvoices(status, undefined, signal), [status]);
  const { data, error, retry } = useFarmerQuery(load);
  const loadError = error
    ? ((error as any)?.response?.data?.message ?? t('invoices.loadFailed'))
    : '';
  const rows = data?.invoices;
  const totals = data?.totals;

  const metrics = [
    {
      icon: Wallet, tone: 'green', label: t('invoices.paidMonth'),
      value: totals && formatRwf(totals.paidThisMonth),
      note: totals && invoiceCount(totals.paidThisMonthCount),
    },
    {
      icon: Clock, tone: 'amber', label: t('invoices.waiting'),
      value: totals && formatRwf(totals.waitingForPayment),
      note: totals && invoiceCount(totals.waitingCount),
    },
    {
      icon: TriangleAlert, tone: 'red', label: t('invoices.overdue'),
      value: totals && (totals.overdueCount > 0 ? formatRwf(totals.overdue) : '0'),
      note: totals && (totals.overdueCount > 0 ? invoiceCount(totals.overdueCount) : t('invoices.nothingOverdue')),
    },
  ];

  return (
    <div className="farmer-orders farmer-invoices space-y-5">
      <div className="aw-heading-row aw-page-heading">
        <div className="aw-person">
          <span className="aw-symbol aw-green"><Wallet size={23} /></span>
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">{t('invoices.title')}</h1>
            <p className="aw-muted text-sm">{t('invoices.subtitle')}</p>
          </div>
        </div>
        <button type="button" className="aw-button" disabled={!rows?.length} onClick={() => rows && exportInvoices(rows)}>
          <Download size={16} /> {t('common.exportCsv')}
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

      <nav className="aw-tabs" aria-label={t('invoices.filters')}>
        {tabs.map((tab) => (
          <button type="button" key={tab.value} aria-pressed={status === tab.value}
            onClick={() => setParams((previous) => {
              const next = new URLSearchParams(previous);
              next.set('status', tab.value);
              return next;
            })}>
            {t(tab.value === 'All' ? 'invoices.tab.All' : `status.invoice.${tab.value}`)}{data && <span className="ml-1.5 tabular-nums opacity-75">{data.counts[tab.count]}</span>}
          </button>
        ))}
      </nav>

      <section className="aw-card" aria-label={t('invoices.list')}>
        {loadError && <div role="alert" className="aw-empty">{loadError} <button type="button" className="aw-button" onClick={retry}>{t('common.retry')}</button></div>}
        {!data && !loadError && <p role="status" className="aw-empty">{t('invoices.loading')}</p>}
        {rows?.length === 0 && <p className="aw-empty">
          {status === 'Unpaid' ? t('invoices.emptyUnpaid') : t('invoices.empty')}
        </p>}
        {!!rows?.length && <div className="aw-table-wrap fw-order-table fw-invoice-table" role="region" aria-label={t('invoices.results')} tabIndex={0}>
          <table className="aw-table">
            <thead><tr>{[t('invoices.col.invoice'), t('invoices.col.buyer'), t('invoices.col.order'), t('invoices.col.accepted'), t('invoices.col.amount'), t('invoices.col.due'), t('invoices.col.status'), t('invoices.col.action')].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map((inv, index) => (
              <tr key={inv.id}>
                <td><strong>{inv.invoiceNumber}</strong><small>{shortDay(inv.issuedAt, true)}</small></td>
                <td><div className="aw-person"><Avatar name={inv.buyerBusiness} tone={['blue', 'purple', 'green'][index % 3]} /><span><strong>{inv.buyerBusiness}</strong><small>{inv.buyerCity}</small></span></div></td>
                <td>{inv.orderNumber}</td>
                <td>
                  {qtyWithUnit(inv.qtyAccepted, inv.unit)}
                  {inv.qtyRejected > 0 && <small>{t('invoices.rejected', { qty: formatQty(inv.qtyRejected) })}</small>}
                </td>
                <td className="tabular-nums"><strong>{formatRwf(inv.amount)}</strong></td>
                <td>{shortDay(inv.dueDate)}</td>
                <td><Badge tone={INVOICE_STATUS_TONES[inv.status].badge}>{t(`status.invoice.${inv.status}`)}</Badge>
                  {inv.paidAt && <small className="mt-1">{t('invoices.paidOn', { date: shortDay(inv.paidAt, true) })}</small>}
                  {inv.paymentPending && <small className="mt-1">{t('invoices.pending')}</small>}</td>
                <td><Link className="aw-text-link" to={`/farmer/invoices/${inv.id}/receipt`}>{t(inv.status === 'Paid' ? 'invoices.receipt' : 'invoices.view')}</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </section>
    </div>
  );
}
