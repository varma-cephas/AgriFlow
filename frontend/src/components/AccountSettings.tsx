import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, MonitorSmartphone, UserRound, X } from 'lucide-react';
import { accountApi } from '../api/accountApi';
import { TOKEN_STORAGE_KEY } from '../api/axiosClient';
import { useAuth } from '../context/AuthContext';
import type { Account, SessionRenewedResponse } from '../types/account';

// The signed-in user's own account: profile, password, other devices, closing. Used in every workspace.

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)] p-6';
const labelClass = 'block mb-1.5 text-xs font-semibold text-[#1B2B22]';
const inputClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] disabled:bg-[#F5F8F5]';
const primaryBtn =
  'rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60';
const secondaryBtn =
  'rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60';
const LANGUAGES = ['Kinyarwanda', 'English', 'French'];

const errorText = (err: any, fallback: string) =>
  err?.response?.status === 429
    ? 'Too many attempts. Wait a few minutes and try again.'
    : err?.response?.data?.message || fallback;

const Feedback: React.FC<{ message: { tone: 'ok' | 'error'; text: string } | null }> = ({ message }) =>
  message ? (
    <p
      role={message.tone === 'error' ? 'alert' : 'status'}
      className={`mt-3 text-sm ${message.tone === 'error' ? 'text-[#B3392F]' : 'text-[#1E6B45]'}`}
    >
      {message.text}
    </p>
  ) : null;

const SectionTitle: React.FC<{ icon: React.ElementType; title: string; subtitle: string }> = ({ icon: Icon, title, subtitle }) => (
  <div className="flex items-start gap-3">
    <div className="w-9 h-9 rounded-[10px] bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
      <Icon className="w-4 h-4" />
    </div>
    <div>
      <h2 className="text-base font-bold text-[#1B2B22]">{title}</h2>
      <p className="text-xs text-[#637169] mt-0.5">{subtitle}</p>
    </div>
  </div>
);

export const AccountSettings: React.FC = () => {
  const navigate = useNavigate();
  const { setSession, refreshProfile, logout } = useAuth();
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    accountApi
      .get(controller.signal)
      .then(setAccount)
      .catch((err) => {
        if (!controller.signal.aborted) setLoadError(errorText(err, 'Unable to load your account.'));
      });
    return () => controller.abort();
  }, []);

  // Keep this device signed in with the new token, in the same storage it used before
  const keepSession = (renewed: SessionRenewedResponse) =>
    setSession(renewed.auth, Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  if (loadError) return <p className="text-sm text-[#B3392F]">{loadError}</p>;
  if (!account) return <p className="py-14 text-center text-sm text-[#637169]">Loading your account…</p>;

  return (
    <div className="max-w-[760px] space-y-6">
      <div>
        <h1 className="text-[26px] font-bold text-[#1B2B22]">Account</h1>
        <p className="mt-1 text-sm text-[#637169]">Your details, password and sign-in sessions.</p>
      </div>

      <ProfileSection
        account={account}
        onSaved={(updated) => {
          setAccount(updated);
          void refreshProfile();
        }}
      />
      <PasswordSection onChanged={keepSession} />
      <SessionsSection onSignedOut={keepSession} />
      <CloseSection
        account={account}
        onClosed={() => {
          logout();
          navigate('/login', { replace: true });
        }}
      />
    </div>
  );
};

// ---------- Profile ----------

