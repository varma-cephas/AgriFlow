import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CircleCheck, Flag, MapPin, Package, Sprout, Store } from 'lucide-react';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { Stars } from '../../components/Stars';
import ReserveModal from '../../components/buyer/ReserveModal';
import { OrderPlacedModal } from '../../components/buyer/OrderPlacedModal';
import { ReportListingModal } from '../../components/buyer/ReportListingModal';
import { useAuth } from '../../context/AuthContext';
import { listingApi } from '../../api/listingApi';
import type { ListingDetail, PlaceOrderResponse } from '../../types/listing';
import type { MarketplaceListing } from '../../types/marketplace';

// Listing details with "Place an order" (AGRI-24) and "Report listing" (AGRI-40)

// ---------- Formatting helpers ----------

function qtyText(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function plural(unit: string, qty: number): string {
  return qty === 1 || unit.endsWith('s') ? unit : `${unit}s`;
}

function rwf(n: number): string {
  return `RWF ${Math.round(n).toLocaleString('en-US')}`;
}

// Date-only values (yyyy-MM-dd) are read as local dates so they don't shift a day.
function fmtDate(value: string): string {
  const d = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- Presentational pieces ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const inputClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-3 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]';

const Pill: React.FC<{ tone: string; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
    <span className="w-1.5 h-1.5 rounded-full bg-current" />
    {children}
  </span>
);

const DetailRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between gap-4 border-b border-[#DDE5DE] py-3.5 text-sm">
    <dt className="text-[#637169]">{label}</dt>
    <dd className="font-semibold text-[#1B2B22] text-right">{value}</dd>
  </div>
);

const TraceStep: React.FC<{ icon: React.ElementType; title: string; detail: string }> = ({
  icon: Icon,
  title,
  detail,
}) => (
  <div className="flex flex-col items-center text-center gap-2 flex-1 min-w-[120px]">
    <div className="w-10 h-10 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center">
      <Icon className="w-5 h-5" />
    </div>
    <p className="text-sm font-semibold text-[#1B2B22]">{title}</p>
    <p className="text-xs text-[#637169]">{detail}</p>
  </div>
);

// ---------- Page ----------

export const ListingDetailsPage: React.FC = () => {
  const { listingId } = useParams();
  const id = Number(listingId);
  const navigate = useNavigate();
  const { profile } = useAuth();

  const business = profile?.buyerBusiness;
  const deliveryAddress = business
    ? business.address.toLowerCase().includes(business.city.toLowerCase())
      ? business.address
      : `${business.address}, ${business.city}`
    : '';

  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [settled, setSettled] = useState<{ key: string; error: string | null; notFound: boolean } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [today] = useState(() => isoDay(new Date()));
  const [quantity, setQuantity] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return isoDay(d);
  });
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlaceOrderResponse | null>(null);

  const [showReport, setShowReport] = useState(false);
  const [showReserve, setShowReserve] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const requestKey = `${id}-${reloadKey}`;
  const loading = settled?.key !== requestKey;

  useEffect(() => {
    let cancelled = false;
    if (!Number.isInteger(id) || id <= 0) {
      Promise.resolve().then(() => {
        if (!cancelled) setSettled({ key: requestKey, error: null, notFound: true });
      });
      return () => {
        cancelled = true;
      };
    }
    listingApi
      .getListing(id)
      .then((data) => {
        if (cancelled) return;
        setListing(data);
        setSettled({ key: requestKey, error: null, notFound: false });
      })
      .catch((err: any) => {
        if (cancelled) return;
        const notFound = err.response?.status === 404;
        setSettled({
          key: requestKey,
          notFound,
          error: notFound ? null : err.response?.data?.message || 'Unable to load this listing. Please try again.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [id, requestKey]);

  const comingSoon = (label: string) => showToast(`${label} is coming soon.`);

  // ---------- Loading / errors ----------
  if (!listing || (settled && settled.notFound)) {
    const notFound = !loading && settled?.notFound;
    const error = !loading ? settled?.error : null;
    return (
      <BuyerLayout breadcrumb="Marketplace" onComingSoon={comingSoon}>
        <Link
          to="/buyer/marketplace"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E6B45] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to marketplace
        </Link>
        <div className={`${cardClass} mt-5 p-10 text-center text-sm text-[#637169]`}>
          {notFound ? (
            'This listing is not available. It may have been removed or hidden.'
          ) : error ? (
            <span className="text-[#B3392F]">
              {error}{' '}
              <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="font-semibold underline cursor-pointer">
                Retry
              </button>
            </span>
          ) : (
            'Loading listing…'
          )}
        </div>
      </BuyerLayout>
    );
  }

  // ---------- Derived values ----------
  const l = listing;
  const t = l.traceability;
  const available = l.status === 'Available';
  const upcoming = l.status === 'Upcoming';
  const unitLabel = l.unitSizeKg ? `${capitalise(l.unit)} (${qtyText(l.unitSizeKg)} kg)` : capitalise(l.unit);

  const qty = Number(quantity);
  const qtyEntered = quantity.trim() !== '';
  const qtyError = !qtyEntered
    ? null
    : !Number.isFinite(qty) || qty <= 0
      ? 'Enter a quantity above zero.'
      : Math.round(qty * 100) !== qty * 100
        ? 'Use at most 2 decimal places.'
        : qty < l.minOrderQty
          ? `The minimum order is ${qtyText(l.minOrderQty)} ${plural(l.unit, l.minOrderQty)}.`
          : qty > l.availableQty
            ? `Only ${qtyText(l.availableQty)} ${plural(l.unit, l.availableQty)} are available.`
            : null;
  const dateError = !deliveryDate ? 'Choose a delivery date.' : deliveryDate < today ? 'The date cannot be in the past.' : null;
  const subtotal = qtyEntered && !qtyError ? qty * l.pricePerUnit : 0;
  const canPlace = qtyEntered && !qtyError && !dateError && !!deliveryAddress && !placing;

  const handlePlaceOrder = async () => {
    if (!canPlace) return;
    setPlacing(true);
    setOrderError(null);
    try {
      const result = await listingApi.placeOrder({ listingId: l.id, quantity: qty, deliveryDate, deliveryAddress });
      setPlaced(result);
      setQuantity('');
      setReloadKey((k) => k + 1); // remaining quantity changed
    } catch (err: any) {
      setOrderError(err.response?.data?.message || 'Unable to place the order. Please try again.');
    } finally {
      setPlacing(false);
    }
  };

  const handleReport = async (reason: string) => {
    await listingApi.reportListing(l.id, reason); // errors are shown inside the pop-up
    setShowReport(false);
    showToast('Thanks – your report was sent. An admin will review it.');
  };

  // ReserveModal expects a marketplace card; build one from the details.
  const reserveListing: MarketplaceListing = {
    id: l.id,
    code: l.code,
    crop: l.crop,
    grade: l.grade,
    farmName: l.farm.farmName,
    district: l.farm.district,
    province: l.farm.province,
    status: 'Upcoming',
    pricePerUnit: l.pricePerUnit,
    unit: l.unit,
    minOrderQty: l.minOrderQty,
    availableQty: l.availableQty,
    harvestDate: t.expectedHarvestDate,
  };

  const harvestedText = t.harvestDate
    ? `${fmtDate(t.harvestDate)}${t.harvestAmount ? ` · ${qtyText(t.harvestAmount)} ${plural(t.harvestUnit ?? l.unit, t.harvestAmount)}` : ''}`
    : `Expected ≈ ${fmtDate(t.expectedHarvestDate)}`;

  const track = l.farm.trackRecord;

  return (
    <BuyerLayout breadcrumb={`Marketplace / ${l.crop}`} onComingSoon={comingSoon}>
      <Link
        to="/buyer/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E6B45] hover:underline"
      >
        <ArrowLeft className="w-4 h-4" /> Back to marketplace
      </Link>

      <div className={`mt-5 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-6 ${loading ? 'opacity-70' : ''}`}>
        {/* ---------- Left column ---------- */}
        <div className="space-y-6 min-w-0">
          {/* Header */}
          <section className={`${cardClass} p-7`}>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-[#FFF3D6] text-[#9A6B12] flex items-center justify-center text-xl font-bold shrink-0">
                  {l.crop.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">{l.crop}</h1>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {available && <Pill tone="bg-[#E3F1E7] text-[#1E6B45]">Available</Pill>}
                    {upcoming && <Pill tone="bg-[#E4EDFB] text-[#2558A8]">Upcoming</Pill>}
                    {l.status === 'SoldOut' && <Pill tone="bg-[#EEF1EF] text-[#637169]">Sold out</Pill>}
                    <Pill tone="bg-[#EEF1EF] text-[#1B2B22]">Grade {l.grade}</Pill>
                    <Pill tone="bg-[#E4EDFB] text-[#2558A8]">Verified farm</Pill>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReport(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#637169] hover:text-[#B3392F] cursor-pointer shrink-0"
              >
                <Flag className="w-3.5 h-3.5" /> Report listing
              </button>
            </div>
            {l.description && <p className="mt-4 text-sm text-[#637169] leading-relaxed">{l.description}</p>}
          </section>

          {/* About this harvest */}
          <section className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">About this harvest</h2>
            <dl className="mt-2">
              <DetailRow label="Farm" value={`${l.farm.farmName} · ${l.farm.farmerName}`} />
              <DetailRow label="Province" value={`${l.farm.district}, ${l.farm.province}`} />
              <DetailRow label="Listing / batch" value={`${l.code} · ${t.batchCode}`} />
              <DetailRow label="Selling unit" value={unitLabel} />
              <DetailRow label={t.harvestDate ? 'Harvested' : 'Harvest'} value={harvestedText} />
              <DetailRow
                label={upcoming ? 'Left to reserve' : 'Remaining'}
                value={`${upcoming ? '≈ ' : ''}${qtyText(l.availableQty)} ${plural(l.unit, l.availableQty)}`}
              />
            </dl>
          </section>

          {/* Traceability */}
          <section className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">Traceability</h2>
            <p className="text-xs text-[#637169] mt-1">From seed to sale, recorded on AgriFlow</p>
            <div className="mt-5 flex flex-wrap gap-4">
              <TraceStep
                icon={Package}
                title="Seed stock"
                detail={[l.crop, t.seedVariety, t.seedSupplier].filter(Boolean).join(' · ')}
              />
              <TraceStep
                icon={Sprout}
                title="Planted"
                detail={[fmtDate(t.plantingDate), t.fieldName].filter(Boolean).join(' · ')}
              />
              <TraceStep
                icon={CircleCheck}
                title={t.harvestDate ? 'Harvested' : 'Harvest expected'}
                detail={
                  t.harvestDate
                    ? [fmtDate(t.harvestDate), t.harvestAmount ? `${qtyText(t.harvestAmount)} ${plural(t.harvestUnit ?? l.unit, t.harvestAmount)}` : null]
                        .filter(Boolean)
                        .join(' · ')
                    : `≈ ${fmtDate(t.expectedHarvestDate)}`
                }
              />
              <TraceStep icon={Store} title="Listed" detail={`${fmtDate(t.listedAt)} · ${l.code}`} />
            </div>
          </section>
        </div>

        {/* ---------- Right column ---------- */}
        <div className="space-y-6">
          <section className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">{upcoming ? 'Reserve supply' : 'Place an order'}</h2>
            <p className="mt-3 text-[28px] font-bold text-[#1B2B22] leading-none">
              {rwf(l.pricePerUnit)} <span className="text-sm font-normal text-[#637169]">per {l.unit}</span>
            </p>
            <p className="mt-2 text-xs text-[#637169]">
              {upcoming ? '≈ ' : ''}
              {qtyText(l.availableQty)} {plural(l.unit, l.availableQty)} {upcoming ? 'left to reserve' : 'available'} · minimum
              order {qtyText(l.minOrderQty)} {plural(l.unit, l.minOrderQty)}
            </p>

            {available && (
              <>
                <label htmlFor="order-qty" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
                  Quantity <span className="text-[#B3392F]">*</span>
                </label>
                <div className="relative">
                  <input
                    id="order-qty"
                    type="number"
                    inputMode="decimal"
                    min={l.minOrderQty}
                    max={l.availableQty}
                    step="any"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      setOrderError(null);
                    }}
                    placeholder={String(l.minOrderQty)}
                    className={`${inputClass} pr-20 ${qtyError ? 'border-[#B3392F]' : ''}`}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-[#637169]">
                    {plural(l.unit, 2)}
                  </span>
                </div>
                {qtyError && <p className="mt-1 text-xs text-[#B3392F]">{qtyError}</p>}

                <label htmlFor="order-date" className="block mt-4 mb-2 text-xs font-semibold text-[#1B2B22]">
                  Delivery date <span className="text-[#B3392F]">*</span>
                </label>
                <div className="relative">
                  <CalendarDays className="w-4 h-4 text-[#637169] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="order-date"
                    type="date"
                    min={today}
                    value={deliveryDate}
                    onChange={(e) => {
                      setDeliveryDate(e.target.value);
                      setOrderError(null);
                    }}
                    className={`${inputClass} pl-11`}
                  />
                </div>
                {dateError && <p className="mt-1 text-xs text-[#B3392F]">{dateError}</p>}

                <label htmlFor="order-address" className="block mt-4 mb-2 text-xs font-semibold text-[#1B2B22]">
                  Deliver to <span className="text-[#B3392F]">*</span>
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#637169] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select id="order-address" className={`${inputClass} pl-11 appearance-none`} value={deliveryAddress} disabled={!deliveryAddress} onChange={() => {}}>
                    <option value={deliveryAddress}>
                      {business ? `${business.name} · ${deliveryAddress}` : 'Loading your business address…'}
                    </option>
                  </select>
                </div>

                <dl className="mt-4">
                  <DetailRow
                    label={`Subtotal (${qtyEntered && !qtyError ? qtyText(qty) : 0} × ${rwf(l.pricePerUnit)})`}
                    value={rwf(subtotal)}
                  />
                  <DetailRow label="Delivery" value="Arranged with farm" />
                  <DetailRow label="Estimated total" value={rwf(subtotal)} />
                </dl>

                {orderError && (
                  <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{orderError}</div>
                )}

                <button
                  type="button"
                  onClick={handlePlaceOrder}
                  disabled={!canPlace}
                  className="mt-5 w-full rounded-[10px] bg-[#1E6B45] px-4 py-3 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {placing ? 'Placing order…' : 'Place order'}
                </button>
                <p className="mt-3 text-xs text-[#637169] leading-relaxed">
                  The farm confirms within 2 days. You're invoiced only for what you accept on delivery.
                </p>
              </>
            )}

            {upcoming && (
              <>
                <p className="mt-4 text-sm text-[#637169] leading-relaxed">
                  This harvest is expected around {fmtDate(t.expectedHarvestDate)}. Reserve now; reservations are filled
                  oldest first when the farmer records the harvest.
                </p>
                <button
                  type="button"
                  onClick={() => setShowReserve(true)}
                  disabled={!l.openForReservation || l.availableQty <= 0}
                  className="mt-5 w-full rounded-[10px] bg-[#1E6B45] px-4 py-3 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {l.openForReservation && l.availableQty > 0 ? 'Reserve supply' : 'Reservations closed'}
                </button>
              </>
            )}

            {l.status === 'SoldOut' && (
              <p className="mt-4 text-sm text-[#637169]">This listing is sold out.</p>
            )}
          </section>

          {/* Farm track record */}
          <section className={`${cardClass} p-6`}>
            <h2 className="text-base font-bold text-[#1B2B22]">{l.farm.farmName}</h2>
            <p className="text-xs text-[#637169] mt-1">
              {l.farm.farmerName} · {l.farm.district}, {l.farm.province}
            </p>
            <dl className="mt-2">
              <DetailRow label="Orders delivered" value={track.ordersDelivered} />
              <DetailRow label="On-time delivery" value={track.onTimePercent === null ? '—' : `${track.onTimePercent}%`} />
              <DetailRow
                label="Rejected on delivery"
                value={track.rejectedPercent === null ? '—' : `${track.rejectedPercent}%`}
              />
              <DetailRow
                label="Buyer rating"
                value={
                  l.farm.rating?.average != null ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Stars value={l.farm.rating.average} size={13} /> {l.farm.rating.average.toFixed(1)} · {l.farm.rating.count} ratings
                    </span>
                  ) : (
                    'Not enough ratings yet'
                  )
                }
              />
            </dl>
            {l.farm.rating && l.farm.rating.recent.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-[#EEF2EE] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#637169]">What buyers say</h3>
                {l.farm.rating.recent.map((r, i) => (
                  <figure key={i}>
                    <Stars value={r.stars} size={11} />
                    <blockquote className="mt-1 text-sm text-[#1B2B22]">“{r.comment}”</blockquote>
                    <figcaption className="mt-0.5 text-xs text-[#637169]">
                      {r.buyer} · {fmtDate(r.createdAt.slice(0, 10))}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {placed && (
        <OrderPlacedModal
          order={placed}
          grade={l.grade}
          farmName={l.farm.farmName}
          deliveryAddress={deliveryAddress}
          onBackToMarketplace={() => navigate('/buyer/marketplace')}
          onViewOrder={() => navigate('/buyer/orders')}
          onClose={() => setPlaced(null)}
        />
      )}

      {showReport && (
        <ReportListingModal
          crop={l.crop}
          farmName={l.farm.farmName}
          onSubmit={handleReport}
          onClose={() => setShowReport(false)}
        />
      )}

      {showReserve && (
        <ReserveModal
          listing={reserveListing}
          deliverTo={business?.name ?? 'Your business'}
          onClose={() => setShowReserve(false)}
          onDone={(message) => {
            setShowReserve(false);
            showToast(message);
            setReloadKey((k) => k + 1);
          }}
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
