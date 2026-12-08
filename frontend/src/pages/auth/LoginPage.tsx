import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Info } from 'lucide-react';
import { AuthSplitLayout } from '../../components/AuthSplitLayout';
import { ForgotPasswordModal } from '../../components/ForgotPasswordModal';
import { authApi } from '../../api/authApi';
import { useT } from '../../i18n/LanguageContext';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useT();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetSuccessBanner, setResetSuccessBanner] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSuccessBanner(null);
    setSubmitting(true);

    try {
      const challenge = await authApi.login({ email, password });

      navigate('/mfa', {
        state: {
          challenge,
          keepSignedIn,
          origin: 'Login',
        },
      });
    } catch (err: any) {
      setError(err.response?.data?.message || t('login.invalid'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout headline={t('auth.headlineLogin')}>
      <div className="max-w-[440px] mx-auto">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{t('login.title')}</h2>
        <p className="text-sm text-slate-500 mt-1">{t('login.subtitle')}</p>

        {resetSuccessBanner && (
          <div className="mt-5 p-3 rounded-lg bg-agri-50 border border-emerald-200 text-xs text-agri-800">
            {resetSuccessBanner}
          </div>
        )}

        {error && (
          <div className="mt-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('login.email')}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t('login.password')}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder={t('login.passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 pl-9 pr-14 py-2 text-sm focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-2 text-xs font-semibold text-agri-700 hover:text-agri-800 cursor-pointer"
              >
                {showPassword ? t('common.hide') : t('common.show')}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => setKeepSignedIn(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-agri-700"
              />
              <span className="text-xs text-slate-700">{t('login.keepSignedIn')}</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setResetSuccessBanner(null);
                setForgotOpen(true);
              }}
              className="text-xs font-semibold text-agri-700 hover:underline cursor-pointer"
            >
              {t('login.forgot')}
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-agri-700 hover:bg-agri-800 disabled:opacity-60 text-white font-semibold text-sm py-2.5 transition cursor-pointer"
          >
            {submitting ? t('login.submitting') : t('login.submit')}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500 mt-5">
          {t('login.new')}{' '}
          <Link to="/register" className="font-semibold text-agri-700 hover:underline">
            {t('login.create')}
          </Link>
        </p>

        {/* Agents and administrators info card */}
        <div className="mt-6 rounded-xl bg-blue-50/80 border border-blue-200/80 p-3.5 flex items-start gap-3">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-semibold text-slate-800">{t('login.staffTitle')}</p>
            <p className="text-slate-600 mt-0.5">
              {t('login.staffText')}
            </p>
          </div>
        </div>
      </div>

      <ForgotPasswordModal
        isOpen={forgotOpen}
        initialEmail={email}
        onClose={() => setForgotOpen(false)}
        onSuccess={(updatedEmail) => {
          setEmail(updatedEmail);
          setPassword('');
          setError(null);
          setResetSuccessBanner(t('login.resetDone'));
        }}
      />
    </AuthSplitLayout>
  );
};