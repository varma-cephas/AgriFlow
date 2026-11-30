import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Eye, EyeOff, Layers, PackageCheck, PackageX, Pencil, RefreshCw, Search, Tag } from 'lucide-react';
import { farmerListingsApi, listingError } from '../../api/farmerListingsApi';
import type { FarmListing, ListingChange, ListingFilter } from '../../api/farmerListingsApi';

const filters = [
  { value: 'All', label: 'All listings', key: 'all', icon: Layers, color: 'bg-emerald-50 text-emerald-800' },
  { value: 'Upcoming', label: 'Upcoming', key: 'upcoming', icon: CalendarDays, color: 'bg-blue-50 text-blue-800' },
  { value: 'Available', label: 'Available', key: 'available', icon: PackageCheck, color: 'bg-green-50 text-green-800' },
  { value: 'SoldOut', label: 'Sold out', key: 'soldOut', icon: PackageX, color: 'bg-amber-50 text-amber-800' },
  { value: 'Hidden', label: 'Hidden', key: 'hidden', icon: EyeOff, color: 'bg-slate-100 text-slate-700' },
] as const;
const statusLabel = { Upcoming: 'Upcoming', Available: 'Available', SoldOut: 'Sold out', Hidden: 'Hidden' };
const statusColor = {
  Upcoming: 'bg-blue-50 text-blue-800', Available: 'bg-agri-50 text-agri-800',
  SoldOut: 'bg-amber-50 text-amber-800', Hidden: 'bg-slate-100 text-slate-700',
};
const numbers = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const card = 'rounded-xl border border-slate-200 bg-white p-5';
const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primary = 'rounded-lg bg-agri-800 px-4 py-2 text-sm font-semibold text-white hover:bg-agri-900 disabled:opacity-50';
const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal';
const listingGrid = 'gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,.9fr)_minmax(0,1.35fr)_minmax(0,.8fr)_minmax(0,1fr)] xl:items-center';

function TermsForm({ listing, busy, onCancel, onSave }: {
  listing: FarmListing;
  busy: boolean;
  onCancel: () => void;
  onSave: (change: ListingChange) => void;
}) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const unit = String(data.get('unit') ?? '').trim();
    if (!unit) {
      setError('Enter a unit for this listing.');
      return;
    }
    setError('');
    onSave({ action: 'terms', terms: {
      price: Number(data.get('price')), minimumOrder: Number(data.get('minimumOrder')),
      unit, grade: String(data.get('grade')),
    } });
  }
  return <form onSubmit={submit} className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="font-semibold">Edit terms</legend>
      <p className="text-sm text-slate-600">
        New reservations and orders use these terms. Existing orders keep their original unit price.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">Price per unit (RWF)
          <input className={field} name="price" type="number" min="0.01" max="9999999999.99" step="0.01" required defaultValue={listing.pricePerUnit} />
        </label>
        <label className="grid gap-1 text-sm font-medium">Minimum order
          <input className={field} name="minimumOrder" type="number" min="0.01" max="99999999.99" step="0.01" required defaultValue={listing.minimumOrder} />
        </label>
        <label className="grid gap-1 text-sm font-medium">Unit
          <input className={field} name="unit" required maxLength={20} defaultValue={listing.unit} />
        </label>
        <label className="grid gap-1 text-sm font-medium">Grade
          <select className={field} name="grade" defaultValue={listing.grade}><option>A</option><option>B</option><option>C</option></select>
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary}>{busy ? 'Saving…' : 'Save terms'}</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}

