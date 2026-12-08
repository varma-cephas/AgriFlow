import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { privacyApi } from '../api/privacyApi';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';

// Asks a signed-in user to accept the privacy notice once: existing accounts, and everyone after the notice changes
export const PrivacyGate: React.FC = () => {
  const { profile, refreshProfile, logout } = useAuth();
  const { t } = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile?.privacyAcceptanceNeeded || location.pathname === '/privacy') return null;

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await privacyApi.accept();
      await refreshProfile();
    } catch (err: any) {
      setError(err?.response?.data?.message || t('gate.failed'));
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0F3323]/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-gate-title"
        className="w-full max-w-[480px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <div className="w-10 h-10 rounded-[10px] bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h2 id="privacy-gate-title" className="mt-4 text-xl font-bold text-[#1B2B22]">{t('gate.title')}</h2>
        <p className="mt-2 text-sm text-[#637169]">{t('gate.text')}</p>
        <Link to="/privacy" target="_blank" className="mt-3 inline-block text-sm font-semibold text-[#1E6B45] hover:underline">
          {t('privacy.readNotice')}
        </Link>
        {error && <p role="alert" className="mt-3 text-sm text-[#B3392F]">{error}</p>}
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={signOut}
            disabled={busy}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            {t('common.signOut')}
          </button>
          <button
            type="button"
            onClick={() => void accept()}
            disabled={busy}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] transition cursor-pointer disabled:opacity-60"
          >
            {busy ? t('common.saving') : t('gate.accept')}
          </button>
        </div>
      </div>
    </div>
  );
};
