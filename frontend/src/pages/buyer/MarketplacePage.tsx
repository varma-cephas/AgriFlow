import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Info, MapPin, Search, Store } from 'lucide-react';
import { BuyerLayout } from '../../components/buyer/BuyerLayout';
import { Stars } from '../../components/Stars';
import ReserveModal from '../../components/buyer/ReserveModal';
import { useAuth } from '../../context/AuthContext';
import { getMarketplace } from '../../api/marketplaceApi';
import type { MarketplaceListing, MarketplaceResponse } from '../../types/marketplace';

const rwf = (n: number) => `RWF ${n.toLocaleString('en-US')}`;
const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

const selectCls = 'rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700';

export default function MarketplacePage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<MarketplaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [crop, setCrop] = useState('');
  const [province, setProvince] = useState('');
  const [grade, setGrade] = useState('');
  const [sort, setSort] = useState('soonest');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [reserving, setReserving] = useState<MarketplaceListing | null>(null);
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getMarketplace({ tab, crop, province, grade, sort, search: debounced, page })
      .then((r) => { if (!cancelled) setData(r); })
      .catch(() => { if (!cancelled) setError('Could not load the marketplace.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tab, crop, province, grade, sort, debounced, page, refresh]);

  const showNotice = (m: string) => {
    setNotice(m);
    setTimeout(() => setNotice(''), 3500);
  };

  const reset = (fn: () => void) => { fn(); setPage(1); };

  const tabs = [
    { key: 'all', label: 'All', count: data?.counts.all ?? 0 },
    { key: 'available', label: 'Available now', count: data?.counts.available ?? 0 },
    { key: 'upcoming', label: 'Upcoming harvests', count: data?.counts.upcoming ?? 0 },
  ];

  return (
    <BuyerLayout>
      <div className="mx-auto max-w-[1100px] px-6 py-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-agri-50 text-agri-700">
            <Store size={20} />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-gray-900">Marketplace</h1>
            <p className="text-xs text-gray-500">
              Buy in bulk from verified farms. Order what's harvested, or reserve supply before it's harvested.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => reset(() => setTab(t.key))}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                tab === t.key ? 'border-agri-700 bg-agri-700 text-white' : 'border-gray-200 bg-white text-gray-700'
              }`}
            >
              {t.label} <span className="ml-1 opacity-70">{t.count}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2">
            <Search size={14} className="text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search crops or farms…"
              className="w-full text-xs outline-none"
            />
          </div>
          <select className={selectCls} value={crop} onChange={(e) => reset(() => setCrop(e.target.value))}>
            <option value="">Crop: All</option>
            {data?.filters.crops.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className={selectCls} value={province} onChange={(e) => reset(() => setProvince(e.target.value))}>
            <option value="">Province: All</option>
            {data?.filters.provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className={selectCls} value={grade} onChange={(e) => reset(() => setGrade(e.target.value))}>
            <option value="">Grade: Any</option>
            <option value="A">Grade A</option>
            <option value="B">Grade B</option>
            <option value="C">Grade C</option>
          </select>
          <select className={selectCls} value={sort} onChange={(e) => reset(() => setSort(e.target.value))}>
            <option value="soonest">Sort: Soonest</option>
            <option value="priceLow">Price: low to high</option>
            <option value="priceHigh">Price: high to low</option>
          </select>
        </div>

        <div className="mt-4 flex gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-blue-900">
          <Info size={14} className="mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold">How reservations work</p>
            <p className="text-[11px] text-blue-800/80">
              Reservations on upcoming harvests are filled in the order they were made. If a harvest is short you may
              receive less — you only pay for what is delivered and accepted.
            </p>
          </div>
        </div>

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}
        {loading && !data && <p className="mt-6 text-sm text-gray-500">Loading…</p>}
        {data && data.items.length === 0 && (
          <p className="mt-10 text-center text-sm text-gray-500">No listings match your filters.</p>
        )}

        <div className={`mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
          {data?.items.map((l) => {
            const upcoming = l.status === 'Upcoming';
            return (
              <div key={l.id} className="flex flex-col rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-center gap-3">
                  <div className={`flex h-9 w-9 items-center justify-center rounded-lg text-sm font-semibold ${
                    upcoming ? 'bg-red-50 text-red-500' : 'bg-agri-50 text-agri-700'}`}>
                    {l.crop[0]}
                  </div>
                  <div>
                    <Link
                      to={`/buyer/marketplace/${l.id}`}
                      className="text-sm font-semibold text-gray-900 hover:text-agri-700 hover:underline"
                    >
                      {l.crop}
                    </Link>
                    <p className="flex items-center gap-1 text-[11px] text-gray-500">
                      <MapPin size={10} /> {l.farmName} · {l.province}
                    </p>
                    {l.ratingAverage != null ? (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">
                        <Stars value={l.ratingAverage} size={10} /> {l.ratingAverage.toFixed(1)} ({l.ratingCount})
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-gray-400">Not enough ratings yet</p>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    upcoming ? 'bg-blue-50 text-blue-700' : 'bg-agri-50 text-agri-700'}`}>
                    ● {l.status}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-700">● Grade {l.grade}</span>
                </div>

                <p className="mt-3 text-lg font-bold text-gray-900">
                  {rwf(l.pricePerUnit)} <span className="text-[11px] font-normal text-gray-500">per {l.unit}</span>
                </p>

                <dl className="mt-3 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{upcoming ? 'Left to reserve' : 'Available'}</dt>
                    <dd className="font-semibold">{upcoming ? '≈ ' : ''}{l.availableQty} {l.unit}s</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Minimum order</dt>
                    <dd className="font-semibold">{l.minOrderQty} {l.unit}s</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-gray-500">{upcoming ? 'Expected harvest' : 'Harvested'}</dt>
                    <dd className="font-semibold">{upcoming ? '≈ ' : ''}{fmtDate(l.harvestDate)}</dd>
                  </div>
                </dl>

                <button
                  onClick={() => (upcoming ? setReserving(l) : navigate(`/buyer/marketplace/${l.id}`))}
                  className={`mt-4 rounded-lg px-3 py-2 text-xs font-semibold ${
                    upcoming ? 'border border-gray-200 bg-white text-gray-900' : 'bg-agri-700 text-white'}`}
                >
                  {upcoming ? 'Reserve supply' : 'Order now'}
                </button>
                <Link
                  to={`/buyer/marketplace/${l.id}`}
                  className="mt-2 text-center text-[11px] font-semibold text-agri-700 hover:underline"
                >
                  View details
                </Link>
              </div>
            );
          })}
        </div>

        {data && data.totalPages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-3 text-xs">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40">Previous</button>
            <span className="text-gray-500">Page {data.page} of {data.totalPages}</span>
            <button disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40">Next</button>
          </div>
        )}
      </div>

      {reserving && (
        <ReserveModal
          listing={reserving}
          deliverTo={profile?.buyerBusiness?.name ?? 'Your business'}
          onClose={() => setReserving(null)}
          onDone={(m) => { setReserving(null); showNotice(m); setRefresh((x) => x + 1); }}
        />
      )}

      {notice && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg bg-agri-900 px-4 py-2 text-xs text-white shadow-lg">
          {notice}
        </div>
      )}
    </BuyerLayout>
  );
}