import React, { useState } from 'react';
import { ChevronDown, UserCog, X } from 'lucide-react';
import { adminUsersApi } from '../../api/adminUsersApi';
import { RWANDA_DISTRICTS } from '../../data/rwandaDistricts';
import type { AdminUserItem, ChangeUserRoleResponse, StaffRole } from '../../types/admin';

// Switch an Agent <-> Admin. A district is required when the new role is Agent.

interface ChangeRoleModalProps {
  user: AdminUserItem;
  onChanged: (result: ChangeUserRoleResponse) => void;
  onClose: () => void;
}

const selectClass =
  'w-full appearance-none rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer';

export const ChangeRoleModal: React.FC<ChangeRoleModalProps> = ({ user, onChanged, onClose }) => {
  const currentRole = user.role as StaffRole;
  const [role, setRole] = useState<StaffRole>(currentRole === 'Agent' ? 'Admin' : 'Agent');
  const [district, setDistrict] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (role === currentRole) return setError(`${user.fullName} is already ${role}.`);
    if (role === 'Agent' && !district) return setError('Choose the district this agent will work in.');

    setSubmitting(true);
    setError(null);
    try {
      const result = await adminUsersApi.changeRole(user.id, {
        role,
        district: role === 'Agent' ? district : null,
      });
      onChanged(result);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to change the role. Please try again.');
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
        aria-labelledby="change-role-title"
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
          <div className="w-11 h-11 rounded-full bg-[#EFE9FB] text-[#6B46C1] flex items-center justify-center shrink-0">
            <UserCog className="w-5 h-5" />
          </div>
          <div>
            <h3 id="change-role-title" className="text-xl font-bold text-[#1B2B22]">
              Change role
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {user.fullName} is currently{' '}
              <span className="font-semibold text-[#1B2B22]">
                {currentRole}
                {currentRole === 'Agent' && user.district ? ` · ${user.district}` : ''}
              </span>
              . The change is recorded in the audit log.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="cr-role" className="block text-sm font-semibold text-[#1B2B22] mb-1.5">
              New role <span className="text-[#B3392F]">*</span>
            </label>
            <div className="relative">
              <select
                id="cr-role"
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className={selectClass}
              >
                <option value="Agent">Agent</option>
                <option value="Admin">Admin</option>
              </select>
              <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {role === 'Agent' && (
            <div>
              <label htmlFor="cr-district" className="block text-sm font-semibold text-[#1B2B22] mb-1.5">
                District <span className="text-[#B3392F]">*</span>
              </label>
              <div className="relative">
                <select
                  id="cr-district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Choose a district</option>
                  {RWANDA_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          {currentRole === 'Agent' && role === 'Admin' && (user.assignedFarmers ?? 0) > 0 && (
            <p className="rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
              This agent still has {user.assignedFarmers} assigned farmer
              {user.assignedFarmers === 1 ? '' : 's'}. Reassign them under Agent assignments.
            </p>
          )}
        </div>

        {error && <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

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
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-[#1E6B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Saving…' : 'Change role'}
          </button>
        </div>
      </div>
    </div>
  );
};
