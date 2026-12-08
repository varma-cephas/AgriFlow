import React, { useMemo, useState } from 'react';
import { authApi } from '../api/authApi';
import { useT } from '../i18n/LanguageContext';
import { BUSINESS_TYPES, RWANDA_CITIES, RWANDA_LOCATIONS } from '../data/rwandaLocations';
import type { BusinessType, ResubmitVerificationResponse, UserProfileResponse } from '../types/auth';

// Rejected farmer or buyer: correct the details and send them back for review ("resubmit").
// Still waiting for review: fix a mistake in the details without starting over ("edit").

type FormMode = 'resubmit' | 'edit';

interface ResubmitVerificationFormProps {
  profile: UserProfileResponse;
  onResubmitted: (result: ResubmitVerificationResponse) => void;
  mode?: FormMode;
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700';
const labelClass = 'block text-xs font-medium text-slate-700 mb-1';

const Required = () => <span className="text-red-500">*</span>;

// Keeps a saved value selectable even if it is not in the location list
function withCurrent(options: string[], current: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

export const ResubmitVerificationForm: React.FC<ResubmitVerificationFormProps> = ({ profile, onResubmitted, mode = 'resubmit' }) =>
  profile.role === 'Buyer' && profile.buyerBusiness ? (
    <BusinessForm business={profile.buyerBusiness} onResubmitted={onResubmitted} mode={mode} />
  ) : profile.farmerProfile ? (
    <FarmForm farm={profile.farmerProfile} onResubmitted={onResubmitted} mode={mode} />
  ) : null;

// ---------------- Farmer ----------------

const FarmForm: React.FC<{
  farm: NonNullable<UserProfileResponse['farmerProfile']>;
  onResubmitted: (result: ResubmitVerificationResponse) => void;
  mode: FormMode;
}> = ({ farm, onResubmitted, mode }) => {
  const { t } = useT();
  const [farmName, setFarmName] = useState(farm.farmName);
  const [nationalId, setNationalId] = useState('');
  const [landUpi, setLandUpi] = useState(farm.landUpi);
  const [province, setProvince] = useState(farm.province);
  const [district, setDistrict] = useState(farm.district);
  const [sector, setSector] = useState(farm.sector);
  const [cell, setCell] = useState(farm.cell);
  const [village, setVillage] = useState(farm.village);
  const [mainCrops, setMainCrops] = useState(farm.mainCrops);
  const [farmSizeHa, setFarmSizeHa] = useState(farm.farmSizeHa?.toString() ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const provinces = useMemo(() => withCurrent(Object.keys(RWANDA_LOCATIONS), province), [province]);
  const districts = useMemo(
    () => withCurrent(Object.keys(RWANDA_LOCATIONS[province] ?? {}), district),
    [province, district]
  );
  const sectors = useMemo(
    () => withCurrent(Object.keys(RWANDA_LOCATIONS[province]?.[district] ?? {}), sector),
    [province, district, sector]
  );
  const cells = useMemo(
    () => withCurrent(RWANDA_LOCATIONS[province]?.[district]?.[sector] ?? [], cell),
    [province, district, sector, cell]
  );

  // Changing a level picks the first option of each level below it
  const changeProvince = (next: string) => {
    const nextDistrict = Object.keys(RWANDA_LOCATIONS[next] ?? {})[0] ?? '';
    const nextSector = Object.keys(RWANDA_LOCATIONS[next]?.[nextDistrict] ?? {})[0] ?? '';
    setProvince(next);
    setDistrict(nextDistrict);
    setSector(nextSector);
    setCell(RWANDA_LOCATIONS[next]?.[nextDistrict]?.[nextSector]?.[0] ?? '');
  };
  const changeDistrict = (next: string) => {
    const nextSector = Object.keys(RWANDA_LOCATIONS[province]?.[next] ?? {})[0] ?? '';
    setDistrict(next);
    setSector(nextSector);
    setCell(RWANDA_LOCATIONS[province]?.[next]?.[nextSector]?.[0] ?? '');
  };
  const changeSector = (next: string) => {
    setSector(next);
    setCell(RWANDA_LOCATIONS[province]?.[district]?.[next]?.[0] ?? '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nid = nationalId.replace(/\D/g, '');
    if (!farmName.trim() || !landUpi.trim() || !village.trim() || !mainCrops.trim())
      return setError(t('farmForm.required'));
    if (nid && nid.length !== 16) return setError(t('farmForm.nidLength'));
    const size = farmSizeHa.trim() ? Number(farmSizeHa) : null;
    if (size !== null && (!Number.isFinite(size) || size <= 0)) return setError(t('farmForm.sizePositive'));

    setSubmitting(true);
    setError(null);
    try {
      onResubmitted(
        await authApi.resubmitFarm({
          farmName: farmName.trim(),
          nationalId: nid || null,
          landUpi: landUpi.trim(),
          province,
          district,
          sector,
          cell,
          village: village.trim(),
          mainCrops: mainCrops.trim(),
          farmSizeHa: size,
        })
      );
    } catch (err: any) {
      setError(err.response?.data?.message || t('farmForm.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-slate-900">{mode === 'edit' ? t('farmForm.editTitle') : t('farmForm.correctTitle')}</h3>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label htmlFor="rs-farm-name" className={labelClass}>{t('farmForm.farmName')} <Required /></label>
          <input id="rs-farm-name" value={farmName} maxLength={150} onChange={(e) => setFarmName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rs-upi" className={labelClass}>{t('farmForm.landUpi')} <Required /></label>
          <input id="rs-upi" value={landUpi} maxLength={30} onChange={(e) => setLandUpi(e.target.value)} className={inputClass} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="rs-nid" className={labelClass}>{t('farmForm.nationalId')}</label>
          <input
            id="rs-nid"
            inputMode="numeric"
            value={nationalId}
            maxLength={20}
            placeholder={t('farmForm.nationalIdPlaceholder')}
            onChange={(e) => setNationalId(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="rs-province" className={labelClass}>{t('farmForm.province')} <Required /></label>
          <select id="rs-province" value={province} onChange={(e) => changeProvince(e.target.value)} className={inputClass}>
            {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rs-district" className={labelClass}>{t('farmForm.district')} <Required /></label>
          <select id="rs-district" value={district} onChange={(e) => changeDistrict(e.target.value)} className={inputClass}>
            {districts.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rs-sector" className={labelClass}>{t('farmForm.sector')} <Required /></label>
          <select id="rs-sector" value={sector} onChange={(e) => changeSector(e.target.value)} className={inputClass}>
            {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rs-cell" className={labelClass}>{t('farmForm.cell')} <Required /></label>
          <select id="rs-cell" value={cell} onChange={(e) => setCell(e.target.value)} className={inputClass}>
            {cells.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rs-village" className={labelClass}>{t('farmForm.village')} <Required /></label>
          <input id="rs-village" value={village} maxLength={60} onChange={(e) => setVillage(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rs-size" className={labelClass}>{t('farmForm.size')}</label>
          <input id="rs-size" inputMode="decimal" value={farmSizeHa} onChange={(e) => setFarmSizeHa(e.target.value)} className={inputClass} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="rs-crops" className={labelClass}>{t('farmForm.crops')} <Required /></label>
          <input id="rs-crops" value={mainCrops} maxLength={200} onChange={(e) => setMainCrops(e.target.value)} className={inputClass} />
        </div>
      </div>
      <SubmitRow error={error} submitting={submitting} mode={mode} />
    </form>
  );
};

// ---------------- Buyer ----------------

const BusinessForm: React.FC<{
  business: NonNullable<UserProfileResponse['buyerBusiness']>;
  onResubmitted: (result: ResubmitVerificationResponse) => void;
  mode: FormMode;
}> = ({ business, onResubmitted, mode }) => {
  const [businessName, setBusinessName] = useState(business.name);
  const [businessType, setBusinessType] = useState<BusinessType>(business.businessType);
  const [rdbCompanyCode, setRdbCompanyCode] = useState(business.rdbCompanyCode);
  const [address, setAddress] = useState(business.address);
  const [city, setCity] = useState(business.city);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cities = useMemo(() => withCurrent(RWANDA_CITIES, business.city), [business.city]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || !rdbCompanyCode.trim() || !address.trim() || !city)
      return setError('Fill in every required field.');

    setSubmitting(true);
    setError(null);
    try {
      onResubmitted(
        await authApi.resubmitBusiness({
          businessName: businessName.trim(),
          businessType,
          rdbCompanyCode: rdbCompanyCode.trim(),
          address: address.trim(),
          city,
        })
      );
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to save your details. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-slate-900">{mode === 'edit' ? 'Edit your business details' : 'Correct your business details'}</h3>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="sm:col-span-2">
          <label htmlFor="rs-business-name" className={labelClass}>Business name <Required /></label>
          <input id="rs-business-name" value={businessName} maxLength={150} onChange={(e) => setBusinessName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rs-type" className={labelClass}>Business type <Required /></label>
          <select id="rs-type" value={businessType} onChange={(e) => setBusinessType(e.target.value as BusinessType)} className={inputClass}>
            {BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rs-rdb" className={labelClass}>RDB company code <Required /></label>
          <input id="rs-rdb" value={rdbCompanyCode} maxLength={20} onChange={(e) => setRdbCompanyCode(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rs-address" className={labelClass}>Address <Required /></label>
          <input id="rs-address" value={address} maxLength={250} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rs-city" className={labelClass}>City <Required /></label>
          <select id="rs-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass}>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <SubmitRow error={error} submitting={submitting} mode={mode} />
    </form>
  );
};

const SubmitRow: React.FC<{ error: string | null; submitting: boolean; mode: FormMode }> = ({ error, submitting, mode }) => {
  const { t } = useT();
  return (
  <>
    {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}
    <button
      type="submit"
      disabled={submitting}
      className="mt-5 w-full rounded-lg bg-agri-700 hover:bg-agri-800 disabled:opacity-60 text-white font-semibold text-xs py-2.5 px-4 transition cursor-pointer"
    >
      {submitting ? (mode === 'edit' ? t('common.saving') : t('farmForm.sending')) : mode === 'edit' ? t('farmForm.saveDetails') : t('farmForm.resubmit')}
    </button>
  </>
  );
};
