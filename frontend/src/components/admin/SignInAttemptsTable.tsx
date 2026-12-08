import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { adminAuditLogApi } from '../../api/adminAuditLogApi';
import type { SignInAttemptPage } from '../../types/admin';
import { OUTCOME_FILTERS, OutcomeBadge, formatWhen } from './securityLabels';

// Every sign-in attempt, also for emails with no account (audit log page, "Sign-in attempts" tab)

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

interface SignInAttemptsTableProps {
  initialSearch?: string;
}

export const SignInAttemptsTable: React.FC<SignInAttemptsTableProps> = ({ initialSearch = '' }) => {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [outcome, setOutcome] = useState(initialSearch ? 'Failed' : '');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SignInAttemptPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    adminAuditLogApi
      .getSignIns({ outcome, search, page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (id !== requestId.current) return;
        setData(res);
        setError(null);
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setError(err?.response?.data?.message || 'Unable to load sign-in attempts.');
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [outcome, search, page]);

  const items = data?.items ?? [];
  const total = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mt-6">
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search email or IP address…"
            aria-label="Search sign-in attempts"
            className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
          />
        </div>
        <div className="relative">
          <select
            aria-label="Result"
            value={outcome}
            onChange={(e) => {
              setOutcome(e.target.value);
              setPage(1);
            }}
            className="appearance-none rounded-[10px] border border-[#DDE5DE] bg-white pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
          >
            {OUTCOME_FILTERS.map((o) => (
              <option key={o.value} value={o.value}>
                Result: {o.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {error && <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

      <div className="mt-6 rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)] p-6">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="bg-[#F5F8F5] text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
                <th className="px-4 py-3 rounded-l-[10px]">Time</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">IP address</th>
                <th className="px-4 py-3 text-right rounded-r-[10px]">Result</th>
              </tr>
            </thead>
            <tbody className={loading && data ? 'opacity-60 transition-opacity' : undefined}>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-[#DDE5DE] last:border-b-0">
                  <td className="px-4 py-3.5 text-sm text-[#637169] whitespace-nowrap">{formatWhen(a.at)}</td>
                  <td className="px-4 py-3.5 text-sm text-[#1B2B22] break-all">{a.email}</td>
                  <td className="px-4 py-3.5 text-sm">
                    {a.userName ? (
                      <>
                        <span className="text-[#1B2B22]">{a.userName}</span>
                        <span className="ml-1.5 text-xs text-[#637169]">{a.userRole}</span>
                      </>
                    ) : (
                      <span className="text-[#637169]">No account</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#637169]">{a.ipAddress ?? '—'}</td>
                  <td className="px-4 py-3.5 text-right">
                    <OutcomeBadge outcome={a.outcome} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && !data && <div className="py-14 text-center text-sm text-[#637169]">Loading sign-in attempts…</div>}
          {!loading && data && items.length === 0 && (
            <div className="py-14 text-center text-sm text-[#637169]">No sign-in attempts match these filters.</div>
          )}
        </div>

        {total > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#637169]">
            <span>{total.toLocaleString()} attempts</span>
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
                Page {page} of {totalPages}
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
    </div>
  );
};
