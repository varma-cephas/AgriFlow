import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Lock,
  Search,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  adminAuditLogApi,
  type AdminAuditLogItem,
  type AdminAuditLogParams,
} from '../../api/adminAuditLogApi';
import { downloadExport, exportErrorMessage } from '../../api/exportApi';
import { SecurityAlertsPanel } from '../../components/admin/SecurityAlertsPanel';
import { SignInAttemptsTable } from '../../components/admin/SignInAttemptsTable';
import { SeverityBadge } from '../../components/admin/securityLabels';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

const ENTITY_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'AppUser', label: 'Users' },
  { value: 'FarmerProfile', label: 'Farms' },
  { value: 'BuyerBusiness', label: 'Businesses' },
  { value: 'SeedStock', label: 'Seed stock' },
  { value: 'PlantingBatch', label: 'Planting batches' },
  { value: 'Listing', label: 'Listings' },
  { value: 'Order', label: 'Orders' },
  { value: 'Dispute', label: 'Disputes' },
];

const ROLE_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Farmer', label: 'Farmer' },
  { value: 'Buyer', label: 'Buyer' },
  { value: 'Agent', label: 'Agent' },
  { value: 'Admin', label: 'Admin' },
];

const RESULT_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Success', label: 'Success' },
  { value: 'Blocked', label: 'Blocked' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Alerts', label: 'Warning + Critical' },
  { value: 'Critical', label: 'Critical' },
  { value: 'Warning', label: 'Warning' },
  { value: 'Info', label: 'Info' },
];

type Tab = 'activity' | 'signins';

const AVATAR_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#EFE9FB] text-[#6B46C1]',
];

function avatarTone(id: number): string {
  return AVATAR_TONES[Math.abs(id) % AVATAR_TONES.length];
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

function formatTimestamp(iso: string): string {
  const date = toDate(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfDate) / 86_400_000);
  const timePart = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  if (diffDays === 0) return `Today, ${timePart}`;
  if (diffDays === 1) return `Yesterday, ${timePart}`;

  const datePart = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
  return `${datePart}, ${timePart}`;
}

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

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';

