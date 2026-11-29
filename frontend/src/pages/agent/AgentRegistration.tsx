import { useState } from 'react';
import type { FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { agentApi, agentError } from '../../api/agentApi';
import type { FarmerRegistration, RegisteredFarmer } from '../../api/agentApi';
import { RWANDA_LOCATIONS } from '../../data/rwandaLocations';
import { farmerPath } from './agentUi';

export function AgentRegistration() {
  const [province, setProvince] = useState('');
  const [district, setDistrict] = useState('');
  const [sector, setSector] = useState('');
  const [cell, setCell] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [registered, setRegistered] = useState<RegisteredFarmer>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || registered) return;

    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const registration: FarmerRegistration = {
      name: value('name'),
      phone: value('phone') || undefined,
      nationalId: value('nationalId'),
      landUpi: value('landUpi'),
      province: value('province'),
      district: value('district'),
      sector: value('sector'),
      cell: value('cell'),
      village: value('village'),
      farmName: value('farmName'),
      farmSizeHa: Number(value('farmSizeHa')),
      crops: value('crops'),
      language: value('language'),
      consent: data.has('consent'),
      consentPlace: value('consentPlace'),
    };

    if (Object.values(registration).some(field => field === '')) {
      setError('Fill in all required fields.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      setRegistered(await agentApi.registerFarmer(registration));
      setProvince('');
      setDistrict('');
      setSector('');
      setCell('');
    } catch (error) {
      setError(agentError(error));
    } finally {
      setSaving(false);
    }
  }

  const districts = Object.keys(RWANDA_LOCATIONS[province] ?? {});
  const sectors = Object.keys(RWANDA_LOCATIONS[province]?.[district] ?? {});
  const cells = RWANDA_LOCATIONS[province]?.[district]?.[sector] ?? [];

  return <main className="aw-content">
    <header className="aw-page-heading aw-person">
      <span className="aw-symbol aw-green"><UserPlus size={24} /></span>
      <div><h1>Register a farmer</h1><p className="aw-muted">For farmers who need an agent to manage their AgriFlow records.</p></div>
    </header>

    {registered ? <section className="aw-card">
      <div className="aw-notice aw-green" role="status">
        <div>
          <strong>{registered.name} was registered</strong>
          <p>{registered.farmName} · {registered.verificationStatus} · Assigned to you</p>
          <p>National ID {registered.nationalIdMasked}</p>
        </div>
      </div>
      <div className="aw-actions">
        <Link className="aw-button aw-primary" to={farmerPath(registered.farmerId)}>Open farmer record</Link>
        <button type="button" className="aw-button" onClick={() => setRegistered(undefined)}>Register another farmer</button>
      </div>
    </section> : <form onSubmit={handleSubmit}>
      <fieldset className="aw-register-form min-w-0" disabled={saving}>
        <section className="aw-card">
          <h2>Farmer details</h2>
          <div className="aw-fields">
            <label className="aw-field">Full name<input name="name" required maxLength={150} autoComplete="off" /></label>
            <label className="aw-field">Phone (optional)<input name="phone" type="tel" maxLength={20} autoComplete="off" /></label>
            <label className="aw-field">National ID (16 digits)
              <input name="nationalId" required pattern="[0-9]{16}" maxLength={16} inputMode="numeric" autoComplete="off" />
            </label>
            <label className="aw-field">Preferred language
              <select name="language" defaultValue="Kinyarwanda">
                <option>Kinyarwanda</option><option>English</option><option>French</option><option>Swahili</option>
              </select>
            </label>
          </div>
        </section>
        <section className="aw-card">
          <h2>Farm</h2>
          <div className="aw-fields">
            <label className="aw-field">Farm name<input name="farmName" required maxLength={150} /></label>
            <label className="aw-field">Land UPI<input name="landUpi" required maxLength={30} /></label>
            <label className="aw-field">Farm size (hectares)
              <input name="farmSizeHa" required type="number" min="0.01" max="100000" step="0.01" />
            </label>
            <label className="aw-field">Main crops<input name="crops" required maxLength={200} /></label>
            <label className="aw-field">Province
              <select name="province" required value={province} onChange={event => {
                setProvince(event.target.value);
                setDistrict('');
                setSector('');
                setCell('');
              }}>
                <option value="">Select province</option>
                {Object.keys(RWANDA_LOCATIONS).map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            <label className="aw-field">District
              <input name="district" list="registration-districts" required maxLength={60} disabled={!province} value={district}
                onChange={event => {
                  setDistrict(event.target.value);
                  setSector('');
                  setCell('');
                }} />
              <datalist id="registration-districts">{districts.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="aw-field">Sector
              <input name="sector" list="registration-sectors" required maxLength={60} disabled={!district.trim()} value={sector}
                onChange={event => {
                  setSector(event.target.value);
                  setCell('');
                }} />
              <datalist id="registration-sectors">{sectors.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="aw-field">Cell
              <input name="cell" list="registration-cells" required maxLength={60} disabled={!sector.trim()} value={cell}
                onChange={event => setCell(event.target.value)} />
              <datalist id="registration-cells">{cells.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="aw-field">Village<input name="village" required maxLength={60} /></label>
          </div>
        </section>
        <section className="aw-card">
          <h2>Consent</h2>
          <label className="aw-consent">
            <input name="consent" type="checkbox" required />
            The farmer gave me permission in person to manage their AgriFlow records.
          </label>
          <div className="aw-fields">
            <label className="aw-field">Place where consent was given
              <input name="consentPlace" required maxLength={150} />
            </label>
          </div>
        </section>
        {error && <p className="aw-notice aw-red" role="alert">{error}</p>}
        <div className="aw-actions aw-form-actions">
          <Link className="aw-button" to="/agent/farmers">Cancel</Link>
          <button type="submit" className="aw-button aw-primary"><UserPlus size={16} /> {saving ? 'Registering…' : 'Register farmer'}</button>
        </div>
      </fieldset>
    </form>}
  </main>;
}
