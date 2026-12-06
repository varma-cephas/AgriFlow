import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle, Download, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { isAxiosError } from 'axios';
import { createSeedStock, deleteSeedStock, listCropOptions, listSeedStock, updateSeedStock } from '../../api/seedStockApi';
import type { CropOption, SeedStockItem, SeedStockPayload } from '../../api/seedStockApi';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import { useAuth } from '../../context/AuthContext';
import { Modal } from './farmerUi';

const inputClass = 'w-full rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2.5 text-sm text-[#1b2b22] focus:border-[#1b5e3a] focus:outline-none focus:ring-1 focus:ring-[#1b5e3a]';
const numberFormat = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 });
const dateFormat = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const apiMessage = (error: unknown, fallback: string) => isAxiosError<{ message?: string }>(error) && error.response?.data?.message ? error.response.data.message : fallback;

export function SeedStockPage() {
  const { user } = useAuth();
  const userId = user?.userId;
  const [items, setItems] = useState<SeedStockItem[]>([]);
  const [crops, setCrops] = useState<CropOption[]>([]);
  const [search, setSearch] = useState('');
  const [showLowStock, setShowLowStock] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<SeedStockItem | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<SeedStockItem | null>(null);
  const [blockedDelete, setBlockedDelete] = useState<{ item: SeedStockItem; message: string } | null>(null);

  const load = useCallback((signal: AbortSignal) => {
    if (!userId) return Promise.reject(new Error('Your account could not be identified. Please sign in again.'));
    return Promise.all([listSeedStock(signal), listCropOptions(signal)]);
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    load(controller.signal).then(([stock, cropOptions]) => {
      if (controller.signal.aborted) return;
      setItems(stock);
      setCrops(cropOptions);
      setError('');
      setLoading(false);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setError(apiMessage(failure, 'Unable to load seed stock. Please try again.'));
      setLoading(false);
    });
    return () => controller.abort();
  }, [load]);

  const lowStock = items.filter(item => item.quantity <= 10);
  const totalQuantity = Array.from(items.reduce((totals, item) => totals.set(item.unit, (totals.get(item.unit) ?? 0) + item.quantity), new Map<string, number>()),
    ([unit, quantity]) => `${numberFormat.format(quantity)} ${unit}`).join(' · ') || '0';
  const visibleItems = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return items.filter(item => !term || [item.cropName, item.variety, item.supplier ?? '', item.unit].some(value => value.toLocaleLowerCase().includes(term)));
  }, [items, search]);

  async function save(payload: SeedStockPayload, id?: number) {
    if (!userId) throw new Error('Your account could not be identified. Please sign in again.');
    try {
      const saved = id ? await updateSeedStock(id, payload) : await createSeedStock(payload);
      setItems(previous => id ? previous.map(item => item.id === id ? saved : item) : [...previous, saved]);
      setEditing(undefined);
      setNotice(id ? 'Seed stock updated.' : 'Seed stock added.');
      setError('');
    } catch (failure) {
      throw new Error(apiMessage(failure, 'Unable to save seed stock.'));
    }
  }

  async function confirmDelete() {
    if (!deleting || !userId) return;
    const item = deleting;
    try {
      await deleteSeedStock(item.id);
      setItems(previous => previous.filter(stock => stock.id !== item.id));
      setDeleting(null);
      setNotice(`Seed stock deleted: ${item.cropName} · ${item.variety}.`);
      setError('');
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 409) {
        setBlockedDelete({ item, message: apiMessage(failure, 'This seed stock is referenced by one or more planting batches and cannot be deleted.') });
        setDeleting(null);
        return;
      }
      setError(apiMessage(failure, 'Unable to delete seed stock.'));
    }
  }

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      await downloadExport('seed-stock');
    } catch (failure) {
      setError(await exportErrorMessage(failure));
    } finally {
      setExporting(false);
    }
  };

  return <section className="space-y-5" aria-labelledby="seed-stock-title">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#52715e]">Farm inputs</p>
        <h1 id="seed-stock-title" className="mt-1 text-3xl font-bold tracking-tight text-[#163a28]">Seed stock</h1>
        <p className="mt-1 text-sm text-[#526458]">Manage the seeds available for your growing batches.</p>
      </div>
      <div className="flex flex-wrap gap-2">
      <button type="button" disabled={exporting || items.length === 0} onClick={exportCsv} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#e2e8f0] bg-white px-4 py-2.5 text-sm font-semibold text-[#163a28] hover:bg-[#f5f8f5] disabled:opacity-60">
        <Download size={17} aria-hidden="true" /> {exporting ? 'Exporting…' : 'Export CSV'}
      </button>
      <button type="button" onClick={() => setEditing(null)} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#1b5e3a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174b31] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b5e3a]">
        <Plus size={17} aria-hidden="true" /> Add seed stock
      </button>
      </div>
    </header>

    <div className="grid gap-3 sm:grid-cols-3" aria-label="Seed stock summary">
      <Summary label="Varieties" value={items.length} icon={<Package size={18} />} />
      <Summary label="Total stock quantity" value={totalQuantity} icon={<span className="text-xs font-bold">Σ</span>} />
      <Summary label="Low-stock items" value={lowStock.length} icon={<AlertTriangle size={18} />} alert={lowStock.length > 0} />
    </div>

    {lowStock.length > 0 && showLowStock && <aside className="flex items-start gap-3 rounded-xl border border-[#e4c47f] bg-[#fef6e7] px-4 py-3 text-[#624a14]" aria-live="polite">
      <AlertTriangle size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1"><p className="font-semibold">Low seed stock · {lowStock.length} {lowStock.length === 1 ? 'item' : 'items'} at or below 10 units</p>
        <p className="mt-0.5 text-sm">{lowStock.slice(0, 3).map(item => `${item.cropName} · ${item.variety} (${numberFormat.format(item.quantity)} ${item.unit})`).join(' · ')}</p>
      </div>
      <button type="button" aria-label="Dismiss low-stock alert" onClick={() => setShowLowStock(false)} className="rounded-md px-2 py-1 text-sm font-semibold hover:bg-[#f4e8cc]">Dismiss</button>
    </aside>}

    {notice && <p role="status" className="rounded-[10px] border border-[#b8d5c2] bg-[#eaf4ed] px-3 py-2 text-sm font-medium text-[#174b31]">{notice}</p>}
    {error && <p role="alert" className="rounded-[10px] border border-[#e4b7b2] bg-[#fbeeed] px-3 py-2 text-sm text-[#8b2822]">{error}</p>}

    <section className="overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-sm" aria-label="Seed stock inventory">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] p-4 sm:p-5">
        <h2 className="text-base font-semibold text-[#163a28]">Inventory</h2>
        <label htmlFor="seed-stock-search" className="flex min-w-[min(100%,18rem)] items-center gap-2 rounded-[10px] border border-[#e2e8f0] px-3 py-2 text-sm text-[#526458] focus-within:ring-2 focus-within:ring-[#1b5e3a]">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search seed stock</span>
          <input id="seed-stock-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search crop, variety or supplier" className="min-w-0 flex-1 outline-none" />
        </label>
      </div>
      {loading ? <p role="status" className="px-5 py-10 text-center text-sm text-[#526458]">Loading seed stock…</p> : visibleItems.length === 0 ?
        <p className="px-5 py-10 text-center text-sm text-[#526458]">{items.length ? 'No seed stock matches your search.' : 'No seed stock recorded yet. Add your first stock item to start a planting batch.'}</p> :
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-[#f5f8f5] text-[11px] font-semibold uppercase tracking-wide text-[#526458]"><tr>
              {['Crop & variety', 'Quantity', 'Unit', 'Supplier / source', 'Last updated', 'Status', 'Actions'].map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
            </tr></thead>
            <tbody>{visibleItems.map(item => <tr key={item.id} className="border-t border-[#e2e8f0] align-middle">
              <td className="px-4 py-4"><strong className="block text-[#163a28]">{item.cropName}</strong><span className="text-xs text-[#526458]">{item.variety}</span></td>
              <td className="px-4 py-4 font-semibold tabular-nums">{numberFormat.format(item.quantity)}</td>
              <td className="px-4 py-4">{item.unit}</td>
              <td className="px-4 py-4">{item.supplier || '—'}</td>
              <td className="px-4 py-4">{dateFormat(item.lastUpdated)}</td>
              <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${item.quantity <= 10 ? 'bg-[#f8e9c9] text-[#654800]' : 'bg-[#e4f0e7] text-[#174b31]'}`}>{item.quantity <= 10 ? 'Low stock' : 'In stock'}</span></td>
              <td className="px-4 py-4"><div className="flex items-center gap-2">
                <button type="button" aria-label={`Edit ${item.cropName} · ${item.variety}`} onClick={() => setEditing(item)} className="inline-flex items-center gap-1 rounded-md border border-[#e2e8f0] px-2.5 py-1.5 text-xs font-semibold text-[#174b31] hover:bg-[#f5f8f5]"><Pencil size={14} aria-hidden="true" /> Edit</button>
                <button type="button" aria-label={`Delete ${item.cropName} · ${item.variety}`} onClick={() => setDeleting(item)} className="inline-flex items-center gap-1 rounded-md border border-[#e2e8f0] px-2.5 py-1.5 text-xs font-semibold text-[#8b2822] hover:bg-[#fbeeed]"><Trash2 size={14} aria-hidden="true" /> Delete</button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>

    {editing !== undefined && <SeedStockForm item={editing} crops={crops} onClose={() => setEditing(undefined)} onSave={save} />}
    {deleting && <Modal title={`Delete ${deleting.cropName} · ${deleting.variety}?`} subtitle="This permanently removes the seed stock record." icon={<Trash2 size={20} />} tone="red" onClose={() => setDeleting(null)}>
      <p className="text-sm text-[#526458]">{deleting.batchesCount > 0 ? `This item is referenced by ${deleting.batchesCount} planting ${deleting.batchesCount === 1 ? 'batch' : 'batches'}. If so, the server will prevent deletion.` : 'You can’t undo this action.'}</p>
      <footer><button type="button" className="aw-button" onClick={() => setDeleting(null)}>Cancel</button><button type="button" className="aw-button border-[#8b2822] bg-[#8b2822] text-white hover:bg-[#75201b]" onClick={confirmDelete}>Delete seed stock</button></footer>
    </Modal>}
    {blockedDelete && <Modal title={`Cannot delete ${blockedDelete.item.cropName} · ${blockedDelete.item.variety}`} subtitle="This seed stock is in use." icon={<AlertTriangle size={20} />} tone="amber" onClose={() => setBlockedDelete(null)}>
      <p className="rounded-lg border border-[#e4c47f] bg-[#fef6e7] p-3 text-sm text-[#624a14]">{blockedDelete.message} Existing planting batches depend on this seed stock, so it must remain in your records.</p>
      <footer><button type="button" className="aw-button aw-primary" onClick={() => setBlockedDelete(null)}>Understood</button></footer>
    </Modal>}
  </section>;
}

function Summary({ label, value, icon, alert = false }: { label: string; value: string | number; icon: ReactNode; alert?: boolean }) {
  return <article className="flex items-center gap-3 rounded-xl border border-[#e2e8f0] bg-white p-4 shadow-sm">
    <span className={`grid size-10 place-items-center rounded-[10px] ${alert ? 'bg-[#f8e9c9] text-[#654800]' : 'bg-[#e4f0e7] text-[#174b31]'}`} aria-hidden="true">{icon}</span>
    <div><p className="text-xs font-medium text-[#526458]">{label}</p><p className="text-xl font-bold tabular-nums text-[#163a28]">{value}</p></div>
  </article>;
}

function SeedStockForm({ item, crops, onClose, onSave }: {
  item: SeedStockItem | null; crops: CropOption[]; onClose: () => void; onSave: (payload: SeedStockPayload, id?: number) => Promise<void>;
}) {
  const [cropId, setCropId] = useState(String(item?.cropId ?? crops[0]?.id ?? ''));
  const [variety, setVariety] = useState(item?.variety ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? ''));
  const [unit, setUnit] = useState(item?.unit ?? 'kg');
  const [supplier, setSupplier] = useState(item?.supplier ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const amount = Number(quantity);
    if (!cropId || !variety.trim() || !Number.isFinite(amount) || amount < 0) {
      setError('Choose a crop, enter a variety, and provide a non-negative quantity.');
      return;
    }
    setSaving(true);
    try {
      await onSave({ cropId: Number(cropId), variety: variety.trim(), quantity: amount, unit: unit.trim(), supplier: supplier.trim() || null }, item?.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save seed stock.');
      setSaving(false);
    }
  }

  return <Modal title={item ? `Edit ${item.cropName} · ${item.variety}` : 'Add seed stock'} subtitle="Keep the varieties and quantities available for planting up to date." icon={<Package size={20} />} onClose={() => { if (!saving) onClose(); }}>
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <label htmlFor="seed-crop" className="grid gap-1.5">Crop<span className="aw-required">*</span>
          <select id="seed-crop" value={cropId} onChange={event => setCropId(event.target.value)} required aria-required="true" aria-invalid={!cropId} aria-describedby="seed-crop-help" className={inputClass}>
            <option value="">Select a crop</option>{crops.map(crop => <option key={crop.id} value={crop.id}>{crop.name}</option>)}
          </select><span id="seed-crop-help" className="text-xs font-normal text-[#526458]">Choose a crop registered in AgriFlow.</span>
        </label>
        <label htmlFor="seed-variety" className="grid gap-1.5">Variety<span className="aw-required">*</span>
          <input id="seed-variety" value={variety} onChange={event => setVariety(event.target.value)} required maxLength={80} aria-required="true" aria-invalid={!variety.trim()} aria-describedby="seed-variety-help" className={inputClass} />
          <span id="seed-variety-help" className="text-xs font-normal text-[#526458]">Maximum 80 characters.</span>
        </label>
        <label htmlFor="seed-quantity" className="grid gap-1.5">Quantity<span className="aw-required">*</span>
          <input id="seed-quantity" type="number" min="0" max="100000000" step="0.01" value={quantity} onChange={event => setQuantity(event.target.value)} required aria-required="true" aria-invalid={quantity !== '' && (!Number.isFinite(Number(quantity)) || Number(quantity) < 0)} aria-describedby="seed-quantity-help" className={inputClass} />
          <span id="seed-quantity-help" className="text-xs font-normal text-[#526458]">Enter 0 or more.</span>
        </label>
        <label htmlFor="seed-unit" className="grid gap-1.5">Unit<span className="aw-required">*</span>
          <select id="seed-unit" value={unit} onChange={event => setUnit(event.target.value)} required aria-required="true" aria-describedby="seed-unit-help" className={inputClass}>
            {[...new Set(['kg', 'g', 'packets', 'tubers', unit])].map(option => <option key={option} value={option}>{option}</option>)}
          </select><span id="seed-unit-help" className="text-xs font-normal text-[#526458]">Unit used to measure the seed quantity.</span>
        </label>
        <label htmlFor="seed-supplier" className="grid gap-1.5 sm:col-span-2">Supplier / source
          <input id="seed-supplier" value={supplier} onChange={event => setSupplier(event.target.value)} maxLength={120} aria-describedby="seed-supplier-help" className={inputClass} />
          <span id="seed-supplier-help" className="text-xs font-normal text-[#526458]">Optional, maximum 120 characters.</span>
        </label>
      </fieldset>
      {crops.length === 0 && <p role="alert" className="mt-3 text-sm text-[#8b2822]">No crop options are available for this account. Contact support before adding seed stock.</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-[#fbeeed] px-3 py-2 text-sm text-[#8b2822]">{error}</p>}
      <footer><button type="button" className="aw-button" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="aw-button aw-primary" disabled={saving || crops.length === 0}>{saving ? 'Saving…' : item ? 'Save changes' : 'Add seed stock'}</button></footer>
    </form>
  </Modal>;
}
