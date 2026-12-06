import React, { useEffect, useState } from 'react';
import { ArrowLeft, Printer, Sprout } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { invoicesApi } from '../api/invoicesApi';
import type { InvoiceDetails } from '../types/invoice';
import { formatRwf, qtyWithUnit } from '../components/buyer/orderFormat';
import { dateTime, INVOICE_STATUS_TONES, longDay } from '../components/invoiceFormat';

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
  const title = invoice ? `${isReceipt ? 'Receipt' : 'Invoice'} ${invoice.invoiceNumber}` : 'Invoice';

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
                <p className="mt-1 text-sm font-semibold">{invoice.invoiceNumber}</p>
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
                <dl className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div>
                    <dt className="text-[#637169]">Method</dt>
                    <dd className="font-semibold">{invoice.paymentMethod ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#637169]">Reference</dt>
                    <dd className="font-semibold break-all">{invoice.paymentReference ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[#637169]">Recorded</dt>
                    <dd className="font-semibold">{invoice.paidAt ? dateTime(invoice.paidAt) : '—'}</dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section className="mt-8 rounded-xl border border-[#F0D79C] bg-[#FFF3D6] p-5 text-sm">
                <p className="font-semibold">
                  Please pay {formatRwf(invoice.amount)} by {longDay(invoice.dueDate)}.
                </p>
                <p className="mt-1 text-xs text-[#637169]">Pay from the Invoices page in your AgriFlow buyer workspace.</p>
              </section>
            )}

            <footer className="mt-8 border-t border-[#DDE5DE] pt-4 text-xs text-[#637169]">
              {isReceipt
                ? 'Payments are simulated in this release. This receipt records the payment in AgriFlow; no money was moved.'
                : 'Generated by AgriFlow from the quantities accepted at the delivery check.'}
            </footer>
          </article>
        )}
      </div>
    </div>
  );
};