export function FarmerListings({ farmerId }: { farmerId?: number }) {
  const [filter, setFilter] = useState<ListingFilter>('All');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<Awaited<ReturnType<typeof farmerListingsApi.list>>>();
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<{ id: number; action: ListingChange['action'] }>();

  useEffect(() => {
    const controller = new AbortController();
    farmerListingsApi.list(filter, farmerId, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setData(undefined);
        setError(listingError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, farmerId, reload]);

  function refresh() {
    setError('');
    setLoading(true);
    setReload(value => value + 1);
  }

  async function update(listing: FarmListing, change: ListingChange) {
    if (loading || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await farmerListingsApi.update(listing.id, change, farmerId);
      setSelected(undefined);
      setNotice(`${listing.listingCode} ${{ terms: 'terms updated', hide: 'hidden', publish: 'published' }[change.action]}.`);
      refresh();
    } catch (error) {
      setError(listingError(error));
    } finally {
      setSaving(false);
    }
  }

  const query = search.trim().toLowerCase();
  const visibleListings = data?.listings.filter(listing => [listing.crop.name, listing.listingCode, listing.batch.code]
    .some(value => value.toLowerCase().includes(query)));

  return <section aria-label="Manage listings" className="space-y-4 text-[#20342a]">
    <div role="group" aria-label="Filter by listing status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {filters.map(({ value, label, key, icon: Icon, color }) => <button key={value} type="button" aria-pressed={filter === value}
          disabled={saving} className={`flex min-w-0 items-center gap-3 rounded-xl border bg-white p-3 text-left shadow-sm hover:bg-[#f8fbf8] disabled:opacity-50 ${filter === value ? 'border-agri-700 ring-1 ring-agri-700' : 'border-[#dce6dd]'}`} onClick={() => {
            if (value === filter) return;
            setFilter(value);
            setSelected(undefined);
            setNotice('');
            refresh();
          }}>
          <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${color}`}><Icon size={16} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-medium text-slate-600">{label}</span>
            <span className="block text-lg font-bold tabular-nums">{data?.counts[key] ?? '—'}</span>
          </span>
        </button>)}
    </div>
    {notice && <p role="status" className="rounded-lg bg-agri-50 p-3 text-sm text-agri-900">{notice}</p>}
    <div className={`${card} border-[#dce6dd] shadow-sm`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex w-full items-center gap-2 rounded-lg border border-[#dce6dd] px-3 text-slate-500 sm:max-w-xs">
          <Search size={16} aria-hidden="true" />
          <input aria-label="Search listings" className="min-w-0 flex-1 py-2 text-sm text-slate-900" type="search"
            placeholder="Search crop, listing or batch" value={search}
            onChange={event => { setSearch(event.target.value); setSelected(undefined); setError(''); }} disabled={saving || !data} />
        </label>
        <button type="button" className={button} disabled={saving || loading} onClick={() => {
          setSelected(undefined);
          refresh();
        }}><RefreshCw size={15} /> Refresh</button>
      </div>
    {error && !selected && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {loading && <p className="py-5 text-sm text-slate-600" role="status">Loading listings…</p>}
    {!loading && visibleListings?.length === 0 && <p className="py-5 text-sm text-slate-600">
      {query ? 'No listings match your search.' : filter === 'All' ? 'There are no listings for this farm yet.' : `There are no ${statusLabel[filter].toLowerCase()} listings.`}
    </p>}
    {!loading && Boolean(visibleListings?.length) && <div aria-hidden="true" className={`${listingGrid} hidden rounded-lg bg-[#edf3ee] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#52695c] xl:grid`}>
      <span>Listing / batch</span><span>Terms</span><span>Quantities</span><span>Status</span><span>Actions</span>
    </div>}
    {!loading && visibleListings?.map(listing => {
      const active = selected?.id === listing.id ? selected.action : undefined;
      const adminHidden = listing.status === 'Hidden' && listing.hiddenBy === 'Admin';
      const publish = listing.status === 'Hidden';
      const quantities = [
        ['Estimated', listing.estimatedQuantity], ['Available', listing.availableQuantity],
        ['Reserved', listing.reservedQuantity], ['Ordered', listing.orderedQuantity],
      ] as const;
      return <article key={listing.id} className="border-b border-[#e1e8e2] px-3 py-4 last:border-b-0">
        <div className={`grid ${listingGrid}`}>
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#e0eee4] text-agri-800"><Tag size={15} /></span>
          <div>
            <h2 className="break-words text-sm font-bold">{listing.crop.name} <span className="text-xs font-medium text-slate-600">· Grade {listing.grade}</span></h2>
            <p className="break-words text-xs text-slate-500">{listing.listingCode} · Batch {listing.batch.code}</p>
          </div>
          </div>
        <p className="break-words text-sm">
          <strong>{numbers.format(listing.pricePerUnit)} RWF</strong> / {listing.unit}
          <span className="block text-xs text-slate-600">Minimum {numbers.format(listing.minimumOrder)} {listing.unit}</span>
        </p>
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
          {quantities.map(([label, quantity]) => <div key={label} className="min-w-0 break-words">
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-xs font-semibold">{quantity === null ? '—' : `${numbers.format(quantity)} ${listing.unit}`}</dd>
          </div>)}
        </dl>
        <div><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusColor[listing.status]}`}>{statusLabel[listing.status]}</span></div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={button} disabled={saving} onClick={() => {
            setError('');
            setSelected({ id: listing.id, action: 'terms' });
          }}><Pencil size={15} /> Edit terms</button>
          {adminHidden ? <span className="text-sm text-slate-600">Hidden by an administrator</span> :
            <button type="button" className={button} disabled={saving} onClick={() => {
              setError('');
              setSelected({ id: listing.id, action: publish ? 'publish' : 'hide' });
            }}>{publish ? <><Eye size={16} /> Publish</> : <><EyeOff size={16} /> Hide</>}</button>}
        </div>
        </div>
        {active === 'terms' && <TermsForm listing={listing} busy={saving} onCancel={() => {
          setSelected(undefined);
          setError('');
        }} onSave={change => update(listing, change)} />}
        {(active === 'hide' || active === 'publish') && <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-medium">{active === 'hide' ? 'Hide this listing from buyers?' : 'Publish this listing for buyers?'}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" className={primary} disabled={saving} onClick={() => update(listing, { action: active })}>
              {saving ? 'Saving…' : active === 'hide' ? 'Hide listing' : 'Publish listing'}
            </button>
            <button type="button" className={button} disabled={saving} onClick={() => {
              setSelected(undefined);
              setError('');
            }}>Cancel</button>
          </div>
        </div>}
        {active && error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      </article>;
    })}
    </div>
  </section>;
}

export function FarmerListingsPage() {
  return <div className="space-y-5">
    <header className="flex items-start gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#e0eee4] text-agri-800"><Tag size={21} /></span>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My listings</h1>
        <p className="mt-1 text-sm text-slate-600">Manage listing terms and what buyers can see.</p>
      </div>
    </header>
    <FarmerListings />
  </div>;
}
