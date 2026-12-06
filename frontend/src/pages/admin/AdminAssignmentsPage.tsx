import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Link as LinkIcon, Plus, Search, TriangleAlert, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { AssignFarmersModal } from '../../components/admin/AssignFarmersModal';
import { adminAssignmentsApi } from '../../api/adminAssignmentsApi';
import { RWANDA_DISTRICTS } from '../../data/rwandaDistricts';
import type { AgentAssignments, AssignmentsOverview } from '../../types/admin';

/*
 * D4 · Agent assignments   /admin/assignments
 * D4.1 · Pop-up · Assign farmers (AssignFarmersModal)
 * Colours from Foundations.png (same tokens as Users & roles).
 * Search and district filtering run on the overview data in the browser.
 */

const MAX_NAMES_IN_CELL = 5;

// ---------- Small helpers ----------

const AVATAR_TONES = [
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#EFE9FB] text-[#6B46C1]',
  'bg-[#FFF3D6] text-[#9A6B12]',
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
  const diffDays = Math.floor(
    (startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// "A, B and C" – long lists end with "and N more"
function joinNames(names: string[], max: number): string {
  if (names.length === 0) return '';
  if (names.length > max) return `${names.slice(0, max - 1).join(', ')} and ${names.length - (max - 1)} more`;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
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
      {subtitle && <p className="text-xs text-[#637169] mt-1 truncate" title={subtitle}>{subtitle}</p>}
    </div>
  </div>
);

const actionLinkClass =
  'text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline cursor-pointer whitespace-nowrap';

const DISTRICT_OPTIONS = [{ value: '', label: 'All' }, ...RWANDA_DISTRICTS.map((d) => ({ value: d, label: d }))];

// ---------- Page ----------

export const AdminAssignmentsPage: React.FC = () => {
  const [data, setData] = useState<AssignmentsOverview | null>(null);
  // Key of the last finished request; "loading" is derived instead of set inside the effect.
  const [settled, setSettled] = useState<{ key: number; error: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState('');
  const [district, setDistrict] = useState('');

  // undefined = closed · null = opened from the header (choose agent) · agent = opened from a row
  const [modalAgent, setModalAgent] = useState<AgentAssignments | null | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);

  const requestId = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loading = settled?.key !== reloadKey;
  const loadError = loading ? null : settled.error;

  useEffect(() => {
    const id = ++requestId.current;
    adminAssignmentsApi
      .getOverview()
      .then((result) => {
        if (id !== requestId.current) return;
        setData(result);
        setSettled({ key: reloadKey, error: null });
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setSettled({
          key: reloadKey,
          error: err.response?.data?.message || 'Unable to load agent assignments. Please try again.',
        });
      });
  }, [reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  const kpis = data?.kpis;
  const agents = data?.agents ?? [];
  const unassigned = data?.unassignedFarmers ?? [];

  const totalFarmers = (kpis?.assignedFarmers ?? 0) + (kpis?.farmersWithoutAgent ?? 0);
  const agentDistricts = new Set(
    agents.filter((a) => a.isActive && a.district).map((a) => a.district!.toLowerCase())
  ).size;

  // Search matches the agent (name, email, phone) or any of their farmers (name, farm)
  const term = search.trim().toLowerCase();
  const visibleAgents = agents.filter((a) => {
    if (district && a.district?.toLowerCase() !== district.toLowerCase()) return false;
    if (!term) return true;
    return (
      [a.fullName, a.email ?? '', a.phone ?? ''].some((v) => v.toLowerCase().includes(term)) ||
      a.farmers.some((f) => f.fullName.toLowerCase().includes(term) || f.farmName.toLowerCase().includes(term))
    );
  });

  const bannerNames = joinNames(
    unassigned.map((f) => `${f.fullName} (${f.district})`),
    4
  );

  // Modal keeps its own copy of the agent; look it up again so it sees fresh data after a refresh
  const modalAgentFresh =
    modalAgent === undefined || modalAgent === null
      ? modalAgent
      : (agents.find((a) => a.id === modalAgent.id) ?? modalAgent);

  return (
    <AdminLayout breadcrumb={['Agent assignments']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <LinkIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Agent assignments</h1>
            <p className="text-sm text-[#637169] mt-1">
              Agents can only act for the farmers assigned to them. Assign by area.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalAgent(null)}
          disabled={!data}
          className="inline-flex items-center gap-2 rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] disabled:opacity-60 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Assign farmers
        </button>
      </div>

      {/* KPI cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={LinkIcon}
          tone="bg-[#E3F1E7] text-[#1E6B45]"
          label="Assigned farmers"
          value={kpis?.assignedFarmers ?? '—'}
          subtitle={kpis ? `Of ${plural(totalFarmers, 'farmer')}` : undefined}
        />
        <KpiCard
          icon={TriangleAlert}
          tone="bg-[#FFF3D6] text-[#9A6B12]"
          label="Without an agent"
          value={kpis?.farmersWithoutAgent ?? '—'}
          subtitle={
            kpis
              ? unassigned.length > 0
                ? unassigned.map((f) => f.fullName).join(' · ')
                : 'Every farmer has an agent'
              : undefined
          }
        />
        <KpiCard
          icon={Users}
          tone="bg-[#E4EDFB] text-[#2558A8]"
          label="Active agents"
          value={kpis?.activeAgents ?? '—'}
          subtitle={kpis ? `In ${plural(agentDistricts, 'district')}` : undefined}
        />
        <KpiCard
          icon={Users}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="Farmers per agent"
          value={kpis ? kpis.avgFarmersPerAgent.toFixed(1) : '—'}
          subtitle="On average"
        />
      </div>

      {/* Farmers without an agent */}
      {unassigned.length > 0 && (
        <div className="mt-6 rounded-2xl border border-[#F1DDA6] bg-[#FFF3D6] px-5 py-4 flex items-start gap-3">
          <TriangleAlert className="w-5 h-5 text-[#9A6B12] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#1B2B22]">
              {unassigned.length === 1 ? '1 farmer has no agent' : `${unassigned.length} farmers have no agent`}
            </p>
            <p className="mt-1 text-xs text-[#5C4A1E] leading-relaxed">
              {bannerNames} {unassigned.length === 1 ? 'has' : 'have'} no agent yet. Assign them so they get help
              recording harvests.
            </p>
          </div>
        </div>
      )}

      {/* Search + district */}
      <div className="mt-6 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agent or farmer…"
            aria-label="Search agent or farmer"
            className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
          />
        </div>
        <div className="relative">
          <select
            aria-label="District"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="appearance-none rounded-[10px] border border-[#DDE5DE] bg-white pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
          >
            {DISTRICT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                District: {o.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={reload} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Agents table */}
      <div className={`${cardClass} mt-6 p-6`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Agent</th>
                <th className="px-4 py-3">District</th>
                <th className="px-4 py-3">Assigned farmers</th>
                <th className="px-4 py-3">Last active</th>
                <th className="px-4 py-3 rounded-r-[10px]">Action</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {visibleAgents.map((a) => (
                <tr key={a.id} className="border-b border-[#DDE5DE] last:border-b-0 align-middle">
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone(a.id)}`}
                      >
                        {initials(a.fullName)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1B2B22] truncate">{a.fullName}</p>
                        <p className="text-xs text-[#637169] break-all">{a.email ?? a.phone ?? '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{a.district ?? '—'}</td>
                  <td className="px-4 py-4 max-w-[340px]">
                    <p className="text-sm font-semibold text-[#1B2B22] flex items-center gap-2">
                      {plural(a.farmerCount, 'farmer')}
                      {!a.isActive && (
                        <span className="rounded-full bg-[#EEF1EF] px-2 py-0.5 text-[11px] font-semibold text-[#637169]">
                          Suspended
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-[#637169] leading-snug">
                      {a.farmerCount === 0
                        ? 'No farmers yet'
                        : joinNames(
                            a.farmers.map((f) => f.fullName),
                            MAX_NAMES_IN_CELL
                          )}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-sm text-[#1B2B22]">{lastActiveLabel(a.lastLoginAt)}</td>
                  <td className="px-4 py-4">
                    {a.farmerCount === 0 && !a.isActive ? (
                      <span className="text-sm text-[#637169]">—</span>
                    ) : (
                      <button type="button" onClick={() => setModalAgent(a)} className={actionLinkClass}>
                        {a.farmerCount === 0 ? 'Assign farmers' : 'Manage farmers'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading agents…</div>}
          {!loading && data && agents.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">
              No agents yet.{' '}
              <Link to="/admin/users" className={actionLinkClass}>
                Create one under Users &amp; roles
              </Link>
              .
            </div>
          )}
          {!loading && data && agents.length > 0 && visibleAgents.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">No agents match these filters.</div>
          )}
        </div>
      </div>

      {data && modalAgentFresh !== undefined && (
        <AssignFarmersModal
          overview={data}
          agent={modalAgentFresh}
          onSaved={(summary) => {
            setModalAgent(undefined);
            showToast(summary);
            reload();
          }}
          onRefresh={reload}
          onClose={() => setModalAgent(undefined)}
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
