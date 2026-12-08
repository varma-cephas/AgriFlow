import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Lock, LockOpen, ShieldCheck, ShieldOff, Smartphone, X } from 'lucide-react';
import { adminUsersApi } from '../../api/adminUsersApi';
import type { AdminUserItem, AdminUserSecurity } from '../../types/admin';
import { OutcomeBadge, SeverityBadge, formatWhen } from './securityLabels';

// Security panel for one user: sign-in state, password / authenticator reset, unlock,
// recent sign-in attempts and recent activity. Every action is recorded in the audit log.

type Pending = 'password' | 'authenticator' | 'unlock' | null;

interface UserSecurityModalProps {
  user: AdminUserItem;
  onChanged: (message: string) => void;
  onClose: () => void;
}

const CONFIRM_TEXT: Record<Exclude<Pending, null>, { title: string; body: string; label: string; danger: boolean }> = {
  password: {
    title: 'Reset password?',
    body:
      'Their current password stops working and they are signed out everywhere. You get a one-time temporary ' +
      'password to give them in person or by phone; they must choose a new one when they sign in. Other admins ' +
      'are notified.',
    label: 'Reset password',
    danger: true,
  },
  authenticator: {
    title: 'Reset authenticator?',
    body:
      'Use this when they lost or replaced their phone. Their authenticator app and recovery codes stop working and ' +
      'they are signed out. Next time they sign in with their password they link a new app. Other admins are notified.',
    label: 'Reset authenticator',
    danger: true,
  },
  unlock: {
    title: 'Unlock sign-in?',
    body: 'Sign-in was locked after too many wrong passwords or codes. Unlock it only if you know it was them.',
    label: 'Unlock',
    danger: false,
  },
};

