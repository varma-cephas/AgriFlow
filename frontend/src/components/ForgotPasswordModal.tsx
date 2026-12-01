import React, { useEffect, useState } from 'react';
import { KeyRound, Mail, CheckCircle2, ArrowLeft, Eye, EyeOff, X } from 'lucide-react';
import { authApi } from '../api/authApi';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  initialEmail?: string;
  onClose: () => void;
  onSuccess: (email: string) => void;
}

type ModalStep = 'request' | 'reset' | 'success';

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  initialEmail = '',
  onClose,
  onSuccess,
}) => {
  const [step, setStep] = useState<ModalStep>('request');
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep('request');
    setEmail(initialEmail);
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setInfoMessage(null);
    setError(null);
  }, [isOpen, initialEmail]);

  if (!isOpen) return null;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!email.trim()) {
      setError('Please enter your account email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setInfoMessage(res.message);
      setStep('reset');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to send reset code. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setError(null);
    setResending(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setInfoMessage(res.message);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to resend code.');
    } finally {
      setResending(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit code sent to your email.');
      return;
    }

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword({
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setStep('success');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to reset password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="relative w-full max-w-[430px] rounded-2xl bg-white p-6 shadow-xl border border-slate-100">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* STEP 1: Enter Email */}
        {step === 'request' && (
          <>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-agri-50 border border-emerald-200 flex items-center justify-center text-agri-700 shrink-0 mt-0.5">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Reset your password</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Enter the email you signed up with. We&apos;ll send a 6-digit verification code
                  to choose a new password.
                </p>
              </div>
            </div>

            {error && (
              <div className="mt-4 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSendOtp} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    autoFocus
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs px-4 py-2 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-agri-700 hover:bg-agri-800 disabled:opacity-60 text-white font-semibold text-xs px-4 py-2 transition cursor-pointer"
                >
                  {submitting ? 'Sending code...' : 'Send reset code'}
                </button>
              </div>
            </form>
          </>
        )}

        {/* STEP 2: Verify OTP & Enter New Password */}
        {step === 'reset' && (
          <>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-agri-50 border border-emerald-200 flex items-center justify-center text-agri-700 shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Enter code &amp; new password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sent to <span className="font-semibold text-slate-700">{email}</span> (expires in
                  5 min)
                </p>
              </div>
            </div>

            {infoMessage && (
              <div className="mt-4 rounded-lg bg-agri-50 border border-emerald-200 p-2.5 text-xs text-agri-800 leading-relaxed">
                {infoMessage}
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleResetPassword} className="mt-4 space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    6-digit verification code <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    disabled={resending}
                    onClick={handleResendOtp}
                    className="text-[11px] font-semibold text-agri-700 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {resending ? 'Sending...' : 'Resend code'}
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 placeholder:text-slate-300 focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  New password <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white pl-3.5 pr-9 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Confirm new password <span className="text-red-500">*</span>
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStep('request');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change email</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-agri-700 hover:bg-agri-800 disabled:opacity-60 text-white font-semibold text-xs px-4 py-2 transition cursor-pointer"
                >
                  {submitting ? 'Updating...' : 'Reset password'}
                </button>
              </div>
            </form>
          </>
        )}

        {/* STEP 3: Success Confirmation */}
        {step === 'success' && (
          <div className="text-center py-2">
            <div className="w-11 h-11 rounded-full bg-agri-50 border border-emerald-200 flex items-center justify-center text-agri-700 mx-auto">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-3">Password updated</h3>
            <p className="text-xs text-slate-500 mt-1">
              Your password for <span className="font-semibold text-slate-700">{email}</span> has
              been changed.
            </p>
            <button
              type="button"
              onClick={() => {
                onSuccess(email.trim());
                onClose();
              }}
              className="mt-5 w-full rounded-lg bg-agri-700 hover:bg-agri-800 text-white font-semibold text-xs py-2.5 transition cursor-pointer"
            >
              Back to sign in
            </button>
          </div>
        )}
      </div>
    </div>
  );
};