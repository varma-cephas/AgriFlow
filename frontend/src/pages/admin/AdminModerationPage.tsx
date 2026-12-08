import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleCheck, EyeOff, Flag, Store } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { HideListingModal } from '../../components/admin/HideListingModal';
import { ReviewReportsModal } from '../../components/admin/ReviewReportsModal';
import { RatingReportsCard } from '../../components/admin/RatingReportsCard';
import { adminModerationApi, moderationError } from '../../api/adminModerationApi';
import type { ModerationListing, ModerationResponse, ModerationTab } from '../../types/moderation';

/*
 * Marketplace moderation   /admin/moderation
 * Review listings that buyers report. Hidden listings keep their orders and history.
 */

// ---------- helpers ----------

const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';
const thClass = 'px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

// The API sends UTC timestamps without a zone suffix.
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const shortDate = (iso: string) => toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const formatRwf = (n: number) => `RWF ${Math.round(n).toLocaleString('en-US')}`;

const CROP_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]',
  'bg-[#EFE9FB] text-[#6B46C1]',
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#FBE6E3] text-[#B3392F]',
];
const cropTone = (crop: string) => CROP_TONES[(crop.charCodeAt(0) || 0) % CROP_TONES.length];

const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Upcoming: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Available: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  SoldOut: { pill: 'bg-[#EEF1EF] text-[#637169]', dot: 'bg-[#637169]' },
  Hidden: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
};

const statusLabel = (status: string) => (status === 'SoldOut' ? 'Sold out' : status);

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone = STATUS_TONES[status] ?? STATUS_TONES.SoldOut;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
      {statusLabel(status)}
    </span>
  );
};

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
      {subtitle && <p className="text-xs text-[#637169] mt-1 truncate">{subtitle}</p>}
    </div>
  </div>
);

