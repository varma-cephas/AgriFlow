import React, { useEffect, useMemo, useState } from 'react';
import { Lock, UserPen, X } from 'lucide-react';
import { adminUsersApi } from '../../api/adminUsersApi';
import { RWANDA_DISTRICTS } from '../../data/rwandaDistricts';
import { BUSINESS_TYPES, RWANDA_CITIES, RWANDA_LOCATIONS } from '../../data/rwandaLocations';
import type {
  AdminUserDetail,
  AdminUserItem,
  BusinessDetails,
  FarmDetails,
  UserAccountActionResponse,
} from '../../types/admin';

// Edit a user's details. Email, National ID and land UPI are shown but can't be changed.

interface EditUserModalProps {
  user: AdminUserItem;
  onSaved: (result: UserAccountActionResponse) => void;
  onClose: () => void;
}

type FarmForm = Omit<FarmDetails, 'nationalIdMasked' | 'landUpi' | 'farmSizeHa'> & { farmSizeHa: string };

const inputClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]';
const readOnlyClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-[#F5F8F5] px-3.5 py-2.5 text-sm text-[#637169] flex items-center gap-2';
const labelClass = 'block text-sm font-semibold text-[#1B2B22] mb-1.5';
const sectionClass = 'mt-6 mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#1E6B45]';

// Keeps a saved value selectable even if it is not in the list
function withCurrent(options: string[], current: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

const Field: React.FC<{ id: string; label: string; required?: boolean; children: React.ReactNode; wide?: boolean }> = ({
  id,
  label,
  required,
  children,
  wide,
}) => (
  <div className={wide ? 'sm:col-span-2' : undefined}>
    <label htmlFor={id} className={labelClass}>
      {label} {required && <span className="text-[#B3392F]">*</span>}
    </label>
    {children}
  </div>
);

const ReadOnly: React.FC<{ label: string; value: string | null }> = ({ label, value }) => (
  <div>
    <span className={labelClass}>{label}</span>
    <div className={readOnlyClass} title="Can't be changed">
      <Lock className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{value || '—'}</span>
    </div>
  </div>
);

const Select: React.FC<{
  id: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}> = ({ id, value, options, onChange }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} cursor-pointer`}>
    {options.map((o) => (
      <option key={o} value={o}>
        {o}
      </option>
    ))}
  </select>
);

export const EditUserModal: React.FC<EditUserModalProps> = ({ user, onSaved, onClose }) => {
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [farm, setFarm] = useState<FarmForm | null>(null);
  const [business, setBusiness] = useState<BusinessDetails | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminUsersApi
      .getUser(user.id)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        setFullName(d.fullName);
        setPhone(d.phone ?? '');
        setDistrict(d.district ?? '');
        if (d.farm) {
          setFarm({
            farmName: d.farm.farmName,
            province: d.farm.province,
            district: d.farm.district,
            sector: d.farm.sector,
            cell: d.farm.cell,
            village: d.farm.village,
            mainCrops: d.farm.mainCrops,
            farmSizeHa: d.farm.farmSizeHa?.toString() ?? '',
            cooperativeName: d.farm.cooperativeName,
            cooperativeMemberNo: d.farm.cooperativeMemberNo,
          });
        }
        if (d.business) setBusiness(d.business);
      })
      .catch((err: any) => {
        if (active) setLoadError(err.response?.data?.message || 'Unable to load this user. Please try again.');
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  const setFarmField = <K extends keyof FarmForm>(key: K, value: FarmForm[K]) =>
    setFarm((f) => (f ? { ...f, [key]: value } : f));
  const setBusinessField = <K extends keyof BusinessDetails>(key: K, value: BusinessDetails[K]) =>
    setBusiness((b) => (b ? { ...b, [key]: value } : b));

  // Farm location: changing a level picks the first option of each level below it
  const provinces = useMemo(() => withCurrent(Object.keys(RWANDA_LOCATIONS), farm?.province ?? ''), [farm?.province]);
  const districts = useMemo(
    () => (farm ? withCurrent(Object.keys(RWANDA_LOCATIONS[farm.province] ?? {}), farm.district) : []),
    [farm]
  );
  const sectors = useMemo(
    () => (farm ? withCurrent(Object.keys(RWANDA_LOCATIONS[farm.province]?.[farm.district] ?? {}), farm.sector) : []),
    [farm]
  );
  const cells = useMemo(
    () => (farm ? withCurrent(RWANDA_LOCATIONS[farm.province]?.[farm.district]?.[farm.sector] ?? [], farm.cell) : []),
    [farm]
  );

  const changeProvince = (province: string) =>
    setFarm((f) => {
      if (!f) return f;
      const d = Object.keys(RWANDA_LOCATIONS[province] ?? {})[0] ?? '';
      const s = Object.keys(RWANDA_LOCATIONS[province]?.[d] ?? {})[0] ?? '';
      return { ...f, province, district: d, sector: s, cell: RWANDA_LOCATIONS[province]?.[d]?.[s]?.[0] ?? '' };
    });
  const changeFarmDistrict = (d: string) =>
    setFarm((f) => {
      if (!f) return f;
      const s = Object.keys(RWANDA_LOCATIONS[f.province]?.[d] ?? {})[0] ?? '';
      return { ...f, district: d, sector: s, cell: RWANDA_LOCATIONS[f.province]?.[d]?.[s]?.[0] ?? '' };
    });
  const changeSector = (s: string) =>
    setFarm((f) => (f ? { ...f, sector: s, cell: RWANDA_LOCATIONS[f.province]?.[f.district]?.[s]?.[0] ?? '' } : f));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (!fullName.trim()) return setError('Full name is required.');
    if (detail.role === 'Agent' && !district) return setError('Choose the district this agent works in.');

    let farmSize: number | null = null;
    if (farm) {
      if (!farm.farmName.trim() || !farm.village.trim() || !farm.mainCrops.trim())
        return setError('Farm name, village and main crops are required.');
      farmSize = farm.farmSizeHa.trim() ? Number(farm.farmSizeHa) : null;
      if (farmSize !== null && (!Number.isFinite(farmSize) || farmSize <= 0))
        return setError('Farm size must be a positive number.');
    }
    if (business && (!business.name.trim() || !business.rdbCompanyCode.trim() || !business.address.trim()))
      return setError('Business name, RDB code and address are required.');

    setSubmitting(true);
    setError(null);
    try {
      const result = await adminUsersApi.updateUser(detail.id, {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        district: detail.role === 'Agent' ? district : null,
        farm: farm ? { ...farm, farmSizeHa: farmSize } : null,
        business,
      });
      onSaved(result);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to save the changes. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-user-title"
        className="relative w-full max-w-[680px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <UserPen className="w-5 h-5" />
          </div>
          <div>
            <h3 id="edit-user-title" className="text-xl font-bold text-[#1B2B22]">
              Edit {user.fullName}
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {user.role}. Email, National ID and land UPI can't be changed. Every change is recorded in the audit
              log.
            </p>
          </div>
        </div>

        {loadError && <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{loadError}</div>}
        {!detail && !loadError && <p className="mt-6 text-sm text-[#637169]">Loading…</p>}

        {detail && (
          <form onSubmit={handleSubmit} noValidate>
            <p className={sectionClass}>Account</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="eu-name" label="Full name" required wide>
                <input id="eu-name" value={fullName} maxLength={150} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
              </Field>
              <ReadOnly label="Email" value={detail.email} />
              <Field id="eu-phone" label="Phone">
                <input id="eu-phone" type="tel" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
              </Field>
              {detail.role === 'Agent' && (
                <Field id="eu-district" label="District" required wide>
                  <Select id="eu-district" value={district} options={withCurrent(RWANDA_DISTRICTS, district)} onChange={setDistrict} />
                </Field>
              )}
            </div>

            {farm && detail.farm && (
              <>
                <p className={sectionClass}>Farm</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field id="eu-farm-name" label="Farm name" required wide>
                    <input id="eu-farm-name" value={farm.farmName} maxLength={150} onChange={(e) => setFarmField('farmName', e.target.value)} className={inputClass} />
                  </Field>
                  <ReadOnly label="National ID" value={detail.farm.nationalIdMasked} />
                  <ReadOnly label="Land UPI" value={detail.farm.landUpi} />
                  <Field id="eu-province" label="Province" required>
                    <Select id="eu-province" value={farm.province} options={provinces} onChange={changeProvince} />
                  </Field>
                  <Field id="eu-farm-district" label="District" required>
                    <Select id="eu-farm-district" value={farm.district} options={districts} onChange={changeFarmDistrict} />
                  </Field>
                  <Field id="eu-sector" label="Sector" required>
                    <Select id="eu-sector" value={farm.sector} options={sectors} onChange={changeSector} />
                  </Field>
                  <Field id="eu-cell" label="Cell" required>
                    <Select id="eu-cell" value={farm.cell} options={cells} onChange={(v) => setFarmField('cell', v)} />
                  </Field>
                  <Field id="eu-village" label="Village" required>
                    <input id="eu-village" value={farm.village} maxLength={60} onChange={(e) => setFarmField('village', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-size" label="Farm size (ha)">
                    <input id="eu-size" inputMode="decimal" value={farm.farmSizeHa} onChange={(e) => setFarmField('farmSizeHa', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-crops" label="Main crops" required wide>
                    <input id="eu-crops" value={farm.mainCrops} maxLength={200} onChange={(e) => setFarmField('mainCrops', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-coop" label="Cooperative">
                    <input id="eu-coop" value={farm.cooperativeName ?? ''} maxLength={150} onChange={(e) => setFarmField('cooperativeName', e.target.value || null)} className={inputClass} />
                  </Field>
                  <Field id="eu-coop-no" label="Cooperative member no.">
                    <input id="eu-coop-no" value={farm.cooperativeMemberNo ?? ''} maxLength={50} onChange={(e) => setFarmField('cooperativeMemberNo', e.target.value || null)} className={inputClass} />
                  </Field>
                </div>
              </>
            )}

            {business && (
              <>
                <p className={sectionClass}>Business</p>
                <p className="-mt-1 mb-3 text-xs text-[#637169]">Shared by every buyer account of this business.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field id="eu-business-name" label="Business name" required wide>
                    <input id="eu-business-name" value={business.name} maxLength={150} onChange={(e) => setBusinessField('name', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-type" label="Business type" required>
                    <Select id="eu-type" value={business.businessType} options={withCurrent(BUSINESS_TYPES, business.businessType)} onChange={(v) => setBusinessField('businessType', v)} />
                  </Field>
                  <Field id="eu-rdb" label="RDB company code" required>
                    <input id="eu-rdb" value={business.rdbCompanyCode} maxLength={20} onChange={(e) => setBusinessField('rdbCompanyCode', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-address" label="Address" required>
                    <input id="eu-address" value={business.address} maxLength={250} onChange={(e) => setBusinessField('address', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="eu-city" label="City" required>
                    <Select id="eu-city" value={business.city} options={withCurrent(RWANDA_CITIES, business.city)} onChange={(v) => setBusinessField('city', v)} />
                  </Field>
                  <Field id="eu-business-phone" label="Business phone">
                    <input id="eu-business-phone" type="tel" value={business.phone ?? ''} maxLength={20} onChange={(e) => setBusinessField('phone', e.target.value || null)} className={inputClass} />
                  </Field>
                </div>
              </>
            )}

            {error && <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="rounded-[10px] border border-[#DDE5DE] bg-white px-5 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-[10px] bg-[#1E6B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