export const AdminAuditLogsPage: React.FC = () => {
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<AdminAuditLogParams>({
    search: '',
    entity: '',
    role: '',
    result: '',
    severity: '',
    from: '',
    to: '',
    page: 1,
    pageSize: PAGE_SIZE,
  });

  const [tab, setTab] = useState<Tab>('activity');
  // Changing the key remounts the sign-in table with a new search (from an alert's "See attempts")
  const [signInSearch, setSignInSearch] = useState({ key: 0, value: '' });

  const [items, setItems] = useState<AdminAuditLogItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const requestId = useRef(0);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput ? prev : { ...prev, search: searchInput, page: 1 }
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);

    adminAuditLogApi
      .getAuditLogs(filters)
      .then((res) => {
        if (id !== requestId.current) return;
        setItems(res.items);
        setTotalCount(res.totalCount);
        setHasLoadedOnce(true);
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setError(err?.response?.data?.message || 'Unable to load system audit logs. Please try again.');
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [filters, reloadKey]);

  const updateFilter = <K extends keyof AdminAuditLogParams>(
    key: K,
    value: AdminAuditLogParams[K]
  ) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: key === 'page' ? (value as number) : 1,
    }));
  };

  const hasActiveFilters = Boolean(
    searchInput ||
      filters.entity ||
      filters.role ||
      filters.result ||
      filters.severity ||
      filters.from ||
      filters.to
  );

  const resetFilters = () => {
    setSearchInput('');
    setFilters({
      search: '',
      entity: '',
      role: '',
      result: '',
      severity: '',
      from: '',
      to: '',
      page: 1,
      pageSize: PAGE_SIZE,
    });
  };

  const showSignIns = (search: string) => {
    setSignInSearch((prev) => ({ key: prev.key + 1, value: search }));
    setTab('signins');
  };

  const showAlertsOnly = () => {
    setTab('activity');
    updateFilter('severity', 'Alerts');
  };

  // Server builds the CSV of every row matching the filters (not just this page)
  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await downloadExport('admin/audit-log', {
        search: filters.search,
        entity: filters.entity,
        role: filters.role,
        result: filters.result,
        severity: filters.severity,
        from: filters.from,
        to: filters.to,
      });
    } catch (err) {
      showToast(await exportErrorMessage(err, 'Unable to export the audit log. Please try again.'));
    } finally {
      setExporting(false);
    }
  };

  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const firstRow = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, totalCount);

  return (
    <AdminLayout
      breadcrumb={['Audit log']}
      onComingSoon={(label) => showToast(`${label} is coming soon.`)}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Audit log</h1>
            <p className="text-sm text-[#637169] mt-1">
              Every important action and sign-in attempt — who, when, from where, and how serious. Read-only.
            </p>
          </div>
        </div>

        {tab === 'activity' && (
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={items.length === 0 || loading || exporting}
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        )}
      </div>

      <SecurityAlertsPanel onShowSignIns={showSignIns} onShowAlertsOnly={showAlertsOnly} />

      {/* Tabs */}
      <div className="mt-8 flex gap-1 border-b border-[#DDE5DE]" role="tablist">
        {(
          [
            ['activity', 'Activity'],
            ['signins', 'Sign-in attempts'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold cursor-pointer ${
              tab === key
                ? 'border-[#1E6B45] text-[#1E6B45]'
                : 'border-transparent text-[#637169] hover:text-[#1B2B22]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'signins' ? (
        <SignInAttemptsTable key={signInSearch.key} initialSearch={signInSearch.value} />
      ) : (
      <>
      {/* Search + Filters */}
      <div className="mt-6 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search user, farm, record, action or IP…"
              aria-label="Search audit log"
              className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <FilterSelect
              label="Role"
              value={filters.role ?? ''}
              options={ROLE_OPTIONS}
              onChange={(v) => updateFilter('role', v)}
            />
            <FilterSelect
              label="Entity"
              value={filters.entity ?? ''}
              options={ENTITY_OPTIONS}
              onChange={(v) => updateFilter('entity', v)}
            />
            <FilterSelect
              label="Result"
              value={filters.result ?? ''}
              options={RESULT_OPTIONS}
              onChange={(v) => updateFilter('result', v)}
            />
            <FilterSelect
              label="Level"
              value={filters.severity ?? ''}
              options={SEVERITY_OPTIONS}
              onChange={(v) => updateFilter('severity', v)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-1.5 text-sm">
              <span className="text-xs font-medium text-[#637169]">From</span>
              <input
                type="date"
                aria-label="From date"
                value={filters.from ?? ''}
                onChange={(e) => updateFilter('from', e.target.value)}
                className="text-sm text-[#1B2B22] focus:outline-none cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-1.5 text-sm">
              <span className="text-xs font-medium text-[#637169]">To</span>
              <input
                type="date"
                aria-label="To date"
                value={filters.to ?? ''}
                onChange={(e) => updateFilter('to', e.target.value)}
                className="text-sm text-[#1B2B22] focus:outline-none cursor-pointer"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline px-2 py-1.5 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>

          <span className="text-xs font-medium text-[#637169]">
            {totalCount.toLocaleString()} {totalCount === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table Card */}
      <div className={`${cardClass} mt-6 p-6`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Time</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Done by</th>
                <th className="px-4 py-3">On behalf of</th>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3 text-right rounded-r-[10px]">Result</th>
              </tr>
            </thead>
            <tbody className={loading && hasLoadedOnce ? 'opacity-60 transition-opacity' : undefined}>
              {items.map((item) => {
                const isSuccess = item.result === 'Success';

                return (
                  <tr
                    key={item.id}
                    className={`border-b border-[#DDE5DE] last:border-b-0 align-middle hover:bg-[#F5F8F5]/60 transition-colors ${
                      item.severity === 'Critical' ? 'bg-[#FDF5F4]' : ''
                    }`}
                  >
                    <td
                      className="px-4 py-4 text-sm text-[#637169] whitespace-nowrap"
                      title={toDate(item.at).toISOString()}
                    >
                      {formatTimestamp(item.at)}
                      {item.ipAddress && (
                        <p className="mt-0.5 font-mono text-[11px] text-[#9AA79F]">{item.ipAddress}</p>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <SeverityBadge severity={item.severity} />
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone(item.actorUserId)}`}
                        >
                          {initials(item.actorName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1B2B22] truncate">
                            {item.actorName}
                          </p>
                          <p className="text-xs text-[#637169]">{item.actorRole}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4 text-sm">
                      {item.onBehalfOfFarmName ? (
                        <span className="inline-flex items-center rounded-full bg-[#FFF3D6] px-2.5 py-1 text-xs font-semibold text-[#9A6B12]">
                          {item.onBehalfOfFarmName}
                        </span>
                      ) : (
                        <span className="text-[#637169]">—</span>
                      )}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className="text-sm font-medium text-[#1B2B22]">{item.entity}</span>
                      {item.entityId && (
                        <span className="ml-1.5 text-xs font-mono text-[#637169]">
                          #{item.entityId}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <p className="text-sm font-semibold text-[#1B2B22]">{item.action}</p>
                      {item.summary && (
                        <p className="text-xs text-[#637169] mt-0.5 leading-snug">{item.summary}</p>
                      )}
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      {isSuccess ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E3F1E7] px-2.5 py-1 text-xs font-semibold text-[#1E6B45]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E6B45]" />
                          {item.result}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBE6E3] px-2.5 py-1 text-xs font-semibold text-[#B3392F]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#B3392F]" />
                          {item.result}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {loading && !hasLoadedOnce && (
            <div className="py-14 text-center text-sm text-[#637169]">Loading audit log…</div>
          )}

          {!loading && hasLoadedOnce && items.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">
              No audit log entries match these filters.
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalCount > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#637169]">
            <span>
              Showing {firstRow}–{lastRow} of {totalCount}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateFilter('page', Math.max(1, page - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="px-1">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => updateFilter('page', page + 1)}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 rounded-[10px] border border-[#DDE5DE] bg-white px-3 py-2 font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      </>
      )}

      {/* Immutability Notice */}
      <div className="mt-6 rounded-2xl bg-[#E4EDFB]/75 border border-[#C6D8F5] px-4 py-3.5 flex items-start gap-3">
        <Lock className="w-4 h-4 text-[#2558A8] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-[#1B2B22]">
            The audit log can&apos;t be edited or deleted
          </p>
          <p className="text-xs text-[#637169] mt-0.5">
            Agent actions always record both the agent and the farmer they acted for. Levels: Critical for changes to
            admin power and admins resetting someone’s sign-in, Warning for blocked actions, locks, exports and
            deactivations, Info for everything else.
          </p>
        </div>
      </div>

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