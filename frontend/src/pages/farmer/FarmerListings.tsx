import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Info, Pencil, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { farmerListingsApi, listingError } from '../../api/farmerListingsApi';
import type { FarmListing, ListingChange, ListingFilter } from '../../api/farmerListingsApi';
import { Modal } from './farmerUi';
import './farmerUi.css';

const filters = [
  { value: 'All', label: 'All', key: 'all' },
  { value: 'Upcoming', label: 'Upcoming', key: 'upcoming' },
  { value: 'Available', label: 'Available', key: 'available' },
  { value: 'SoldOut', label: 'Sold out', key: 'soldOut' },
  { value: 'Hidden', label: 'Hidden', key: 'hidden' },
] as const;
const statusLabel = { Upcoming: 'Upcoming', Available: 'Available', SoldOut: 'Sold out', Hidden: 'Hidden' };
const statusStyle = {
  Upcoming: 'bg-[#e4edfb] text-[#2558a8]',
  Available: 'bg-[#e3f1e7] text-[#1e6b45]',
  SoldOut: 'bg-[#eef1ef] text-[#637169]',
  Hidden: 'bg-[#eef1ef] text-[#637169]',
};
const avatarTones = ['bg-[#fbe6e3] text-[#b3392f]', 'bg-[#fff3d6] text-[#9a6b12]', 'bg-[#e3f1e7] text-[#1e6b45]'];
const sellingUnits = ['crate', 'bag', 'kg', 'tonne'];

const numbers = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const fmt = (value: number) => numbers.format(value);
const plural = (unit: string, value: number) => value === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : unit + 's';
const qty = (value: number, unit: string) => fmt(value) + ' ' + plural(unit, value);
const longDate = (value: string) => new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const capitalise = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const linkClass = 'text-left text-sm font-semibold text-[#1e6b45] hover:underline disabled:opacity-50';
const mutedLinkClass = 'text-left text-sm text-[#637169] hover:underline disabled:opacity-50';
const fieldClass = 'w-full rounded-[10px] border border-[#dde5de] bg-white px-3 py-2.5 text-sm font-normal text-[#1b2b22] focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]';

