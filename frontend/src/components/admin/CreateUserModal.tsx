import React, { useState } from 'react';
import { Check, ChevronDown, Copy, KeyRound, Mail, UserPlus, X } from 'lucide-react';
import { adminUsersApi } from '../../api/adminUsersApi';
import { RWANDA_DISTRICTS } from '../../data/rwandaDistricts';
import type { CreatedAdminUserResponse, StaffRole } from '../../types/admin';

// D3.1 – "Create user" pop-up. After saving, shows the one-time temporary password.

interface CreateUserModalProps {
  onCreated: (result: CreatedAdminUserResponse) => void;
  onClose: () => void;
}

const inputClass =
  'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]';
const labelClass = 'block text-sm font-semibold text-[#1B2B22] mb-1.5';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const CreateUserModal: React.FC<CreateUserModalProps> = ({ onCreated, onClose }) => {
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffRole>('Agent');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedAdminUserResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return setError('Full name is required.');
    if (!EMAIL_RE.test(email.trim())) return setError('Enter a valid email address.');
    if (role === 'Agent' && !district) return setError('Choose the district this agent works in.');

    setSubmitting(true);
    setError(null);
    try {
      const result = await adminUsersApi.createUser({
        fullName: fullName.trim(),
        role,
        email: email.trim(),
        phone: phone.trim() || null,
        district: role === 'Agent' ? district : null,
      });
      setCreated(result);
      onCreated(result);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to create the user. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.temporaryPassword);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (e.g. non-https); the password stays visible to copy by hand.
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
        aria-labelledby="create-user-title"
        className="relative w-full max-w-[620px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {created ? (
          // ---------- Step 2: temporary password ----------
          <div>
            <div className="flex items-start gap-4 pr-8">
              <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 id="create-user-title" className="text-xl font-bold text-[#1B2B22]">
                  Account created
                </h3>
                <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
                  {created.user.fullName} ({created.user.role}) can now sign in with{' '}
                  <span className="font-semibold text-[#1B2B22]">{created.user.email}</span> and this
                  temporary password.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#DDE5DE] bg-[#F5F8F5] px-4 py-3">
              <code className="flex-1 font-mono text-lg tracking-wider text-[#1B2B22] break-all select-all">
                {created.temporaryPassword}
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

            <p className="mt-3 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
              Share it privately. This password is shown only once and can't be viewed again.
            </p>

            <div className="mt-7 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[10px] bg-[#1E6B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          // ---------- Step 1: form ----------
          <form onSubmit={handleSubmit} noValidate>
            <div className="flex items-start gap-4 pr-8">
              <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 id="create-user-title" className="text-xl font-bold text-[#1B2B22]">
                  Create user
                </h3>
                <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
                  Only administrators can create agent and admin accounts. Farmers and buyers sign up
                  themselves.
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cu-name" className={labelClass}>
                  Full name <span className="text-[#B3392F]">*</span>
                </label>
                <input
                  id="cu-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={150}
                  placeholder="e.g. Fabrice Ndayishimiye"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="cu-role" className={labelClass}>
                  Role <span className="text-[#B3392F]">*</span>
                </label>
                <div className="relative">
                  <select
                    id="cu-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className={`${inputClass} appearance-none pr-10 cursor-pointer`}
                  >
                    <option value="Agent">Agent</option>
                    <option value="Admin">Admin</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label htmlFor="cu-email" className={labelClass}>
                  Email <span className="text-[#B3392F]">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="cu-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={256}
                    placeholder="name@agriflow.example"
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cu-phone" className={labelClass}>
                  Phone
                </label>
                <input
                  id="cu-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={20}
                  placeholder="078 555 0450"
                  className={inputClass}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="cu-district" className={labelClass}>
                  District (agents only)
                  {role === 'Agent' && <span className="text-[#B3392F]"> *</span>}
                </label>
                <div className="relative">
                  <select
                    id="cu-district"
                    value={role === 'Agent' ? district : ''}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={role !== 'Agent'}
                    className={`${inputClass} appearance-none pr-10 cursor-pointer disabled:bg-[#F5F8F5] disabled:text-[#637169] disabled:cursor-not-allowed`}
                  >
                    <option value="">{role === 'Agent' ? 'Choose a district' : 'Not needed for admins'}</option>
                    {RWANDA_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="mt-1.5 text-xs text-[#637169]">You can assign farmers after creating the account.</p>
              </div>
            </div>

            {error && (
              <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>
            )}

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
                {submitting ? 'Creating…' : 'Create user'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
