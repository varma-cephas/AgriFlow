import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Sprout } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Link } from 'react-router-dom';
import { listActiveBatches } from '../../api/plantingBatchApi';
import type { ActivePlantingBatch } from '../../api/plantingBatchApi';
import { RecordHarvestModal } from '../../components/farmer/RecordHarvestModal';
import { useAuth } from '../../context/AuthContext';

const todayDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Kigali' });
const displayDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
type Filter = 'Active' | 'Growing' | 'Ready';

export function PlantingBatchesPage() {
  const { user } = useAuth();
  const [batches, setBatches] = useState<ActivePlantingBatch[]>([]);
  const [selected, setSelected] = useState<ActivePlantingBatch | null>(null);
  const [filter, setFilter] = useState<Filter>('Active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const today = todayDate();

  useEffect(() => {
    const controller = new AbortController();
    if (!user?.userId) { setError('Your account could not be identified. Please sign in again.'); setLoading(false); return; }
    setLoading(true);
    listActiveBatches(user.userId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setBatches(result);
      setError('');
      setLoading(false);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? 'Unable to load planting batches.' : 'Unable to load planting batches.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [user?.userId, reload]);

  const rows = useMemo(() => batches.filter(batch => {
    const ready = batch.predictedHarvestDate.slice(0, 10) <= today;
    return filter === 'Active' || (filter === 'Ready' ? ready : !ready);
  }), [batches, filter, today]);

  const statusOf = (batch: ActivePlantingBatch) => batch.predictedHarvestDate.slice(0, 10) <= today ? 'Ready' : 'Growing';

  return <section className="space-y-5" aria-labelledby="planting-batches-title">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-[#52715e]">Growing</p><h1 id="planting-batches-title" className="mt-1 text-3xl font-bold tracking-tight text-[#163a28]">Planting batches</h1><p className="mt-1 text-sm text-[#526458]">Track active crop batches and record harvest when they are ready.</p></div>
      <Link to="/farmer/planting-batches/new" className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#1b5e3a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174b31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b5e3a]"><Sprout size={17} aria-hidden="true" />+ Record planting</Link>
    </header>
    {notice && <p role="status" className="rounded-[10px] border border-[#b8d5c2] bg-[#eaf4ed] px-3 py-2 text-sm text-[#174b31]">{notice}</p>}
    {error && <div role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-4 text-sm text-[#8b2822]">{error}<button type="button" className="ml-3 font-semibold underline" onClick={() => setReload(value => value + 1)}>Retry</button></div>}

    <nav aria-label="Planting batch filters" className="flex flex-wrap gap-2">
      {(['Active', 'Growing', 'Ready'] as Filter[]).map(tab => <button key={tab} type="button" aria-pressed={filter === tab} onClick={() => setFilter(tab)} className={`rounded-full border px-4 py-2 text-sm font-semibold ${filter === tab ? 'border-[#1b5e3a] bg-[#1b5e3a] text-white' : 'border-[#e2e8f0] bg-white text-[#163a28] hover:border-[#1b5e3a]'}`}>
        {tab}{tab === 'Active' ? ` (${batches.length})` : ` (${batches.filter(batch => statusOf(batch) === tab).length})`}
      </button>)}
    </nav>

    <section className="overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-sm" aria-label="Active planting batches">
      {loading ? <p role="status" className="px-5 py-10 text-center text-sm text-[#526458]">Loading planting batches…</p> : rows.length === 0 ?
        <div className="px-5 py-10 text-center"><p className="text-sm text-[#526458]">{batches.length ? `There are no ${filter.toLowerCase()} batches.` : 'No active planting batches yet.'}</p>{!batches.length && <Link to="/farmer/planting-batches/new" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#174b31] hover:underline">Record your first planting <ArrowRight size={15} /></Link>}</div> :
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-[#f5f8f5] text-[11px] font-semibold uppercase tracking-wide text-[#526458]"><tr>
              {['Batch', 'Crop', 'Quantity planted', 'Planting date', 'Predicted harvest', 'Days remaining', 'Status', 'Action'].map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
            </tr></thead>
            <tbody>{rows.map(batch => {
              const status = statusOf(batch);
              const days = Math.max(0, batch.daysRemaining);
              return <tr key={batch.batchId} className="border-t border-[#e2e8f0] align-middle">
                <td className="px-4 py-4"><strong className="block text-[#163a28]">{batch.batchCode}</strong><span className="text-xs text-[#526458]">{batch.fieldName || 'Field not specified'}</span></td>
                <td className="px-4 py-4"><strong className="block">{batch.cropName} · {batch.variety}</strong>{batch.grade && <span className="text-xs text-[#526458]">Grade {batch.grade}</span>}</td>
                <td className="px-4 py-4 font-semibold tabular-nums">{formatNumber(batch.quantityPlanted)} {batch.seedUnit}</td>
                <td className="px-4 py-4">{displayDate(batch.plantingDate)}</td>
                <td className="px-4 py-4">{displayDate(batch.predictedHarvestDate)}</td>
                <td className="px-4 py-4">{status === 'Ready' ? 'Due' : `${days} ${days === 1 ? 'day' : 'days'}`}</td>
                <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status === 'Ready' ? 'bg-[#e4f0e7] text-[#174b31]' : 'bg-[#e8eef5] text-[#334e68]'}`}>{status}</span></td>
                <td className="px-4 py-4">{status === 'Ready' ? <button type="button" onClick={() => setSelected(batch)} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#174b31] hover:underline">Record harvest <ArrowRight size={15} aria-hidden="true" /></button> : <span className="text-[#526458]">Growing</span>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
    </section>
    {selected && user?.userId && <RecordHarvestModal batch={{
      batchId: selected.batchId,
      batchCode: selected.batchCode,
      crop: selected.cropName,
      variety: selected.variety,
      grade: selected.grade,
      fieldName: selected.fieldName,
      plantingDate: selected.plantingDate,
      listingCode: selected.listingCode ?? undefined,
    }} userId={user.userId} onClose={() => setSelected(null)} onSuccess={message => {
      setSelected(null);
      setNotice(message);
      setReload(value => value + 1);
    }} />}
  </section>;
}