function TermsModal({ listing, farmerId, onClose, onSaved }: { listing: FarmListing; farmerId?: number; onClose: () => void; onSaved: () => void }) {
  const [unit, setUnit] = useState(listing.unit);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const committed = listing.reservedQuantity + listing.orderedQuantity;
  const units = sellingUnits.includes(listing.unit.toLowerCase()) ? sellingUnits : [listing.unit, ...sellingUnits];
  const unitLabel = (value: string) => capitalise(value) + (value === listing.unit && listing.unitSizeKg ? ` (${fmt(listing.unitSizeKg)} kg)` : '');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      await farmerListingsApi.update(listing.id, { action: 'terms', terms: {
        price: Number(data.get('price')), minimumOrder: Number(data.get('minimumOrder')), unit, grade: String(data.get('grade')),
      } }, farmerId);
      onSaved();
    } catch (failure) {
      setError(listingError(failure));
      setSaving(false);
    }
  }

  return <Modal title={`Edit listing terms · ${listing.listingCode} ${listing.crop.name}`}
    subtitle="Changes apply to new reservations and orders only." icon={<Pencil size={20} />} onClose={() => { if (!saving) onClose(); }}>
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5">
          <span>Price per {unit}<span className="aw-required">*</span></span>
          <span className="relative block">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-normal text-[#637169]">RWF</span>
            <input className={fieldClass + ' pl-12'} name="price" type="number" min="0.01" max="9999999999.99" step="0.01" required defaultValue={listing.pricePerUnit} />
          </span>
        </label>
        <label className="grid gap-1.5">
          <span>Minimum order<span className="aw-required">*</span></span>
          <span className="relative block">
            <input className={fieldClass + ' pr-20'} name="minimumOrder" type="number" min="0.01" max="99999999.99" step="0.01" required defaultValue={listing.minimumOrder} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-normal text-[#637169]">{plural(unit, 2)}</span>
          </span>
        </label>
        <label className="grid gap-1.5">
          Selling unit
          <select className={fieldClass} value={unit} onChange={event => setUnit(event.target.value)}>
            {units.map(value => <option key={value} value={value}>{unitLabel(value)}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5">
          Grade
          <select className={fieldClass} name="grade" defaultValue={listing.grade.toUpperCase()}>
            {['A', 'B', 'C'].map(grade => <option key={grade} value={grade}>Grade {grade}</option>)}
          </select>
        </label>
      </fieldset>
      {committed > 0 && <div className="mt-4 flex gap-3 rounded-xl border border-[#c9d9f3] bg-[#e4edfb] p-4">
        <Info size={18} className="mt-0.5 shrink-0 text-[#2558a8]" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-[#1b2b22]">{qty(committed, listing.unit)} already {listing.status === 'Upcoming' ? 'reserved' : 'ordered'} at RWF {fmt(listing.pricePerUnit)}</p>
          <p className="text-xs text-[#637169]">Existing reservations keep their original price.</p>
        </div>
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-[#b3392f]">{error}</p>}
      <footer>
        <button type="button" className="aw-button" disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="aw-button aw-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
      </footer>
    </form>
  </Modal>;
}

function QuantityCell({ listing }: { listing: FarmListing }) {
  const { unit, status } = listing;
  if (status === 'Upcoming') return <>
    <p className="font-semibold">≈ {qty(listing.estimatedQuantity ?? 0, unit)}</p>
    <p className="text-xs text-[#637169]">Harvest ≈ {longDate(listing.batch.predictedHarvestDate)}</p>
  </>;
  if (status === 'Hidden') return <>
    <p className="font-semibold">{qty(listing.availableQuantity || listing.estimatedQuantity || 0, unit)}</p>
    <p className="text-xs text-[#637169]">{listing.hiddenBy === 'Admin' ? 'Hidden by an administrator' : 'Hidden by you'}</p>
  </>;
  const total = listing.availableQuantity + listing.reservedQuantity + listing.orderedQuantity;
  return <p className="font-semibold">{fmt(listing.availableQuantity)} of {qty(total, unit)} left</p>;
}

function committedLabel(listing: FarmListing) {
  const committed = listing.reservedQuantity + listing.orderedQuantity;
  if (committed <= 0) return '—';
  return qty(committed, listing.unit) + (listing.status === 'Upcoming' ? ' reserved' : ' ordered');
}

export function FarmerListings({ farmerId }: { farmerId?: number }) {
  const [filter, setFilter] = useState<ListingFilter>('All');
  const [data, setData] = useState<Awaited<ReturnType<typeof farmerListingsApi.list>>>();
  const [loadedKey, setLoadedKey] = useState('');
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<FarmListing>();
  const requestKey = `${filter}:${farmerId}:${reload}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    const controller = new AbortController();
    const key = `${filter}:${farmerId}:${reload}`;
    farmerListingsApi.list(filter, farmerId, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError(''); setLoadedKey(key); } })
      .catch(failure => { if (!controller.signal.aborted) { setError(listingError(failure)); setLoadedKey(key); } });
    return () => controller.abort();
  }, [filter, farmerId, reload]);

  async function toggleVisibility(listing: FarmListing, action: 'hide' | 'publish') {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await farmerListingsApi.update(listing.id, { action } satisfies ListingChange, farmerId);
      setNotice(`${listing.listingCode} ${action === 'hide' ? 'is hidden from the marketplace' : 'is published again'}.`);
      setReload(value => value + 1);
    } catch (failure) {
      setError(listingError(failure));
    } finally {
      setSaving(false);
    }
  }

  return <section aria-label="Manage listings" className="space-y-5">
    <div role="group" aria-label="Filter by listing status" className="flex flex-wrap gap-2">
      {filters.map(({ value, label, key }) => {
        const active = filter === value;
        return <button key={value} type="button" aria-pressed={active} disabled={saving}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50 ${active ? 'border-[#1e6b45] bg-[#1e6b45] text-white' : 'border-[#dde5de] bg-white text-[#1b2b22] hover:border-[#8ab79e]'}`}
          onClick={() => { if (!active) { setFilter(value); setNotice(''); } }}>
          {label}<span className={`text-xs tabular-nums ${active ? 'text-white/80' : 'text-[#637169]'}`}>{data?.counts[key] ?? ''}</span>
        </button>;
      })}
    </div>

    {notice && <p role="status" className="rounded-[10px] bg-[#e3f1e7] px-3 py-2 text-sm text-[#1e6b45]">{notice}</p>}
    {error && <p role="alert" className="rounded-[10px] bg-[#fbe6e3] px-3 py-2 text-sm text-[#b3392f]">{error}</p>}

    <div className="rounded-2xl border border-[#dde5de] bg-white p-4 shadow-[0_2px_8px_rgba(15,51,31,0.06)] sm:p-6">
      {loading && <p className="py-6 text-center text-sm text-[#637169]" role="status">Loading listings…</p>}
      {!loading && data?.listings.length === 0 && <p className="py-6 text-center text-sm text-[#637169]">
        {filter === 'All' ? 'There are no listings for this farm yet.' : `There are no ${statusLabel[filter].toLowerCase()} listings.`}
      </p>}
      {!loading && Boolean(data?.listings.length) && <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] border-separate border-spacing-0 text-left text-sm text-[#1b2b22]">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#637169]">
              {['Listing', 'Status', 'Price', 'Min. order', 'Quantity', 'Reserved / ordered', 'Action'].map((label, index, all) =>
                <th key={label} scope="col" className={`bg-[#eef4ef] px-4 py-3 ${index === 0 ? 'rounded-l-[10px]' : ''} ${index === all.length - 1 ? 'rounded-r-[10px]' : ''}`}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {data!.listings.map((listing, index) => {
              const adminHidden = listing.status === 'Hidden' && listing.hiddenBy === 'Admin';
              return <tr key={listing.id} className="align-middle [&>td]:border-b [&>td]:border-[#e6ece7] [&>td]:px-4 [&>td]:py-4 last:[&>td]:border-b-0">
                <td>
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-[10px] text-sm font-semibold ${avatarTones[index % avatarTones.length]}`}>
                      {listing.crop.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold">{listing.listingCode} · {listing.crop.name}</p>
                      <p className="text-xs text-[#637169]">Batch {listing.batch.code} · Grade {listing.grade}</p>
                    </div>
                  </div>
                </td>
                <td><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle[listing.status]}`}>
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{statusLabel[listing.status]}</span></td>
                <td>
                  <p className="font-semibold">RWF {fmt(listing.pricePerUnit)}</p>
                  <p className="text-xs text-[#637169]">per {listing.unit}{listing.unitSizeKg ? ` (${fmt(listing.unitSizeKg)} kg)` : ''}</p>
                </td>
                <td>{qty(listing.minimumOrder, listing.unit)}</td>
                <td><QuantityCell listing={listing} /></td>
                <td>{committedLabel(listing)}</td>
                <td>
                  <div className="grid justify-items-start gap-1">
                    {(listing.status === 'Upcoming' || listing.status === 'Available') && <>
                      <button type="button" className={linkClass} disabled={saving} onClick={() => setEditing(listing)}>
                        {listing.status === 'Upcoming' ? 'Edit terms' : 'Edit price'}
                      </button>
                      <button type="button" className={mutedLinkClass} disabled={saving} onClick={() => toggleVisibility(listing, 'hide')}>Hide</button>
                    </>}
                    {listing.status === 'SoldOut' && <Link to="/farmer/orders?status=Confirmed" className={linkClass}>View orders</Link>}
                    {listing.status === 'Hidden' && (adminHidden
                      ? <span className="text-xs text-[#637169]">Contact support to publish</span>
                      : <button type="button" className={linkClass} disabled={saving} onClick={() => toggleVisibility(listing, 'publish')}>Publish again</button>)}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
    </div>

    <aside className="flex gap-3 rounded-xl border border-[#c9d9f3] bg-[#e4edfb] p-4">
      <Info size={18} className="mt-0.5 shrink-0 text-[#2558a8]" aria-hidden="true" />
      <div>
        <p className="text-sm font-semibold">Listings with orders are never deleted</p>
        <p className="text-xs text-[#637169]">Hide a listing to take it off the marketplace. Its reservations, orders and history stay intact.</p>
      </div>
    </aside>

    {editing && <TermsModal listing={editing} farmerId={farmerId} onClose={() => setEditing(undefined)} onSaved={() => {
      setNotice(`${editing.listingCode} terms updated.`);
      setEditing(undefined);
      setReload(value => value + 1);
    }} />}
  </section>;
}

export function FarmerListingsPage() {
  return <div className="space-y-6 text-[#1b2b22]">
    <header className="flex items-start gap-4">
      <span className="grid size-13 shrink-0 place-items-center rounded-[14px] bg-[#e3f1e7] text-[#1e6b45]"><Tag size={24} /></span>
      <div>
        <h1 className="text-[28px] font-bold tracking-tight">My listings</h1>
        <p className="mt-1 text-sm text-[#637169]">Upcoming listings open when you plant. They become available when you record the harvest.</p>
      </div>
    </header>
    <FarmerListings />
  </div>;
}