const ProfileSection: React.FC<{ account: Account; onSaved: (a: Account) => void }> = ({ account, onSaved }) => {
  const [fullName, setFullName] = useState(account.fullName);
  const [phone, setPhone] = useState(account.phone ?? '');
  const [language, setLanguage] = useState(account.preferredLanguage ?? 'Kinyarwanda');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const isFarmer = account.preferredLanguage !== null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) return setMessage({ tone: 'error', text: 'Enter your full name.' });
    setSaving(true);
    setMessage(null);
    try {
      const updated = await accountApi.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        preferredLanguage: isFarmer ? language : null,
      });
      onSaved(updated);
      setMessage({ tone: 'ok', text: 'Profile saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorText(err, 'Unable to save your profile.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className={cardClass}>
      <SectionTitle icon={UserRound} title="Profile" subtitle="How farms, buyers and AgriFlow staff see and reach you." />
      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="acc-name" className={labelClass}>Full name</label>
          <input id="acc-name" value={fullName} maxLength={100} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="acc-phone" className={labelClass}>Phone</label>
          <input
            id="acc-phone"
            type="tel"
            value={phone}
            maxLength={20}
            placeholder="+250 788 123 456"
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="acc-email" className={labelClass}>Email</label>
          <input id="acc-email" value={account.email ?? ''} disabled className={inputClass} />
          <p className="mt-1 text-[11px] text-[#637169]">Your sign-in email. Ask an administrator to change it.</p>
        </div>
        {isFarmer && (
          <div>
            <label htmlFor="acc-language" className={labelClass}>Preferred language</label>
            <select id="acc-language" value={language} onChange={(e) => setLanguage(e.target.value)} className={inputClass}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="mt-5 flex items-center justify-end">
        <button type="submit" disabled={saving} className={primaryBtn}>
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
      <Feedback message={message} />
    </form>
  );
};

// ---------- Password ----------

const PasswordSection: React.FC<{ onChanged: (r: SessionRenewedResponse) => void }> = ({ onChanged }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return setMessage({ tone: 'error', text: 'Enter your current password.' });
    if (next.length < 8) return setMessage({ tone: 'error', text: 'The new password must be at least 8 characters.' });
    if (next !== confirm) return setMessage({ tone: 'error', text: 'The new passwords do not match.' });
    setSaving(true);
    setMessage(null);
    try {
      const renewed = await accountApi.changePassword(current, next);
      onChanged(renewed);
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ tone: 'ok', text: renewed.message });
    } catch (err) {
      setMessage({ tone: 'error', text: errorText(err, 'Unable to change your password.') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className={cardClass}>
      <SectionTitle icon={KeyRound} title="Password" subtitle="Changing it signs you out on every other device." />
      <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="acc-current" className={labelClass}>Current password</label>
          <input id="acc-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="acc-new" className={labelClass}>New password</label>
          <input id="acc-new" type="password" autoComplete="new-password" value={next} maxLength={100} onChange={(e) => setNext(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="acc-confirm" className={labelClass}>Repeat new password</label>
          <input id="acc-confirm" type="password" autoComplete="new-password" value={confirm} maxLength={100} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
        </div>
      </div>
      <div className="mt-5 flex justify-end">
        <button type="submit" disabled={saving} className={primaryBtn}>
          {saving ? 'Changing…' : 'Change password'}
        </button>
      </div>
      <Feedback message={message} />
    </form>
  );
};

// ---------- Other devices ----------

const SessionsSection: React.FC<{ onSignedOut: (r: SessionRenewedResponse) => void }> = ({ onSignedOut }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const signOut = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const renewed = await accountApi.signOutOtherDevices();
      onSignedOut(renewed);
      setMessage({ tone: 'ok', text: renewed.message });
    } catch (err) {
      setMessage({ tone: 'error', text: errorText(err, 'Unable to sign out your other devices.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={cardClass}>
      <SectionTitle
        icon={MonitorSmartphone}
        title="Signed-in devices"
        subtitle="Lost a phone or used a shared computer? Sign out everywhere except here."
      />
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={() => void signOut()} disabled={busy} className={secondaryBtn}>
          {busy ? 'Signing out…' : 'Sign out other devices'}
        </button>
      </div>
      <Feedback message={message} />
    </section>
  );
};

// ---------- Close account ----------

const CloseSection: React.FC<{ account: Account; onClosed: () => void }> = ({ account, onClosed }) => {
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-2xl border border-[#F1C9C3] bg-[#FDF5F4] p-6">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-[10px] bg-[#FBE6E3] text-[#B3392F] flex items-center justify-center shrink-0">
          <LogOut className="w-4 h-4" />
        </div>
        <div className="flex-1">
          <h2 className="text-base font-bold text-[#1B2B22]">Close account</h2>
          <p className="text-xs text-[#637169] mt-0.5">
            You will be signed out and can no longer sign in. Your orders and invoices stay on record. To come back
            later, contact AgriFlow and an administrator can reopen it.
          </p>
          {!account.canClose && account.closeBlockedReason && (
            <p className="mt-3 text-sm text-[#9A6B12]">{account.closeBlockedReason}</p>
          )}
        </div>
      </div>
      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!account.canClose}
          className="rounded-[10px] border border-[#B3392F] bg-white px-4 py-2.5 text-sm font-semibold text-[#B3392F] hover:bg-[#FBE6E3] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Close my account
        </button>
      </div>
      {open && <CloseAccountModal onClose={() => setOpen(false)} onClosed={onClosed} />}
    </section>
  );
};

const CloseAccountModal: React.FC<{ onClose: () => void; onClosed: () => void }> = ({ onClose, onClosed }) => {
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return setError('Enter your password to confirm.');
    setBusy(true);
    setError(null);
    try {
      await accountApi.close(password, reason.trim() || null);
      onClosed();
    } catch (err) {
      setError(errorText(err, 'Unable to close your account.'));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <form
        onSubmit={submit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-account-title"
        className="relative w-full max-w-[480px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={() => !busy && onClose()}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 id="close-account-title" className="text-xl font-bold text-[#1B2B22] pr-8">Close your account?</h3>
        <p className="mt-1.5 text-sm text-[#637169]">You will be signed out on every device straight away.</p>

        <label htmlFor="close-reason" className={`${labelClass} mt-5`}>Why are you leaving? (optional)</label>
        <textarea
          id="close-reason"
          value={reason}
          maxLength={300}
          rows={3}
          onChange={(e) => setReason(e.target.value)}
          className={inputClass}
        />

        <label htmlFor="close-password" className={`${labelClass} mt-4`}>Password</label>
        <input
          id="close-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />

        {error && <p role="alert" className="mt-3 text-sm text-[#B3392F]">{error}</p>}

        <div className="mt-6 flex justify-end gap-2.5">
          <button type="button" onClick={onClose} disabled={busy} className={secondaryBtn}>
            Keep my account
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-[10px] bg-[#B3392F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#9A2F26] transition cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Closing…' : 'Close account'}
          </button>
        </div>
      </form>
    </div>
  );
};
