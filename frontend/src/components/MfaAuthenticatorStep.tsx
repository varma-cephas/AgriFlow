import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, KeyRound, Lock, Eye, EyeOff, Copy, Check, ArrowLeft } from 'lucide-react';
import { authApi } from '../api/authApi';
import type {
  AuthResponse,
  LoginChallengeResponse,
  MfaSetupResponse,
} from '../types/auth';

interface MfaAuthenticatorStepProps {
  challenge: LoginChallengeResponse;
  onAuthenticated: (auth: AuthResponse) => void;
  onCancel: () => void;
}

export const MfaAuthenticatorStep: React.FC<MfaAuthenticatorStepProps> = ({
  challenge,
  onAuthenticated,
  onCancel,
}) => {
  const [passwordStepDone, setPasswordStepDone] = useState(!challenge.requiresPasswordChange);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [setupData, setSetupData] = useState<MfaSetupResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [pendingAuth, setPendingAuth] = useState<AuthResponse | null>(null);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  const [code, setCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [loading, setLoading] = useState(
    challenge.requiresMfaSetup && !challenge.requiresPasswordChange
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch QR secret only after password step (if required) is completed
  useEffect(() => {
    if (!challenge.requiresMfaSetup || !passwordStepDone) return;

    let active = true;
    setLoading(true);
    setError(null);

    authApi
      .setupMfa(challenge.mfaToken)
      .then((res) => {
        if (active) setSetupData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Unable to initialize authenticator setup.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [challenge, passwordStepDone]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.changeInitialPassword(challenge.mfaToken, newPassword);
      setPasswordStepDone(true);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySecret = async () => {
    if (!setupData) return;
    await navigator.clipboard.writeText(setupData.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    await navigator.clipboard.writeText(recoveryCodes.join('\n'));
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2000);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleaned = code.trim();
    if (!cleaned) {
      setError('Please enter your authenticator code.');
      return;
    }

    setSubmitting(true);
    try {
      if (challenge.requiresMfaSetup) {
        const res = await authApi.confirmMfa(challenge.mfaToken, cleaned);
        setRecoveryCodes(res.recoveryCodes);
        setPendingAuth(res.auth);
      } else {
        const auth = await authApi.verifyMfa(challenge.mfaToken, cleaned);
        onAuthenticated(auth);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Invalid authenticator code.');
    } finally {
      setSubmitting(false);
    }
  };

  // Step 1 (Staff First Sign-In Only): Replace temporary password
  if (!passwordStepDone) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#637169] hover:text-[#1b2b22] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>

        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#1e6b45] shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-[#1e6b45] mb-0.5">
              Step 1 of 2 · Security setup
            </span>
            <h2 className="text-base font-bold text-[#1b2b22]">Set your permanent password</h2>
            <p className="text-xs text-[#637169] mt-0.5 leading-relaxed">
              Welcome to AgriFlow, <strong>{challenge.email}</strong>. Replace the temporary
              password given by your administrator before linking your authenticator app.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#1b2b22] mb-1">
              New password
            </label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoFocus
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-[#dde5de] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#1b2b22] focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                className="absolute right-3 top-2.5 text-[#637169] hover:text-[#1b2b22] cursor-pointer"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1b2b22] mb-1">
              Confirm new password
            </label>
            <input
              type={showNewPassword ? 'text' : 'password'}
              required
              minLength={8}
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-[#dde5de] bg-white px-3.5 py-2.5 text-sm text-[#1b2b22] focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#1e6b45] hover:bg-[#123827] disabled:opacity-60 text-white font-semibold text-xs py-2.5 transition cursor-pointer"
          >
            {submitting ? 'Saving password...' : 'Save password & continue to MFA'}
          </button>
        </form>
      </div>
    );
  }

  // Step 3: Display one-time recovery codes right after mandatory enrollment
  if (recoveryCodes && pendingAuth) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#1e6b45] shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1b2b22]">Save your recovery codes</h2>
            <p className="text-xs text-[#637169] mt-0.5 leading-relaxed">
              Authenticator MFA is now active on <strong>{challenge.email}</strong>. Store these
              one-time backup codes safely in case you lose access to your phone.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#f5f8f5] border border-[#dde5de] p-3.5">
          <div className="grid grid-cols-2 gap-2 font-mono text-xs text-[#1b2b22]">
            {recoveryCodes.map((rc) => (
              <div
                key={rc}
                className="rounded-md bg-white border border-[#dde5de] px-2.5 py-1.5 text-center font-semibold"
              >
                {rc}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopyRecoveryCodes}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1e6b45] hover:underline cursor-pointer"
          >
            {copiedCodes ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCodes ? 'Copied to clipboard' : 'Copy all recovery codes'}</span>
          </button>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-[#1b2b22] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={savedConfirmed}
            onChange={(e) => setSavedConfirmed(e.target.checked)}
            className="mt-0.5 rounded border-[#dde5de] text-[#1e6b45] focus:ring-[#1e6b45]"
          />
          <span>I have saved these recovery codes in a secure location.</span>
        </label>

        <button
          type="button"
          disabled={!savedConfirmed}
          onClick={() => onAuthenticated(pendingAuth)}
          className="w-full rounded-lg bg-[#1e6b45] hover:bg-[#123827] disabled:opacity-50 text-white font-semibold text-xs py-2.5 transition cursor-pointer"
        >
          Continue to workspace
        </button>
      </div>
    );
  }

  // Step 2: QR code enrollment or 6-digit TOTP verification
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#637169] hover:text-[#1b2b22] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to sign in</span>
      </button>

      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#1e6b45] shrink-0">
          <ShieldCheck className="w-4 h-4" />
        </div>
        <div>
          {challenge.requiresPasswordChange && (
            <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-[#1e6b45] mb-0.5">
              Step 2 of 2 · Authenticator setup
            </span>
          )}
          <h2 className="text-base font-bold text-[#1b2b22]">
            {challenge.requiresMfaSetup
              ? 'Set up authenticator app'
              : 'Two-factor authentication'}
          </h2>
          <p className="text-xs text-[#637169] mt-0.5 leading-relaxed">
            {challenge.requiresMfaSetup
              ? 'Multi-factor authentication is required for all AgriFlow accounts. Scan this QR code with Google Authenticator, Microsoft Authenticator, or Authy.'
              : `Enter the 6-digit code from your authenticator app for ${challenge.email} (or a backup recovery code).`}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {challenge.requiresMfaSetup && (
        <div className="rounded-xl bg-[#f5f8f5] border border-[#dde5de] p-4 flex flex-col items-center text-center">
          {loading || !setupData ? (
            <p className="text-xs text-[#637169] py-6">Generating authenticator secret...</p>
          ) : (
            <>
              <div className="rounded-xl bg-white p-3 border border-[#dde5de] shadow-2xs">
                <QRCodeSVG value={setupData.otpAuthUri} size={168} level="M" />
              </div>

              <p className="text-[11px] text-[#637169] mt-3">
                Can&apos;t scan the QR code? Enter this setup key manually:
              </p>

              <div className="mt-1.5 inline-flex items-center gap-2 rounded-lg bg-white border border-[#dde5de] px-3 py-1.5">
                <code className="text-xs font-mono font-semibold text-[#1b2b22] tracking-wider">
                  {setupData.secret}
                </code>
                <button
                  type="button"
                  onClick={handleCopySecret}
                  title="Copy setup key"
                  className="text-[#1e6b45] hover:opacity-80 cursor-pointer"
                >
                  {copiedSecret ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <form onSubmit={handleVerifySubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-[#1b2b22] mb-1.5">
            {challenge.requiresMfaSetup
              ? '6-digit verification code'
              : 'Authenticator or recovery code'}
          </label>
          <input
            type="text"
            inputMode={challenge.requiresMfaSetup ? 'numeric' : 'text'}
            autoComplete="one-time-code"
            autoFocus
            maxLength={16}
            placeholder={challenge.requiresMfaSetup ? '000000' : '000000 or XXXX-XXXX'}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full rounded-lg border border-[#dde5de] bg-white px-3.5 py-2.5 text-center font-mono text-sm tracking-widest text-[#1b2b22] placeholder:text-[#637169] focus:border-[#1e6b45] focus:outline-none focus:ring-1 focus:ring-[#1e6b45]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || loading}
          className="w-full rounded-lg bg-[#1e6b45] hover:bg-[#123827] disabled:opacity-60 text-white font-semibold text-xs py-2.5 transition cursor-pointer"
        >
          {submitting
            ? 'Verifying...'
            : challenge.requiresMfaSetup
              ? 'Enable authenticator & sign in'
              : 'Verify & sign in'}
        </button>
      </form>
    </div>
  );
};