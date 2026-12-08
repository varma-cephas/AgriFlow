import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer, Sprout } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { invoicesApi } from '../api/invoicesApi';
import type { InvoiceDetails } from '../types/invoice';
import { PAYMENT_METHOD_LABELS } from '../types/invoice';
import { formatRwf, qtyWithUnit } from '../components/buyer/orderFormat';
import { INVOICE_STATUS_TONES, longDay } from '../components/invoiceFormat';

// AGRI-35 – printable invoice (unpaid) or receipt (paid). "Print / Save as PDF" uses the browser's print dialog.

interface InvoiceDocumentPageProps {
  backTo: string;
  backLabel: string;
}

export const InvoiceDocumentPage: React.FC<InvoiceDocumentPageProps> = ({ backTo, backLabel }) => {
  const { invoiceId } = useParams();
  const id = Number(invoiceId);
  const validId = Number.isInteger(id) && id > 0;
  const [result, setResult] = useState<{ id: number; data?: InvoiceDetails; error?: string }>();

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    invoicesApi
      .getInvoice(id, controller.signal)
      .then((data) => setResult({ id, data }))
      .catch((err: any) => {
        if (controller.signal.aborted) return;
        const status = err.response?.status;
        setResult({
          id,
          error:
            status === 403
              ? 'You are not allowed to view this invoice.'
              : status === 404
                ? 'Invoice not found.'
                : err.response?.data?.message || 'Unable to load the invoice. Please try again.',
        });
      });
    return () => controller.abort();
  }, [id, validId]);

  const current = result?.id === id ? result : undefined;
  const invoice = current?.data;
  const error = !validId ? 'Invoice not found.' : current?.error;
  const isReceipt = invoice?.status === 'Paid';
  const pendingPayment = invoice?.payments.find((p) => p.status === 'Pending') ?? null;
  // Invoices paid before payment records existed have no confirmed payment; fall back to the invoice fields
  const confirmedPayment = invoice?.payments.find((p) => p.status === 'Confirmed') ?? null;
  const receiptNumber = confirmedPayment?.receiptNumber ?? null;
  const title = invoice
    ? isReceipt
      ? `Receipt ${receiptNumber ?? invoice.invoiceNumber}`
      : `Invoice ${invoice.invoiceNumber}`
    : 'Invoice';

  useEffect(() => {
    document.title = `${title} · AgriFlow`;
  }, [title]);

  return (
    <div className="min-h-screen bg-[#f6f8f6] print:bg-white py-8 print:py-0 px-4">
      <div className="mx-auto max-w-[800px]">
        {/* Toolbar – hidden when printing */}
        <div className="mb-5 flex items-center justify-between gap-3 print:hidden">
          <Link
            to={backTo}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1E6B45] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" /> {backLabel}
          </Link>
          {invoice && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print / Save as PDF
            </button>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">
            {error}
          </div>
        )}
        {!error && !invoice && <p className="py-14 text-center text-sm text-[#637169]">Loading invoice…</p>}

        {invoice && (
          <article className="relative rounded-2xl border border-[#DDE5DE] bg-white p-10 print:border-0 print:p-0 print:rounded-none text-[#1B2B22]">
            {isReceipt && (
              <div
                aria-hidden="true"
                className="absolute right-10 top-28 rotate-[-12deg] rounded-lg border-4 border-[#1E6B45] px-4 py-1 text-3xl font-extrabold tracking-widest text-[#1E6B45] opacity-80"
              >
                PAID
              </div>
            )}

            {/* Header */}
            <header className="flex flex-wrap items-start justify-between gap-6 border-b border-[#DDE5DE] pb-6">
              <div>
                <div className="flex items-center gap-2 text-xl font-bold text-[#123827]">
                  <Sprout className="w-6 h-6 text-[#1E6B45]" /> AgriFlow
                </div>
                <p className="mt-1 text-xs text-[#637169]">Farm-to-business supply · Rwanda</p>
              </div>
              <div className="text-right">
                <h1 className="text-2xl font-bold">{isReceipt ? 'Payment receipt' : 'Invoice'}</h1>
                {isReceipt && receiptNumber ? (
                  <>
                    <p className="mt-1 text-sm font-semibold">{receiptNumber}</p>
                    <p className="text-xs text-[#637169]">for invoice {invoice.invoiceNumber}</p>
                  </>
                ) : (
                  <p className="mt-1 text-sm font-semibold">{invoice.invoiceNumber}</p>
                )}
                <span
                  className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${INVOICE_STATUS_TONES[invoice.status].pill}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${INVOICE_STATUS_TONES[invoice.status].dot}`} />
                  {invoice.status}
                </span>
              </div>
            </header>

            {/* Parties and dates */}
            <section className="grid gap-6 py-6 sm:grid-cols-3 text-sm">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">Billed to</p>
                <p className="mt-1 font-semibold">{invoice.buyerBusiness}</p>
                <p className="text-[#637169]">{invoice.deliveryAddress}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">Supplied by</p>
                <p className="mt-1 font-semibold">{invoice.farmName}</p>
                <p className="text-[#637169]">Order {invoice.orderNumber}</p>
              </div>
              <dl className="space-y-1">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#637169]">Issued</dt>
                  <dd className="font-medium">{longDay(invoice.issuedAt, true)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#637169]">Due</dt>
                  <dd className="font-medium">{longDay(invoice.dueDate)}</dd>
                </div>
                {invoice.paidAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#637169]">Paid</dt>
                    <dd className="font-medium">{longDay(invoice.paidAt, true)}</dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Lines */}
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5 text-right">Accepted</th>
                  <th className="px-3 py-2.5 text-right">Rejected</th>
                  <th className="px-3 py-2.5 text-right">Unit price</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.orderItemId} className="border-b border-[#DDE5DE] align-top">
                    <td className="px-3 py-3">
                      <p className="font-semibold">
                        {line.cropName} · Grade {line.grade}
                      </p>
                      <p className="text-xs text-[#637169]">{line.listingCode}</p>
                      {line.rejectReason && (
                        <p className="mt-1 text-xs text-[#637169]">Rejected: {line.rejectReason}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{qtyWithUnit(line.qtyAccepted, line.unit)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap text-[#637169]">
                      {line.qtyRejected > 0 ? qtyWithUnit(line.qtyRejected, line.unit) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{formatRwf(line.unitPrice)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap font-semibold">{formatRwf(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} className="px-3 pt-4 text-right font-semibold">
                    {isReceipt ? 'Amount paid' : 'Amount due'}
                  </td>
                  <td className="px-3 pt-4 text-right text-lg font-bold whitespace-nowrap">{formatRwf(invoice.amount)}</td>
                </tr>
              </tfoot>
            </table>
            <p className="mt-2 text-xs text-[#637169]">Billed on accepted quantity only. Rejected goods are not charged.</p>

            {/* Payment */}
            {isReceipt ? (
              <section className="mt-8 rounded-xl border border-[#DDE5DE] bg-[#F5F8F5] p-5 text-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">Payment</p>
                <p className="mt-2">
                  Received from <span className="font-semibold">{invoice.buyerBusiness}</span>, paid to{' '}
                  <span className="font-semibold">{invoice.farmName}</span>:{' '}
                  <span className="font-semibold">{formatRwf(confirmedPayment?.amount ?? invoice.amount)}</span>
                </p>
                <dl className="mt-3 grid gap-3 sm:grid-cols-3">
                  {receiptNumber && (
                    <div>
                      <dt className="text-[#637169]">Receipt no.</dt>
                      <dd className="font-semibold">{receiptNumber}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-[#637169]">Method</dt>
                    <dd className="font-semibold">
                      {confirmedPayment ? PAYMENT_METHOD_LABELS[confirmedPayment.method] : (invoice.paymentMethod ?? '—')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#637169]">Reference</dt>
                    <dd className="font-semibold break-all">
                      {confirmedPayment?.reference ?? invoice.paymentReference ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#637169]">Paid on</dt>
                    <dd className="font-semibold">
                      {confirmedPayment
                        ? longDay(confirmedPayment.paidOn)
                        : invoice.paidAt
                          ? longDay(invoice.paidAt.slice(0, 10))
                          : '—'}
                    </dd>
                  </div>
                  {confirmedPayment?.reviewedAt && (
                    <div>
                      <dt className="text-[#637169]">Confirmed</dt>
                      <dd className="font-semibold">{longDay(confirmedPayment.reviewedAt, true)} by AgriFlow</dd>
                    </div>
                  )}
                </dl>
              </section>
            ) : (
              <section className="mt-8 rounded-xl border border-[#F0D79C] bg-[#FFF3D6] p-5 text-sm">
                <p className="font-semibold">
                  Please pay {formatRwf(invoice.amount)} by {longDay(invoice.dueDate)}.
                </p>
                {pendingPayment ? (
                  <p className="mt-1 text-xs text-[#637169]">
                    A {PAYMENT_METHOD_LABELS[pendingPayment.method].toLowerCase()} payment (reference{' '}
                    {pendingPayment.reference}) was reported on {longDay(pendingPayment.paidOn)} and is waiting for
                    confirmation.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#637169]">
                    Pay by mobile money, bank transfer or cash, then report the reference from the Invoices page in your
                    AgriFlow buyer workspace.
                  </p>
                )}
              </section>
            )}

            {/* Payment attempts – on screen only, so the buyer can see why a payment was not accepted */}
            {!isReceipt && invoice.payments.length > 0 && (
              <section className="mt-6 text-sm print:hidden">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">Payment attempts</p>
                <ul className="mt-2 divide-y divide-[#DDE5DE] rounded-xl border border-[#DDE5DE]">
                  {invoice.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="font-semibold">
                          {PAYMENT_METHOD_LABELS[p.method]} · {formatRwf(p.amount)}
                        </p>
                        <p className="text-xs text-[#637169]">
                          Reference {p.reference} · paid {longDay(p.paidOn)} · reported {longDay(p.submittedAt, true)}
                        </p>
                        {p.rejectReason && <p className="mt-1 text-xs text-[#B3392F]">Not accepted: {p.rejectReason}</p>}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          p.status === 'Rejected'
                            ? 'bg-[#FBE6E3] text-[#B3392F]'
                            : p.status === 'Pending'
                              ? 'bg-[#FFF3D6] text-[#9A6B12]'
                              : 'bg-[#E3F1E7] text-[#1E6B45]'
                        }`}
                      >
                        {p.status === 'Pending' ? 'Awaiting confirmation' : p.status === 'Rejected' ? 'Not accepted' : 'Confirmed'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <footer className="mt-8 border-t border-[#DDE5DE] pt-4 text-xs text-[#637169]">
              {isReceipt
                ? 'Payment checked and confirmed by AgriFlow against the reference above.'
                : 'Generated by AgriFlow from the quantities accepted at the delivery check.'}
            </footer>
          </article>
        )}
      </div>
    </div>
  );
};