const TabPill: React.FC<{ label: string; count?: number; active: boolean; onClick: () => void }> = ({
  label,
  count,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition cursor-pointer border ${
      active ? 'bg-[#1E6B45] border-[#1E6B45] text-white' : 'bg-white border-[#DDE5DE] text-[#1B2B22] hover:bg-[#F5F8F5]'
    }`}
  >
    {label}
    {count !== undefined && (
      <span className={`text-xs font-medium ${active ? 'text-white/75' : 'text-[#637169]'}`}>{count}</span>
    )}
  </button>
);

const ListingCell: React.FC<{ listing: ModerationListing }> = ({ listing }) => (
  <div className="flex items-center gap-3 min-w-0">
    <div
      className={`w-9 h-9 rounded-[10px] flex items-center justify-center text-sm font-bold shrink-0 ${cropTone(listing.crop)}`}
    >
      {listing.crop.charAt(0).toUpperCase()}
    </div>
    <div className="min-w-0">
      <p className="text-sm font-semibold text-[#1B2B22] truncate">
        {listing.listingCode} · {listing.crop}
      </p>
      <p className="text-xs text-[#637169] truncate">
        {statusLabel(listing.status)} · {formatRwf(listing.pricePerUnit)} / {listing.unit}
      </p>
    </div>
  </div>
);

const reportedBy = (listing: ModerationListing) => {
  const businesses = new Set(listing.openReports.map((r) => r.reporterBusiness));
  return businesses.size === 1 ? `Reported by ${[...businesses][0]}` : `Reported by ${businesses.size} buyers`;
};

const EMPTY_TEXT: Record<ModerationTab, string> = {
  Reported: 'No reports waiting for review.',
  Hidden: 'No hidden listings.',
  All: 'No listings yet.',
};

type ModalState = { kind: 'hide' | 'review'; listing: ModerationListing } | null;

// ---------- page ----------

export const AdminModerationPage: React.FC = () => {
  const [tab, setTab] = useState<ModerationTab>('Reported');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  // Each result remembers which request it answers, so "loading" is derived instead of stored.
  const [result, setResult] = useState<{ key: string; data?: ModerationResponse; error?: string } | null>(null);
  const [lastData, setLastData] = useState<ModerationResponse | null>(null);
  const requestKey = `${tab}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const error = !loading ? (result?.error ?? null) : null;
  const data = lastData;
  const [modal, setModal] = useState<ModalState>(null);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 5000);
  }, []);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const key = `${tab}|${page}|${reloadKey}`;
    adminModerationApi
      .getModeration(tab, page, controller.signal)
      .then((res) => {
        // If the current page emptied out (e.g. last row hidden), step back a page.
        if (res.listings.length === 0 && page > 1 && res.totalPages < page) {
          setPage(Math.max(1, res.totalPages));
          return;
        }
        setLastData(res);
        setResult({ key, data: res });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setResult({ key, error: moderationError(err, 'Unable to load moderation data.') });
      });
    return () => controller.abort();
  }, [tab, page, reloadKey]);

  const changeTab = (next: ModerationTab) => {
    if (next === tab) return;
    setTab(next);
    setPage(1);
  };

  const kpis = data?.kpis;
  const counts = data?.counts;
  // Don't show the previous tab's rows under the new tab's columns.
  const rows = data && data.tab === tab ? data.listings : [];

  return (
    <AdminLayout breadcrumb={['Moderation']} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex items-start gap-4">
        <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
          <Flag className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Marketplace moderation</h1>
          <p className="text-sm text-[#637169] mt-1">
            Review listings that buyers report. Hidden listings keep their orders and history.
          </p>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={Store}
          tone="bg-[#E3F1E7] text-[#1E6B45]"
          label="Live listings"
          value={kpis?.liveListings ?? '—'}
          subtitle="Upcoming + available"
        />
        <KpiCard
          icon={Flag}
          tone="bg-[#FBE6E3] text-[#B3392F]"
          label="Reported"
          value={kpis?.openReports ?? '—'}
          subtitle="Waiting for review"
        />
        <KpiCard
          icon={EyeOff}
          tone="bg-[#FFF3D6] text-[#9A6B12]"
          label="Hidden this month"
          value={kpis?.hiddenThisMonth ?? '—'}
          subtitle="Listings hidden"
        />
        <KpiCard
          icon={CircleCheck}
          tone="bg-[#EFE9FB] text-[#6B46C1]"
          label="Resolved"
          value={kpis?.resolvedThisMonth ?? '—'}
          subtitle="This month"
        />
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        <TabPill label="Reported" count={counts?.reported} active={tab === 'Reported'} onClick={() => changeTab('Reported')} />
        <TabPill label="Hidden" count={counts?.hidden} active={tab === 'Hidden'} onClick={() => changeTab('Hidden')} />
        <TabPill label="All listings" count={counts?.all} active={tab === 'All'} onClick={() => changeTab('All')} />
      </div>

      {/* Table */}
      <div className={`${cardClass} mt-6 p-6`}>
        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">
            <span>{error}</span>
            <button type="button" onClick={reload} className="font-semibold hover:underline cursor-pointer">
              Try again
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-[#EEF3EF]">
                <tr>
                  <th className={`${thClass} rounded-l-[10px]`}>Listing</th>
                  <th className={thClass}>Farm</th>
                  {tab === 'Reported' && (
                    <>
                      <th className={thClass}>Report</th>
                      <th className={thClass}>Reported</th>
                    </>
                  )}
                  {tab === 'Hidden' && (
                    <>
                      <th className={thClass}>Hidden by</th>
                      <th className={thClass}>Reason</th>
                    </>
                  )}
                  {tab === 'All' && (
                    <>
                      <th className={thClass}>Status</th>
                      <th className={thClass}>Open reports</th>
                    </>
                  )}
                  <th className={`${thClass} rounded-r-[10px]`}>{tab === 'Hidden' ? '' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#637169]">
                      Loading listings...
                    </td>
                  </tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#637169]">
                      {EMPTY_TEXT[tab]}
                    </td>
                  </tr>
                )}
                {rows.map((l) => {
                  const latest = l.openReports[0];
                  return (
                    <tr
                      key={l.id}
                      className={`border-b border-[#DDE5DE] last:border-b-0 align-middle ${loading ? 'opacity-60' : ''}`}
                    >
                      <td className="px-4 py-4 max-w-[260px]">
                        <ListingCell listing={l} />
                      </td>
                      <td className="px-4 py-4 text-sm text-[#1B2B22]">{l.farmName}</td>

                      {tab === 'Reported' && (
                        <>
                          <td className="px-4 py-4 max-w-[320px]">
                            {latest ? (
                              <>
                                <p className="text-sm font-semibold text-[#1B2B22] truncate" title={latest.reason}>
                                  {latest.reason}
                                </p>
                                <p className="text-xs text-[#637169] truncate">
                                  {reportedBy(l)}
                                  {l.openReports.length > 1 && ` · ${l.openReports.length} reports`}
                                </p>
                              </>
                            ) : (
                              <span className="text-sm text-[#637169]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                            {latest ? shortDate(latest.reportedAt) : '—'}
                          </td>
                        </>
                      )}

                      {tab === 'Hidden' && (
                        <>
                          <td className="px-4 py-4 text-sm text-[#1B2B22]">{l.hiddenBy ?? '—'}</td>
                          <td className="px-4 py-4 max-w-[360px]">
                            <p className="text-sm text-[#1B2B22] line-clamp-2" title={l.hiddenReason ?? undefined}>
                              {l.hiddenReason ?? '—'}
                            </p>
                          </td>
                        </>
                      )}

                      {tab === 'All' && (
                        <>
                          <td className="px-4 py-4">
                            <StatusPill status={l.status} />
                          </td>
                          <td className="px-4 py-4 text-sm text-[#1B2B22]">{l.openReports.length || '—'}</td>
                        </>
                      )}

                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          {l.openReports.length > 0 && l.status !== 'Hidden' && (
                            <button
                              type="button"
                              onClick={() => setModal({ kind: 'review', listing: l })}
                              className="text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer"
                            >
                              Review
                            </button>
                          )}
                          {l.status !== 'Hidden' && (
                            <button
                              type="button"
                              onClick={() => setModal({ kind: 'hide', listing: l })}
                              className="text-sm font-semibold text-[#B3392F] hover:underline cursor-pointer"
                            >
                              Hide listing
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && data.totalPages > 1 && !error && (
          <div className="mt-4 flex items-center justify-between text-sm text-[#637169]">
            <span>
              Page {data.page} of {data.totalPages} · {data.totalCount} listings
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={loading || data.page <= 1}
                aria-label="Previous page"
                className="w-9 h-9 rounded-[10px] border border-[#DDE5DE] bg-white flex items-center justify-center hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={loading || data.page >= data.totalPages}
                aria-label="Next page"
                className="w-9 h-9 rounded-[10px] border border-[#DDE5DE] bg-white flex items-center justify-center hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <RatingReportsCard onDone={showToast} />

      {modal?.kind === 'hide' && (
        <HideListingModal
          listing={modal.listing}
          onClose={() => setModal(null)}
          onHidden={(result) => {
            setModal(null);
            showToast(
              result.reportsClosed > 0
                ? `${result.listingCode} hidden. ${result.reportsClosed} report${result.reportsClosed === 1 ? '' : 's'} closed.`
                : `${result.listingCode} hidden from the marketplace.`
            );
            reload();
          }}
        />
      )}

      {modal?.kind === 'review' && (
        <ReviewReportsModal
          listing={modal.listing}
          onClose={() => setModal(null)}
          onHideInstead={() => setModal({ kind: 'hide', listing: modal.listing })}
          onKept={(remaining) => {
            showToast(
              remaining === 0
                ? `${modal.listing.listingCode} kept. All reports reviewed.`
                : `Report reviewed. ${modal.listing.listingCode} stays live.`
            );
            reload();
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-[#123B28] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </AdminLayout>
  );
};
