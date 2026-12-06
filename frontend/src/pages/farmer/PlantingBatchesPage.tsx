import { useEffect, useState } from 'react';
import { ArrowRight, Download, Info, Plus, Sprout } from 'lucide-react';
import { isAxiosError } from 'axios';
import { Link } from 'react-router-dom';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import { listPlantings } from '../../api/plantingBatchApi';
import type { PlantingBatch, PlantingCounts, PlantingStatusFilter } from '../../api/plantingBatchApi';
import { RecordHarvestModal } from '../../components/farmer/RecordHarvestModal';
import { unitName } from '../../utils/units';
import { Badge } from './farmerUi';

const displayDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
const dayCount = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
const emptyCounts: PlantingCounts = { active: 0, readyToHarvest: 0, harvested: 0, all: 0 };

const tabs: { key: PlantingStatusFilter; label: string; count: (counts: PlantingCounts) => number; empty: string }[] = [
  { key: 'Active', label: 'Active', count: counts => counts.active, empty: 'There are no active batches.' },
  { key: 'ReadyToHarvest', label: 'Ready to harvest', count: counts => counts.readyToHarvest, empty: 'No batches are ready to harvest yet.' },
  { key: 'Harvested', label: 'Harvested', count: counts => counts.harvested, empty: 'No batches have been harvested yet.' },
  { key: 'All', label: 'All', count: counts => counts.all, empty: 'No planting batches yet.' },
];

type RowStatus = 'Ready' | 'Growing' | 'Harvested' | 'Failed';
const statusOf = (batch: PlantingBatch): RowStatus =>
  batch.status === 'Active' ? (batch.daysRemaining <= 0 ? 'Ready' : 'Growing') : batch.status;
const statusTone: Record<RowStatus, string> = { Ready: 'green', Growing: 'blue', Harvested: 'amber', Failed: 'red' };

const cropTones = ['red', 'green', 'amber', 'blue'];
const cropTone = (name: string) => cropTones[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % cropTones.length];

