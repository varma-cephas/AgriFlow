import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Scale } from 'lucide-react';
import { Modal } from '../../pages/farmer/farmerUi';
import { disputeError, disputesApi } from '../../api/disputesApi';
import type { FarmerDisputableItem } from '../../types/dispute';
import { useT } from '../../i18n/LanguageContext';

// "Dispute the rejected quantity" – farmer (or agent) explains their side; an admin decides.

const MAX_STATEMENT = 1000;
const formatNumber = new Intl.NumberFormat('en-RW', { maximumFractionDigits: 2 }).format;
const plural = (unit: string, value: number) => (value === 1 || /s$|^(kg|t)$/i.test(unit) ? unit : unit + 's');
const quantity = (value: number | null, unit: string) =>
  value == null ? '—' : formatNumber(value) + ' ' + plural(unit, value);

const fieldClass =
  'w-full rounded-[10px] border border-[#dde5de] bg-white px-3 py-2.5 font-normal focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45] resize-none';

export function RaiseDisputeModal({ item, farmerId, onClose, onSaved }: {
  item: FarmerDisputableItem;
  farmerId?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useT();
  const [statement, setStatement] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const dispatched = item.qtyDispatched ?? (item.qtyAccepted ?? 0) + (item.qtyRejected ?? 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const text = statement.trim();
    if (!text) {
      setError(t('dispute.explain'));
      return;
    }
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      await disputesApi.raise(item.orderItemId, text, farmerId);
      onSaved();
    } catch (failure) {
      setError(disputeError(failure, t('dispute.sendFailed')));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t('dispute.title', { order: item.orderNumber })}
      subtitle={t('dispute.subtitle', { buyer: item.buyerBusiness, rejected: quantity(item.qtyRejected, item.unit), dispatched: quantity(dispatched, item.unit), crop: item.cropName })}
      icon={<Scale size={22} />}
      tone="amber"
      onClose={() => { if (!busy.current) onClose(); }}
    >
      <form onSubmit={submit}>
        <dl className="grid text-sm">
          {[
            [t('dispute.dispatched'), quantity(dispatched, item.unit)],
            [t('dispute.accepted'), quantity(item.qtyAccepted, item.unit)],
            [t('dispute.rejected'), quantity(item.qtyRejected, item.unit) + (item.rejectReason ? ' · ' + item.rejectReason : '')],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-[#dde5de] py-3">
              <dt className="text-[#637169]">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <fieldset disabled={saving} className="mt-4 grid gap-1.5">
          <label className="grid gap-1.5">
            <span>{t('dispute.yourSide')}<span className="aw-required">*</span></span>
            <textarea className={fieldClass} rows={3} required maxLength={MAX_STATEMENT} autoFocus
              placeholder={t('dispute.placeholder')}
              value={statement} onChange={event => setStatement(event.target.value)} />
          </label>
          <small className="text-right text-xs text-[#637169]">{statement.length}/{MAX_STATEMENT}</small>
        </fieldset>
        {error && <p className="mt-3 text-sm text-[#b3392f]" role="alert">{error}</p>}
        <footer>
          <button type="button" className="aw-button" disabled={saving} onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="aw-button aw-primary" disabled={saving}>
            {saving ? t('dispute.sending') : t('dispute.send')}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