export const UserSecurityModal: React.FC<UserSecurityModalProps> = ({ user, onChanged, onClose }) => {
  const [security, setSecurity] = useState<AdminUserSecurity | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    adminUsersApi
      .getSecurity(user.id)
      .then((data) => {
        setSecurity(data);
        setLoadError(null);
      })
      .catch((err: any) => setLoadError(err.response?.data?.message || 'Unable to load security details.'));
  }, [user.id]);

  useEffect(load, [load]);

  const runAction = async () => {
    if (!pending) return;
    setSubmitting(true);
    setActionError(null);
    try {
      if (pending === 'password') {
        const result = await adminUsersApi.resetPassword(user.id);
        setTemporaryPassword(result.temporaryPassword);
        onChanged(`${user.fullName}'s password was reset.`);
      } else if (pending === 'authenticator') {
        const result = await adminUsersApi.resetAuthenticator(user.id);
        onChanged(result.message);
      } else {
        const result = await adminUsersApi.unlock(user.id);
        onChanged(result.message);
      }
      setPending(null);
      load();
    } catch (err: any) {
      setActionError(err.response?.data?.message || 'That didn’t work. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!temporaryPassword) return;
    await navigator.clipboard.writeText(temporaryPassword);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const locked = security?.lockedUntil != null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-security-title"
        className="relative w-full max-w-[760px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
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
          <div className="w-11 h-11 rounded-full bg-[#E4EDFB] text-[#2558A8] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 id="user-security-title" className="text-xl font-bold text-[#1B2B22]">
              Password &amp; security · {user.fullName}
            </h3>
            <p className="mt-1 text-sm text-[#637169]">
              {user.role} · {user.email ?? 'no email'}
            </p>
          </div>
        </div>

        {loadError && <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{loadError}</div>}
        {!security && !loadError && <p className="mt-6 text-sm text-[#637169]">Loading…</p>}

        {security && (
          <>
            {/* Sign-in state */}
            <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-3">
              <StateTile
                label="Authenticator"
                value={security.mfaEnabled ? 'Linked' : 'Not set up'}
                warn={!security.mfaEnabled && security.canSignIn}
              />
              <StateTile
                label="Sign-in"
                value={locked ? `Locked until ${formatWhen(security.lockedUntil!)}` : 'Open'}
                warn={locked}
              />
              <StateTile
                label="Failed in the last 30 days"
                value={String(security.failedLast30Days)}
                warn={security.failedLast30Days >= 5}
              />
              <StateTile
                label="Last sign-in"
                value={security.lastLoginAt ? formatWhen(security.lastLoginAt) : 'Never'}
              />
            </div>
            {security.mustChangePassword && (
              <p className="mt-3 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
                They still have a temporary password and must choose a new one at their next sign-in.
              </p>
            )}

            {/* Temporary password, shown once */}
            {temporaryPassword && (
              <div className="mt-5">
                <p className="text-sm font-semibold text-[#1B2B22]">Temporary password</p>
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-[#DDE5DE] bg-[#F5F8F5] px-4 py-3">
                  <code className="flex-1 font-mono text-lg tracking-wider text-[#1B2B22] break-all select-all">
                    {temporaryPassword}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4 text-[#1E6B45]" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="mt-2 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
                  Give it to {user.fullName} in person or by phone, never by email or chat. It is shown only once.
                </p>
              </div>
            )}

            {/* Actions */}
            {security.canSignIn ? (
              pending ? (
                <div
                  className={`mt-6 rounded-xl border px-4 py-4 ${CONFIRM_TEXT[pending].danger ? 'border-[#F2C9C3] bg-[#FDF5F4]' : 'border-[#DDE5DE] bg-[#F5F8F5]'}`}
                >
                  <p className="text-sm font-semibold text-[#1B2B22]">{CONFIRM_TEXT[pending].title}</p>
                  <p className="mt-1 text-sm text-[#637169] leading-relaxed">{CONFIRM_TEXT[pending].body}</p>
                  {actionError && <p className="mt-2 text-sm text-[#B3392F]">{actionError}</p>}
                  <div className="mt-4 flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPending(null);
                        setActionError(null);
                      }}
                      disabled={submitting}
                      className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={runAction}
                      disabled={submitting}
                      className={`rounded-[10px] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer ${CONFIRM_TEXT[pending].danger ? 'bg-[#B3392F] hover:bg-[#962E26]' : 'bg-[#1E6B45] hover:bg-[#185A3A]'}`}
                    >
                      {submitting ? 'Working…' : CONFIRM_TEXT[pending].label}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-6 flex flex-wrap gap-3">
                  <ActionButton icon={KeyRound} label="Reset password" onClick={() => setPending('password')} />
                  <ActionButton
                    icon={security.mfaEnabled ? Smartphone : ShieldOff}
                    label="Reset authenticator"
                    onClick={() => setPending('authenticator')}
                    disabled={!security.mfaEnabled}
                    title={security.mfaEnabled ? undefined : 'No authenticator is linked yet'}
                  />
                  {locked && <ActionButton icon={LockOpen} label="Unlock sign-in" onClick={() => setPending('unlock')} />}
                </div>
              )
            ) : (
              <p className="mt-6 rounded-xl bg-[#F5F8F5] px-4 py-3 text-sm text-[#637169]">
                This farm was registered by a field agent and doesn’t sign in to AgriFlow, so there is no password or
                authenticator to reset.
              </p>
            )}

            {/* Recent sign-in attempts */}
            <h4 className="mt-8 text-sm font-semibold uppercase tracking-wider text-[#637169]">Recent sign-ins</h4>
            {security.recentSignIns.length === 0 ? (
              <p className="mt-2 text-sm text-[#637169]">No sign-in attempts recorded yet.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                      <th className="py-2 pr-4">When</th>
                      <th className="py-2 pr-4">Result</th>
                      <th className="py-2">IP address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {security.recentSignIns.map((a) => (
                      <tr key={a.id} className="border-t border-[#DDE5DE]">
                        <td className="py-2 pr-4 text-[#1B2B22] whitespace-nowrap">{formatWhen(a.at)}</td>
                        <td className="py-2 pr-4">
                          <OutcomeBadge outcome={a.outcome} />
                        </td>
                        <td className="py-2 font-mono text-xs text-[#637169]">{a.ipAddress ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Recent activity */}
            <h4 className="mt-8 text-sm font-semibold uppercase tracking-wider text-[#637169]">Recent activity</h4>
            {security.recentActivity.length === 0 ? (
              <p className="mt-2 text-sm text-[#637169]">Nothing recorded yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[#DDE5DE]">
                {security.recentActivity.map((a) => (
                  <li key={a.id} className="py-2.5 flex items-start gap-3">
                    <SeverityBadge severity={a.severity} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-[#1B2B22]">{a.summary ?? a.action}</p>
                      <p className="text-xs text-[#637169]">
                        {formatWhen(a.at)} · by {a.actorName}
                        {a.ipAddress ? ` · ${a.ipAddress}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <div className="mt-7 flex justify-end">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] bg-[#1E6B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] disabled:opacity-60 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

const StateTile: React.FC<{ label: string; value: string; warn?: boolean }> = ({ label, value, warn }) => (
  <div className={`rounded-xl border px-3.5 py-3 ${warn ? 'border-[#F2C9C3] bg-[#FDF5F4]' : 'border-[#DDE5DE] bg-[#F5F8F5]'}`}>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#637169]">{label}</p>
    <p className={`mt-1 text-sm font-semibold ${warn ? 'text-[#B3392F]' : 'text-[#1B2B22]'}`}>
      {label === 'Sign-in' && warn ? <Lock className="inline w-3.5 h-3.5 mr-1 -mt-0.5" /> : null}
      {value}
    </p>
  </div>
);

const ActionButton: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}> = ({ icon: Icon, label, onClick, disabled, title }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
  >
    <Icon className="w-4 h-4" />
    {label}
  </button>
);
