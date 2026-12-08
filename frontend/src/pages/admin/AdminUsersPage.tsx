import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSearch,
  KeyRound,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CreateUserModal } from '../../components/admin/CreateUserModal';
import { ChangeRoleModal } from '../../components/admin/ChangeRoleModal';
import { ConfirmApproveModal } from '../../components/admin/ConfirmApproveModal';
import { DeactivateUserModal } from '../../components/admin/DeactivateUserModal';
import { EditUserModal } from '../../components/admin/EditUserModal';
import { UserSecurityModal } from '../../components/admin/UserSecurityModal';
import { adminUsersApi } from '../../api/adminUsersApi';
import { RWANDA_DISTRICTS } from '../../data/rwandaDistricts';
import { useAuth } from '../../context/AuthContext';
import type {
  AdminUserFilters,
  AdminUserItem,
  AdminUserListResponse,
  UserRoleFilter,
  UserStatusFilter,
} from '../../types/admin';

/*
 * D3 · Users & roles   /admin/users
 * Colours from Foundations.png (same tokens as the Verification screens).
 */

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

// ---------- Small helpers ----------

const AVATAR_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#EFE9FB] text-[#6B46C1]',
];

function avatarTone(id: number): string {
  return AVATAR_TONES[id % AVATAR_TONES.length];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function toDate(iso: string): Date {
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
}

function lastActiveLabel(iso: string | null): string {
  if (!iso) return '—';
  const date = toDate(iso);
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

// Reads { message } from an error whose body came back as a Blob (CSV download).
async function blobErrorMessage(err: any, fallback: string): Promise<string> {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text())?.message || fallback;
    } catch {
      return fallback;
    }
  }
  return data?.message || fallback;
}

// ---------- Presentational pieces ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';

interface KpiCardProps {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: number | string;
  subtitle?: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon: Icon, tone, label, value, subtitle }) => (
  <div className={`${cardClass} p-4 flex items-start gap-3.5`}>
    <div className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 ${tone}`}>
      <Icon className="w-5 h-5" />
    </div>
    <div className="min-w-0">
      <p className="text-xs text-[#637169]">{label}</p>
      <p className="text-[22px] font-bold leading-tight text-[#1B2B22] mt-0.5">{value}</p>
      {subtitle && <p className="text-xs text-[#637169] mt-1">{subtitle}</p>}
    </div>
  </div>
);

interface FilterPillProps {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}

const FilterPill: React.FC<FilterPillProps> = ({ label, count, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
      active
        ? 'bg-[#1E6B45] border-[#1E6B45] text-white'
        : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
    }`}
  >
    {label}
    <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{count}</span>
  </button>
);

const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Active: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Pending: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]' },
  Rejected: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
  Suspended: { pill: 'bg-[#EEF1EF] text-[#637169]', dot: 'bg-[#637169]' },
};

const StatusCell: React.FC<{ user: AdminUserItem }> = ({ user }) => {
  const tone = STATUS_TONES[user.status] ?? STATUS_TONES.Pending;
  const thing = user.role === 'Buyer' ? 'Business' : 'Farm';
  const note =
    user.status === 'Pending'
      ? `${thing} not verified`
      : user.status === 'Rejected'
        ? `${thing} rejected`
        : user.status === 'Suspended'
          ? user.suspendedReason
          : null;

  return (
    <div>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
        {user.status}
      </span>
      {note && <p className="mt-1 text-xs text-[#637169] leading-snug">{note}</p>}
      {user.lockedUntil && (
        <p className="mt-1 text-xs font-semibold text-[#B3392F] leading-snug">Sign-in locked</p>
      )}
    </div>
  );
};

interface FilterSelectProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

const FilterSelect: React.FC<FilterSelectProps> = ({ label, value, options, onChange }) => (
  <div className="relative">
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="appearance-none rounded-[10px] border border-[#DDE5DE] bg-white pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {label}: {o.label}
        </option>
      ))}
    </select>
    <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
  </div>
);

const ROLE_PILLS: { key: UserRoleFilter; label: string; countKey: keyof AdminUserListResponse['counts'] }[] = [
  { key: 'All', label: 'All', countKey: 'all' },
  { key: 'Farmer', label: 'Farmers', countKey: 'farmer' },
  { key: 'Buyer', label: 'Buyers', countKey: 'buyer' },
  { key: 'Agent', label: 'Agents', countKey: 'agent' },
  { key: 'Admin', label: 'Admins', countKey: 'admin' },
];

const STATUS_OPTIONS: { value: UserStatusFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Active', label: 'Active' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Suspended', label: 'Suspended' },
];