export function PlantingBatchesPage() {
  const [batches, setBatches] = useState<PlantingBatch[]>([]);
  const [counts, setCounts] = useState<PlantingCounts>(emptyCounts);
  const [selected, setSelected] = useState<PlantingBatch | null>(null);
  const [filter, setFilter] = useState<PlantingStatusFilter>('Active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listPlantings(filter, undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setBatches(result.items);
      setCounts(result.counts);
      setError('');
      setLoading(false);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setError(isAxiosError<{ message?: string }>(failure) ? failure.response?.data?.message ?? 'Unable to load planting batches.' : 'Unable to load planting batches.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [filter, reload]);

  const activeTab = tabs.find(tab => tab.key === filter) ?? tabs[0];
  const harvestHeader = filter === 'Harvested' ? 'Harvested' : filter === 'All' ? 'Harvest' : 'Expected harvest';
  const headers = ['Batch', 'Field', 'Planted', 'Seed used', harvestHeader, 'Reserved', 'Status', 'Action'];

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      await downloadExport('plantings');
    } catch (failure) {
      setError(await exportErrorMessage(failure));
    } finally {
      setExporting(false);
    }
  };

  return <section className="space-y-6" aria-labelledby="planting-batches-title">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#e4f0e7] text-[#174b31]" aria-hidden="true"><Sprout size={24} /></span>
        <div>
          <h1 id="planting-batches-title" className="text-3xl font-bold tracking-tight text-[#163a28]">Planting batches</h1>
          <p className="mt-1 text-sm text-[#526458]">Every planting, from seed to harvest. Each batch creates an upcoming listing buyers can reserve.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
      <button type="button" disabled={exporting} onClick={exportCsv} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#e2e8f0] bg-white px-4 py-2.5 text-sm font-semibold text-[#163a28] hover:bg-[#f5f8f5] disabled:opacity-60"><Download size={17} aria-hidden="true" />{exporting ? 'Exporting…' : 'Export CSV'}</button>
      <Link to="/farmer/planting-batches/new" className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#1b5e3a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174b31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b5e3a]"><Plus size={17} aria-hidden="true" />Record planting</Link>
      </div>
    </header>
    {notice && <p role="status" className="rounded-[10px] border border-[#b8d5c2] bg-[#eaf4ed] px-3 py-2 text-sm text-[#174b31]">{notice}</p>}
    {error && <div role="alert" className="rounded-xl border border-[#e4b7b2] bg-[#fbeeed] p-4 text-sm text-[#8b2822]">{error}<button type="button" className="ml-3 font-semibold underline" onClick={() => setReload(value => value + 1)}>Retry</button></div>}

    <nav aria-label="Planting batch filters" className="flex flex-wrap gap-2">
      {tabs.map(tab => {
        const active = filter === tab.key;
        return <button key={tab.key} type="button" aria-pressed={active} onClick={() => setFilter(tab.key)} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${active ? 'border-[#1b5e3a] bg-[#1b5e3a] text-white' : 'border-[#e2e8f0] bg-white text-[#163a28] hover:border-[#1b5e3a]'}`}>
          {tab.label}<span className={`text-xs font-medium ${active ? 'text-[#cfe6d7]' : 'text-[#7a8a80]'}`}>{tab.count(counts)}</span>
        </button>;
      })}
    </nav>

    <section className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-sm sm:p-6" aria-label={`${activeTab.label} planting batches`}>
      {loading ? <p role="status" className="px-5 py-10 text-center text-sm text-[#526458]">Loading planting batches…</p> : batches.length === 0 ?
        <div className="px-5 py-10 text-center"><p className="text-sm text-[#526458]">{activeTab.empty}</p>{counts.all === 0 && <Link to="/farmer/planting-batches/new" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#174b31] hover:underline">Record your first planting <ArrowRight size={15} /></Link>}</div> :
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="text-[11px] font-semibold uppercase tracking-wide text-[#526458]"><tr className="bg-[#f5f8f5]">
              {headers.map((label, index) => <th key={label} scope="col" className={`px-4 py-3 ${index === 0 ? 'rounded-l-lg' : ''} ${index === headers.length - 1 ? 'rounded-r-lg' : ''}`}>{label}</th>)}
            </tr></thead>
            <tbody>{batches.map(batch => <BatchRow key={batch.batchId} batch={batch} onHarvest={() => setSelected(batch)} />)}</tbody>
          </table>
        </div>}
    </section>

    <aside className="flex gap-3 rounded-xl border border-[#c6d5e8] bg-[#eef4fb] p-4 text-[#284b73]">
      <Info size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="text-sm font-semibold text-[#163a28]">Harvested batches move to the Harvested tab</p>
        <p className="mt-0.5 text-xs text-[#526458]">Their yield, reservations and sales stay on record. Seed used by a batch can't be deleted from Seed stock.</p>
      </div>
    </aside>

    {selected && <RecordHarvestModal batch={{
      batchId: selected.batchId,
      batchCode: selected.batchCode,
      crop: selected.cropName,
      variety: selected.variety,
      grade: selected.grade,
      fieldName: selected.fieldName,
      plantingDate: selected.plantingDate,
      listingCode: selected.listingCode ?? undefined,
      unit: selected.listingUnit,
    }} onClose={() => setSelected(null)} onSuccess={message => {
      setSelected(null);
      setNotice(message);
      setReload(value => value + 1);
    }} />}
  </section>;
}

function BatchRow({ batch, onHarvest }: { batch: PlantingBatch; onHarvest: () => void }) {
  const status = statusOf(batch);
  const harvested = batch.status === 'Harvested';
  const unit = batch.listingUnit;

  let harvestDate = displayDate(batch.predictedHarvestDate);
  let harvestNote = '';
  if (harvested && batch.harvestDate) {
    harvestDate = displayDate(batch.harvestDate);
    harvestNote = batch.actualYield !== null ? `yield ${formatNumber(batch.actualYield)} ${unitName(batch.yieldUnit ?? unit, batch.actualYield)}` : '';
  } else if (status === 'Ready') {
    harvestNote = `${dayCount(batch.plantingDate, batch.predictedHarvestDate)} days`;
  } else if (status === 'Growing') {
    harvestNote = `in ${batch.daysRemaining} ${batch.daysRemaining === 1 ? 'day' : 'days'}`;
  }

  return <tr className="border-b border-[#e2e8f0] align-middle last:border-b-0">
    <td className="px-4 py-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`aw-${cropTone(batch.cropName)} grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold`}>{batch.cropName.charAt(0).toUpperCase()}</span>
        <div>
          <strong className="block text-[#163a28]">{batch.batchCode} · {batch.cropName} {batch.variety}</strong>
          {batch.listingCode && <span className="text-xs text-[#526458]">Listing {batch.listingCode}</span>}
        </div>
      </div>
    </td>
    <td className="px-4 py-4">{batch.fieldName || '—'}</td>
    <td className="whitespace-nowrap px-4 py-4">{displayDate(batch.plantingDate)}</td>
    <td className="whitespace-nowrap px-4 py-4 tabular-nums">{formatNumber(batch.quantityPlanted)} {batch.seedUnit}</td>
    <td className="whitespace-nowrap px-4 py-4"><strong className="block text-[#163a28]">{harvestDate}</strong>{harvestNote && <span className="text-xs text-[#526458]">{harvestNote}</span>}</td>
    <td className="whitespace-nowrap px-4 py-4 tabular-nums">
      <strong className="block text-[#163a28]">{formatNumber(batch.reservedQty)} {unitName(unit, batch.reservedQty)}</strong>
      {batch.estimatedQty !== null && batch.estimatedQty > 0 && <span className="text-xs text-[#526458]">of ≈ {formatNumber(batch.estimatedQty)}</span>}
    </td>
    <td className="px-4 py-4"><Badge tone={statusTone[status]}>{status}</Badge></td>
    <td className="whitespace-nowrap px-4 py-4">
      {status === 'Ready' && <button type="button" onClick={onHarvest} className="inline-flex items-center gap-1 font-semibold text-[#174b31] hover:underline">Record harvest <ArrowRight size={15} aria-hidden="true" /></button>}
      {status === 'Growing' && <button type="button" onClick={onHarvest} className="text-sm font-medium text-[#526458] hover:text-[#174b31] hover:underline">Record harvest</button>}
      {(harvested || status === 'Failed') && <span className="text-[#526458]">{batch.listingStatus ? `Listing ${batch.listingStatus}` : '—'}</span>}
    </td>
  </tr>;
}
