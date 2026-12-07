import React, { useState } from 'react';
import { UserX, X } from 'lucide-react';
import { adminUsersApi } from '../../api/adminUsersApi';
import type { AdminUserItem, UserAccountActionResponse } from '../../types/admin';

// Deactivate an account with a required reason. The user is signed out on their next request.

const MAX_REASON = 300;

interface DeactivateUserModalProps {
  user: AdminUserItem;
  onDeactivated: (result: UserAccountActionResponse) => void;
  onClose: () => void;
}

export const DeactivateUserModal: React.FC<DeactivateUserModalProps> = ({ user, onDeactivated, onClose }) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    const trimmed = reason.trim();
    if (!trimmed) return setError('Please give a reason. The user sees it when they try to sign in.');

    setSubmitting(true);
    setError(null);
    try {
      onDeactivated(await adminUsersApi.deactivate(user.id, trimmed));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to deactivate the account. Please try again.');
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
        aria-labelledby="deactivate-user-title"
        className="relative w-full max-w-[520px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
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
          <div className="w-11 h-11 rounded-full bg-[#FBE6E3] text-[#B3392F] flex items-center justify-center shrink-0">
            <UserX className="w-5 h-5" />
          </div>
          <div>
            <h3 id="deactivate-user-title" className="text-xl font-bold text-[#1B2B22]">
              Deactivate {user.fullName}?
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              They are signed out straight away and can't sign in until an admin reactivates the account. Their
              data is kept. The change is recorded in the audit log.
            </p>
          </div>
        </div>

        <div className="mt-6">
          <label htmlFor="du-reason" className="block text-sm font-semibold text-[#1B2B22] mb-1.5">
            Reason (shown to the user) <span className="text-[#B3392F]">*</span>
          </label>
          <textarea
            id="du-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={MAX_REASON}
            rows={3}
            className="w-full rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
          />
          <p className="mt-1 text-right text-xs text-[#637169]">
            {reason.length}/{MAX_REASON}
          </p>
        </div>

        {error && <div className="mt-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-5 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-[#B3392F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#962E26] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Deactivating…' : 'Deactivate account'}
          </button>
        </div>
      </div>
    </div>
  );
};