const REGION_OPTIONS = [{ value: '', label: 'All' }, ...RWANDA_DISTRICTS.map((d) => ({ value: d, label: d }))];

// Row actions: small outlined buttons
const actionLinkClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1B2B22] hover:border-[#1E6B45] hover:bg-[#F5F8F5] hover:text-[#1E6B45] transition cursor-pointer whitespace-nowrap';
const dangerLinkClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-[#F1C9C3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B3392F] hover:border-[#B3392F] hover:bg-[#FBE6E3] transition cursor-pointer whitespace-nowrap';

// ---------- Page ----------

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();

  const [role, setRole] = useState<UserRoleFilter>('All');
  const [status, setStatus] = useState<UserStatusFilter>('All');
  const [district, setDistrict] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminUserListResponse | null>(null);
  // Key of the last finished request; "loading" is derived instead of set inside the effect.
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const [exporting, setExporting] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [roleTarget, setRoleTarget] = useState<AdminUserItem | null>(null);
  const [editTarget, setEditTarget] = useState<AdminUserItem | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<AdminUserItem | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<AdminUserItem | null>(null);
  const [securityTarget, setSecurityTarget] = useState<AdminUserItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const requestId = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Debounce the search box; any filter change returns to page 1
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const filters: AdminUserFilters = { role, status, district, search };

  const requestKey = JSON.stringify([role, status, district, search, page, reloadKey]);
  const loading = settled?.key !== requestKey;
  const loadError = loading ? null : settled.error;

  useEffect(() => {
    const id = ++requestId.current;

    adminUsersApi
      .getUsers({ role, status, district, search }, page, PAGE_SIZE)
      .then((result) => {
        if (id !== requestId.current) return;
        setData(result);
        setSettled({ key: requestKey, error: null });
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setSettled({
          key: requestKey,
          error: err.response?.data?.message || 'Unable to load users. Please try again.',
        });
      });
    // requestKey already encodes every input below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const changeFilter = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await adminUsersApi.exportCsv(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      a.href = url;
      a.download = `agriflow-users-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(await blobErrorMessage(err, 'Unable to export users. Please try again.'));
    } finally {
      setExporting(false);
    }
  };

  const counts = data?.counts ?? { all: 0, farmer: 0, buyer: 0, agent: 0, admin: 0 };
  const kpis = data?.kpis;
  const items = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const firstRow = totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(page * PAGE_SIZE, totalItems);

  const renderAction = (u: AdminUserItem) => {
    if (u.id === currentUser?.userId) return <span className="text-sm text-[#637169]">You</span>;

    // Reset password, reset authenticator, unlock and sign-in history live in the Security panel
    const securityLink = (
      <button
        type="button"
        onClick={() => setSecurityTarget(u)}
        className={actionLinkClass}
        title="Reset password or authenticator, unlock sign-in, see sign-in history"
      >
        <KeyRound className="w-3.5 h-3.5" />
        Password &amp; security
      </button>
    );

    if (u.status === 'Suspended') {
      return (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setReactivateTarget(u)} className={actionLinkClass}>
            <RotateCcw className="w-3.5 h-3.5" />
            Reactivate
          </button>
          {securityLink}
        </div>
      );
    }

    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditTarget(u)} className={actionLinkClass}>
          <Pencil className="w-3.5 h-3.5" />
          Edit
        </button>
        {securityLink}
        {(u.role === 'Agent' || u.role === 'Admin') && (
          <button type="button" onClick={() => setRoleTarget(u)} className={actionLinkClass}>
            <ShieldCheck className="w-3.5 h-3.5" />
            Change role
          </button>
        )}
        {(u.status === 'Pending' || u.status === 'Rejected') &&
          (u.role === 'Buyer' ? (
            <Link to="/admin/verification/businesses" className={actionLinkClass}>
              <FileSearch className="w-3.5 h-3.5" />
              Review business
            </Link>
          ) : (
            <Link to="/admin/verification/farms" className={actionLinkClass}>
              <FileSearch className="w-3.5 h-3.5" />
              Review farm
            </Link>
          ))}
        <button type="button" onClick={() => setDeactivateTarget(u)} className={dangerLinkClass}>
          <UserX className="w-3.5 h-3.5" />
          Deactivate
        </button>
      </div>
    );
  };

  return (
    <AdminLayout breadcrumb={['Users & roles']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Users &amp; roles</h1>
            <p className="text-sm text-[#637169] mt-1">
              Create agent and admin accounts, change roles, and help users who can’t sign in.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Create user
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={Users}
          tone="bg-[#E3F1E7] text-[#1E6B45]"
          label="Total accounts"
          value={kpis?.totalAccounts ?? '—'}
          subtitle={`${counts.farmer} farmers · ${counts.buyer} buyers`}
        />
        <KpiCard
          icon={ShieldCheck}
          tone="bg-[#E4EDFB] text-[#2558A8]"
          label="Agents"
          value={kpis?.agents ?? '—'}
          subtitle={`In ${kpis?.agentDistricts ?? 0} district${kpis?.agentDistricts === 1 ? '' : 's'}`}
        />
        <KpiCard
          icon={UserPlus}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="New this month"
          value={kpis?.newThisMonth ?? '—'}
          subtitle={`${kpis?.newFarmersThisMonth ?? 0} farmers · ${kpis?.newBuyersThisMonth ?? 0} buyers`}
        />
        <KpiCard
          icon={ShieldCheck}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="Admins"
          value={kpis?.admins ?? '—'}
          subtitle="Full access"
        />
      </div>

      {/* Role pills */}
      <div className="mt-6 flex flex-wrap gap-2">
        {ROLE_PILLS.map((p) => (
          <FilterPill
            key={p.key}
            label={p.label}
            count={counts[p.countKey]}
            active={role === p.key}
            onClick={() => changeFilter(setRole)(p.key)}
          />
        ))}
      </div>

      {/* Search + filters */}
      <div className="mt-5 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, email, phone or organisation…"
            aria-label="Search users"
            className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
          />
        </div>
        <FilterSelect
          label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(v) => changeFilter(setStatus)(v as UserStatusFilter)}
        />
        <FilterSelect label="Region" value={district} options={REGION_OPTIONS} onChange={changeFilter(setDistrict)} />
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className={`${cardClass} mt-6 p-6`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Organisation / farm</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last active</th>
                <th className="px-4 py-3 rounded-r-[10px]">Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {items.map((u) => (
                <tr key={u.id} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone(u.id)}`}
                      >
                        {initials(u.fullName)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1B2B22] truncate">{u.fullName}</p>
                        <p className="text-xs text-[#637169] truncate">{u.email ?? u.phone ?? '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{u.role}</td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{u.organisation ?? '—'}</td>
                  <td className="px-4 py-4">
                    <StatusCell user={u} />
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{lastActiveLabel(u.lastLoginAt)}</td>
                  <td className="px-4 py-4">{renderAction(u)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading users…</div>}
          {!loading && data && items.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">No users match these filters.</div>
          )}
        </div>

        {/* Paging */}
        {totalItems > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#637169]">
            <span>
              Showing {firstRow}–{lastRow} of {totalItems}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="px-1">
                Page {page} of {Math.max(totalPages, 1)}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {showCreate && (
        <CreateUserModal
          onCreated={(result) => {
            showToast(`${result.user.role} account created for ${result.user.fullName}.`);
            reload();
          }}
          onClose={() => setShowCreate(false)}
        />
      )}

      {roleTarget && (
        <ChangeRoleModal
          user={roleTarget}
          onChanged={(result) => {
            setRoleTarget(null);
            showToast(result.message.replace('Role', `${result.user.fullName}'s role`));
            reload();
          }}
          onClose={() => setRoleTarget(null)}
        />
      )}

      {editTarget && (
        <EditUserModal
          user={editTarget}
          onSaved={(result) => {
            setEditTarget(null);
            showToast(result.message);
            reload();
          }}
          onClose={() => setEditTarget(null)}
        />
      )}

      {deactivateTarget && (
        <DeactivateUserModal
          user={deactivateTarget}
          onDeactivated={(result) => {
            setDeactivateTarget(null);
            showToast(result.message);
            reload();
          }}
          onClose={() => setDeactivateTarget(null)}
        />
      )}

      {securityTarget && (
        <UserSecurityModal
          user={securityTarget}
          onChanged={(message) => {
            showToast(message);
            reload();
          }}
          onClose={() => setSecurityTarget(null)}
        />
      )}

      {reactivateTarget && (
        <ConfirmApproveModal
          isOpen
          title={`Reactivate ${reactivateTarget.fullName}?`}
          description={
            'They can sign in again with their current password. If the account was deactivated after too many ' +
            'rejected verifications, they get a fresh set of attempts. The change is recorded in the audit log.'
          }
          confirmLabel="Reactivate account"
          onConfirm={async () => {
            const result = await adminUsersApi.reactivate(reactivateTarget.id);
            setReactivateTarget(null);
            showToast(result.message);
            reload();
          }}
          onClose={() => setReactivateTarget(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </AdminLayout>
  );
};
