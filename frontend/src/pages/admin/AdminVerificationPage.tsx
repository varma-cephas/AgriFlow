import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Info,
  ShieldCheck,
  Sprout,
  Store,
  TriangleAlert,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FarmVisitHistoryItem } from '../../types/admin';
import { DOCUMENT_TYPE_LABELS, type VerificationDocument, type VerificationDocumentType } from '../../types/verificationDocuments';
import { openVerificationDocument } from '../../api/verificationDocumentsApi';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { ConfirmApproveModal } from '../../components/admin/ConfirmApproveModal';
import { RejectModal } from '../../components/admin/RejectModal';
import { AskAgentVisitModal } from '../../components/admin/AskAgentVisitModal';
import { adminVerificationApi } from '../../api/adminVerificationApi';
import type {
  BusinessVerificationItem,
  BusinessVerificationListResponse,
  BusinessVerificationStatus,
  FarmVerificationItem,
  FarmVerificationListResponse,
  FarmVerificationStatus,
} from '../../types/admin';

/*
 * D2 · Verification – Businesses   /admin/verification/businesses
 * D2b · Verification – Farms       /admin/verification/farms
 * Colours from Foundations.png.
 */

type Tab = 'businesses' | 'farms';
type ModalKind = 'approve' | 'reject' | 'visit' | null;

// ---------- Small helpers ----------

const AVATAR_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]', // warning
  'bg-[#E4EDFB] text-[#2558A8]', // info
  'bg-[#E3F1E7] text-[#1E6B45]', // success
  'bg-[#EFE9FB] text-[#6B46C1]', // accent
];

function avatarTone(id: number): string {
  return AVATAR_TONES[id % AVATAR_TONES.length];
}

function initials(name: string, max = 2): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (max === 1 || parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function daysAgo(iso: string): number {
  const ms = Date.now() - new Date(iso.endsWith('Z') ? iso : `${iso}Z`).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

function shortDate(iso: string): string {
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

// For DateOnly values such as "2026-12-10"
function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const VISIT_STATUS: Record<FarmVisitHistoryItem['status'], { label: string; pill: string; noteLabel: string }> = {
  Requested: { label: 'Waiting for visit', pill: 'bg-[#FFF3D6] text-[#9A6B12]', noteLabel: 'Admin note' },
  Done: { label: 'Verified by agent', pill: 'bg-[#E3F1E7] text-[#1E6B45]', noteLabel: 'Findings' },
  Cancelled: { label: "Couldn't verify", pill: 'bg-[#FBE6E3] text-[#B3392F]', noteLabel: 'Reason' },
};

// Agent visits for one farm, newest first
const VisitHistory: React.FC<{ visits: FarmVisitHistoryItem[] }> = ({ visits }) =>
  visits.length === 0 ? null : (
    <>
      <p className="mt-5 mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#1E6B45]">Agent visits</p>
      <ul className="space-y-2.5">
        {visits.map((v) => {
          const tone = VISIT_STATUS[v.status] ?? VISIT_STATUS.Requested;
          const note = v.status === 'Cancelled' ? v.note?.replace(/^Couldn't verify:\s*/, '') : v.note;
          return (
            <li key={v.id} className="rounded-xl border border-[#DDE5DE] px-3.5 py-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-[#1B2B22]">{v.agentName}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone.pill}`}>{tone.label}</span>
              </div>
              <p className="mt-1 text-xs text-[#637169]">
                Asked {shortDate(v.requestedAt)} · visit by {shortDay(v.visitBy)}
                {v.completedAt && ` · done ${shortDate(v.completedAt)}`}
              </p>
              {note && (
                <p className="mt-1.5 text-xs text-[#1B2B22] leading-relaxed">
                  <span className="font-semibold">{tone.noteLabel}:</span> {note}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );

// Uploaded documents; each expected type shows as missing until the applicant uploads it
const DocumentList: React.FC<{
  documents: VerificationDocument[];
  expected: VerificationDocumentType[];
  onError: (message: string) => void;
}> = ({ documents, expected, onError }) => (
  <>
    <p className="mt-5 mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#1E6B45]">Documents</p>
    <ul className="space-y-2">
      {expected.map((type) => {
        const doc = documents.find((d) => d.type === type);
        return (
          <li
            key={type}
            className="flex items-center justify-between gap-3 rounded-xl border border-[#DDE5DE] px-3.5 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <p className="font-semibold text-[#1B2B22]">{DOCUMENT_TYPE_LABELS[type]}</p>
              <p className="text-xs text-[#637169] truncate">
                {doc ? `${doc.fileName} · uploaded ${shortDate(doc.uploadedAt)}` : 'Not uploaded'}
              </p>
            </div>
            {doc ? (
              <button
                type="button"
                onClick={() => openVerificationDocument(doc.id).catch(() => onError('Unable to open the document.'))}
                className="shrink-0 text-sm font-semibold text-[#1E6B45] hover:underline cursor-pointer"
              >
                Open
              </button>
            ) : (
              <span className="shrink-0 rounded-full bg-[#FFF3D6] px-2.5 py-0.5 text-xs font-semibold text-[#9A6B12]">Missing</span>
            )}
          </li>
        );
      })}
    </ul>
  </>
);

// Approval needs every expected document (the API refuses otherwise)
function missingDocuments(documents: VerificationDocument[], expected: VerificationDocumentType[]): string[] {
  return expected.filter((type) => !documents.some((d) => d.type === type)).map((type) => DOCUMENT_TYPE_LABELS[type]);
}

const MissingDocumentsNote: React.FC<{ missing: string[]; who: string }> = ({ missing, who }) =>
  missing.length === 0 ? null : (
    <p className="mt-3 rounded-xl bg-[#FFF3D6] px-3.5 py-2.5 text-xs text-[#9A6B12] leading-relaxed">
      Can&apos;t approve until {who} uploads: {missing.join(' and ')}. They can upload it from their pending page; the request stays open until then.
    </p>
  );

function ageLabel(iso: string): string {
  const d = daysAgo(iso);
  if (d === 0) return 'today';
  return d === 1 ? '1 day' : `${d} days`;
}

function oldestLabel(dates: string[]): string | undefined {
  if (dates.length === 0) return undefined;
  const oldest = Math.max(...dates.map(daysAgo));
  if (oldest === 0) return 'Oldest: today';
  return `Oldest: ${oldest === 1 ? '1 day' : `${oldest} days`}`;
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

interface CheckRowProps {
  ok: boolean;
  text: string;
  tone?: 'warning' | 'danger' | 'info';
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

const CheckRow: React.FC<CheckRowProps> = ({ ok, text, tone = 'warning' }) => {
  if (ok) {
    return (
      <li className="flex items-center gap-2.5 text-sm text-[#1B2B22]">
        <CircleCheck className="w-[18px] h-[18px] text-[#1E6B45] shrink-0" />
        {text}
      </li>
    );
  }
  const Icon = tone === 'info' ? Info : tone === 'danger' ? CircleX : TriangleAlert;
  const color = tone === 'info' ? 'text-[#2558A8]' : tone === 'danger' ? 'text-[#B3392F]' : 'text-[#9A6B12]';
  return (
    <li className="flex items-center gap-2.5 text-sm text-[#1B2B22]">
      <Icon className={`w-[18px] h-[18px] shrink-0 ${color}`} />
      {text}
    </li>
  );
};

const DetailRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex items-start justify-between gap-4 py-3.5 border-b border-[#DDE5DE]">
    <span className="text-sm text-[#637169] shrink-0">{label}</span>
    <span className="text-sm font-semibold text-[#1B2B22] text-right break-words min-w-0">{value}</span>
  </div>
);

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone =
    status === 'Verified'
      ? 'bg-[#E3F1E7] text-[#1E6B45]'
      : status === 'Rejected'
        ? 'bg-[#FBE6E3] text-[#B3392F]'
        : 'bg-[#FFF3D6] text-[#9A6B12]';
  const dot =
    status === 'Verified' ? 'bg-[#1E6B45]' : status === 'Rejected' ? 'bg-[#B3392F]' : 'bg-[#9A6B12]';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {status === 'Unverified' ? 'Pending' : status}
    </span>
  );
};

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div className="py-14 text-center text-sm text-[#637169]">{text}</div>
);

// ---------- Page ----------

export const AdminVerificationPage: React.FC = () => {
  const { tab: tabParam } = useParams<{ tab: string }>();
  const navigate = useNavigate();
  const tab: Tab | null = tabParam === 'businesses' || tabParam === 'farms' ? tabParam : null;

  const [businessStatus, setBusinessStatus] = useState<BusinessVerificationStatus>('Pending');
  const [farmStatus, setFarmStatus] = useState<FarmVerificationStatus>('Unverified');
  const [businessData, setBusinessData] = useState<BusinessVerificationListResponse | null>(null);
  const [farmData, setFarmData] = useState<FarmVerificationListResponse | null>(null);
  const [businessOldest, setBusinessOldest] = useState<string | undefined>();
  const [farmOldest, setFarmOldest] = useState<string | undefined>();

  const [selectedBusinessId, setSelectedBusinessId] = useState<number | null>(null);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(null);
  const [note, setNote] = useState('');

  const [loadError, setLoadError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadBusinesses = useCallback(async () => {
    const data = await adminVerificationApi.getBusinesses(businessStatus);
    setBusinessData(data);
    if (data.status === 'Pending') setBusinessOldest(oldestLabel(data.items.map((i) => i.submittedAt)));
    setSelectedBusinessId((current) =>
      data.items.some((i) => i.id === current) ? current : (data.items[0]?.id ?? null)
    );
  }, [businessStatus]);

  const loadFarms = useCallback(async () => {
    const data = await adminVerificationApi.getFarms(farmStatus);
    setFarmData(data);
    if (data.status === 'Unverified') setFarmOldest(oldestLabel(data.items.map((i) => i.submittedAt)));
    setSelectedFarmId((current) =>
      data.items.some((i) => i.farmerId === current) ? current : (data.items[0]?.farmerId ?? null)
    );
  }, [farmStatus]);

  // Both lists are loaded so the tab badges always show the waiting counts.
  useEffect(() => {
    let active = true;
    Promise.all([loadBusinesses(), loadFarms()])
      .then(() => {
        if (active) setLoadError(null);
      })
      .catch((err: any) => {
        if (active) setLoadError(err.response?.data?.message || 'Unable to load verification queues.');
      });
    return () => {
      active = false;
    };
  }, [loadBusinesses, loadFarms]);

  // Loading is derived: the shown list doesn't match the chosen filter yet.
  const businessLoading = businessData?.status !== businessStatus;
  const farmLoading = farmData?.status !== farmStatus;

  // Changing what is selected clears the rejection note.
  const selectBusiness = (id: number) => {
    setSelectedBusinessId(id);
    setNote('');
  };
  const selectFarm = (id: number) => {
    setSelectedFarmId(id);
    setNote('');
  };

  const selectedBusiness: BusinessVerificationItem | undefined = useMemo(
    () => businessData?.items.find((i) => i.id === selectedBusinessId),
    [businessData, selectedBusinessId]
  );
  const selectedFarm: FarmVerificationItem | undefined = useMemo(
    () => farmData?.items.find((i) => i.farmerId === selectedFarmId),
    [farmData, selectedFarmId]
  );

  if (!tab) return <Navigate to="/admin/verification/businesses" replace />;

  const afterAction = async (message: string) => {
    setModal(null);
    setNote('');
    showToast(message);
    try {
      await Promise.all([loadBusinesses(), loadFarms()]);
    } catch {
      /* the next manual refresh will retry */
    }
  };

  // ----- Actions -----
  const approveSelected = async () => {
    if (tab === 'businesses' && selectedBusiness) {
      await adminVerificationApi.approveBusiness(selectedBusiness.id);
      await afterAction(`${selectedBusiness.name} approved.`);
    } else if (tab === 'farms' && selectedFarm) {
      await adminVerificationApi.approveFarm(selectedFarm.farmerId);
      await afterAction(`${selectedFarm.farmName} approved.`);
    }
  };

  const rejectSelected = async (reason: string) => {
    if (tab === 'businesses' && selectedBusiness) {
      const result = await adminVerificationApi.rejectBusiness(selectedBusiness.id, reason);
      await afterAction(
        result.accountBanned
          ? `${selectedBusiness.name} rejected. The account is now deactivated.`
          : `${selectedBusiness.name} rejected.`
      );
    } else if (tab === 'farms' && selectedFarm) {
      const result = await adminVerificationApi.rejectFarm(selectedFarm.farmerId, reason);
      await afterAction(
        result.accountBanned
          ? `${selectedFarm.farmName} rejected. The account is now deactivated.`
          : `${selectedFarm.farmName} rejected.`
      );
    }
  };

  // Shown under the checks once an applicant has been rejected before
  const rejectionHistory = (rejectionCount: number, maxRejections: number | undefined) =>
    rejectionCount > 0 && maxRejections ? (
      <CheckRow
        ok={false}
        text={`Rejected ${rejectionCount} of ${maxRejections} times before. The ${maxRejections === rejectionCount + 1 ? 'next' : `${ordinal(maxRejections)}`} rejection deactivates the account.`}
      />
    ) : null;

  // Added to the reject pop-up when this rejection will deactivate the account
  const banWarning = (rejectionCount: number, maxRejections: number | undefined) =>
    maxRejections && rejectionCount + 1 >= maxRejections
      ? ` This is rejection ${maxRejections} of ${maxRejections}, so the account will be deactivated.`
      : '';

  const businessCounts = businessData?.counts ?? { pending: 0, verified: 0, rejected: 0 };
  const farmCounts = farmData?.counts ?? { unverified: 0, verified: 0, rejected: 0 };

  const breadcrumb = ['Verification', tab === 'businesses' ? 'Businesses' : 'Farms'];

  // ----- Render pieces -----
  const tabButton = (key: Tab, label: string, Icon: LucideIcon, count: number) => {
    const active = tab === key;
    return (
      <button
        type="button"
        onClick={() => {
          setNote('');
          navigate(`/admin/verification/${key}`);
        }}
        className={`inline-flex items-center gap-2.5 rounded-[10px] px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
          active ? 'bg-[#E3F1E7] text-[#1E6B45]' : 'text-[#1B2B22] hover:bg-[#F5F8F5]'
        }`}
      >
        <Icon className="w-4 h-4" />
        {label}
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
            active ? 'text-[#1E6B45]' : 'bg-[#F5F8F5] text-[#637169]'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-[#1E6B45]' : 'bg-[#637169]'}`} />
          {count}
        </span>
      </button>
    );
  };

  const thClass = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[#637169]';

  const renderBusinessList = () => (
    <div className={`${cardClass} p-6`}>
      {!businessData || businessData.items.length === 0 ? (
        <EmptyState
          text={
            businessStatus === 'Pending'
              ? 'No businesses are waiting for review.'
              : `No ${businessStatus === 'Verified' ? 'approved' : 'rejected'} businesses yet.`
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr className="bg-[#F5F8F5]">
                <th className={`${thClass} rounded-l-[10px]`}>Business</th>
                <th className={thClass}>Type</th>
                <th className={`${thClass} rounded-r-[10px]`}>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {businessData.items.map((b) => {
                const selected = b.id === selectedBusinessId;
                return (
                  <tr
                    key={b.id}
                    onClick={() => selectBusiness(b.id)}
                    className={`cursor-pointer border-b border-[#DDE5DE] transition ${
                      selected ? 'bg-[#E3F1E7]' : 'hover:bg-[#F5F8F5]'
                    }`}
                  >
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-[10px] flex items-center justify-center text-sm font-semibold shrink-0 ${avatarTone(b.id)}`}
                        >
                          {initials(b.name, 1)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1B2B22] truncate">{b.name}</p>
                          <p className="text-xs text-[#637169] truncate">
                            {b.city}
                            {b.contactName ? ` · ${b.contactName}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22]">{b.businessType}</td>
                    <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                      {shortDate(b.submittedAt)} · {ageLabel(b.submittedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderFarmList = () => (
    <>
      <div className={`${cardClass} p-6`}>
        {!farmData || farmData.items.length === 0 ? (
          <EmptyState
            text={
              farmStatus === 'Unverified'
                ? 'No self-registered farms are waiting for review.'
                : `No ${farmStatus.toLowerCase()} self-registered farms yet.`
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px]">
              <thead>
                <tr className="bg-[#F5F8F5]">
                  <th className={`${thClass} rounded-l-[10px]`}>Farmer</th>
                  <th className={thClass}>District</th>
                  <th className={`${thClass} rounded-r-[10px]`}>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {farmData.items.map((f) => {
                  const selected = f.farmerId === selectedFarmId;
                  return (
                    <tr
                      key={f.farmerId}
                      onClick={() => selectFarm(f.farmerId)}
                      className={`cursor-pointer border-b border-[#DDE5DE] transition ${
                        selected ? 'bg-[#E3F1E7]' : 'hover:bg-[#F5F8F5]'
                      }`}
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${avatarTone(f.farmerId)}`}
                          >
                            {initials(f.farmerName)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1B2B22] truncate">{f.farmerName}</p>
                            <p className="text-xs text-[#637169] truncate">{f.farmName} · self-registered</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-sm text-[#1B2B22]">{f.district}</td>
                      <td className="px-4 py-4 text-sm text-[#1B2B22] whitespace-nowrap">
                        {shortDate(f.submittedAt)} · {ageLabel(f.submittedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl border border-[#1E6B45]/25 bg-[#E3F1E7] px-4 py-3.5 flex items-start gap-3">
        <Info className="w-[18px] h-[18px] text-[#1E6B45] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-[#1B2B22]">Farms registered by an agent skip this step</p>
          <p className="text-xs text-[#637169] mt-0.5">
            The agent has met the farmer and recorded consent, so those farms are verified automatically.
          </p>
        </div>
      </div>
    </>
  );

  const decisionInfo = (item: { verificationStatus: string; verifiedAt: string | null; rejectionReason: string | null }) =>
    item.verificationStatus === 'Verified' || item.verificationStatus === 'Rejected' ? (
      <div
        className={`mt-5 rounded-xl px-4 py-3 text-sm ${
          item.verificationStatus === 'Verified' ? 'bg-[#E3F1E7] text-[#1E6B45]' : 'bg-[#FBE6E3] text-[#B3392F]'
        }`}
      >
        <p className="font-semibold">
          {item.verificationStatus === 'Verified' ? 'Approved' : 'Rejected'}
          {item.verifiedAt ? ` on ${shortDate(item.verifiedAt)}` : ''}
        </p>
        {item.rejectionReason && <p className="mt-1 text-[#1B2B22]">Reason: {item.rejectionReason}</p>}
      </div>
    ) : null;

  const noteBox = (placeholder: string) => (
    <>
      <label htmlFor="verification-note" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
        Note (required if rejecting)
      </label>
      <textarea
        id="verification-note"
        rows={3}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
      />
    </>
  );

  const secondaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer';
  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F3323] transition cursor-pointer';

  const renderBusinessDetail = () => {
    const b = selectedBusiness;
    if (!b) return <div className={`${cardClass} p-6`}><EmptyState text="Select a business to review." /></div>;
    const waiting = b.verificationStatus === 'Pending';
    return (
      <div className={`${cardClass} p-6`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-[10px] flex items-center justify-center text-lg font-semibold shrink-0 ${avatarTone(b.id)}`}
            >
              {initials(b.name, 1)}
            </div>
            <div className="min-w-0">
              <p className="text-base font-semibold text-[#1B2B22] truncate">{b.name}</p>
              <p className="text-xs text-[#637169]">
                {b.businessType} · submitted {shortDate(b.submittedAt)}
              </p>
            </div>
          </div>
          {!waiting && <StatusPill status={b.verificationStatus} />}
        </div>

        <div className="mt-3">
          <DetailRow label="RDB company code" value={b.rdbCompanyCode} />
          <DetailRow label="Address" value={`${b.address}${b.city && !b.address.includes(b.city) ? `, ${b.city}` : ''}`} />
          <DetailRow
            label="Contact"
            value={[b.contactName, b.phone].filter(Boolean).join(' · ') || '—'}
          />
          <DetailRow label="Email" value={b.email ?? '—'} />
        </div>

        <p className="mt-5 mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#1E6B45]">Checks</p>
        <ul className="space-y-3">
          <CheckRow
            ok={b.checks.rdbCodeLooksValid}
            text={b.checks.rdbCodeLooksValid ? 'RDB company code format is valid' : 'RDB company code should be 9 digits'}
          />
          <CheckRow
            ok={!b.checks.duplicateName}
            text={b.checks.duplicateName ? 'Another business uses the same name' : 'Not a duplicate of an existing buyer'}
          />
          {rejectionHistory(b.rejectionCount, businessData?.maxRejections)}
        </ul>

        <DocumentList documents={b.documents} expected={['RdbCertificate']} onError={showToast} />

        {decisionInfo(b)}

        {waiting && (
          <>
            {noteBox('Reason shared with the business')}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setModal('reject')} className={secondaryBtn}>
                <CircleX className="w-4 h-4" />
                Reject
              </button>
              <button
                type="button"
                onClick={() => setModal('approve')}
                disabled={missingDocuments(b.documents, ['RdbCertificate']).length > 0}
                className={`${primaryBtn} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <Check className="w-4 h-4" />
                Approve buyer
              </button>
            </div>
            <MissingDocumentsNote missing={missingDocuments(b.documents, ['RdbCertificate'])} who="the business" />
            <p className="mt-4 text-xs text-[#637169] leading-relaxed">
              Approving unlocks reserving and ordering and is recorded in the audit log.
            </p>
          </>
        )}
      </div>
    );
  };

  const renderFarmDetail = () => {
    const f = selectedFarm;
    if (!f) return <div className={`${cardClass} p-6`}><EmptyState text="Select a farm to review." /></div>;
    const waiting = f.verificationStatus === 'Unverified';
    const cooperative = [f.cooperativeName, f.cooperativeMemberNo].filter(Boolean).join(' · ');
    return (
      <div className={`${cardClass} p-6`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${avatarTone(f.farmerId)}`}
            >
              {initials(f.farmerName)}
            </div>
            <div className="min-w-0">
              <p className="text-base font-semibold text-[#1B2B22] truncate">{f.farmerName}</p>
              <p className="text-xs text-[#637169]">
                {f.farmName} · self-registered {shortDate(f.submittedAt)}
              </p>
            </div>
          </div>
          {!waiting && <StatusPill status={f.verificationStatus} />}
        </div>

        <div className="mt-3">
          <DetailRow label="National ID" value={f.nationalIdMasked} />
          <DetailRow label="Phone" value={f.phone ?? '—'} />
          <DetailRow label="Land UPI" value={f.landUpi} />
          <DetailRow label="Location" value={`${f.province} · ${f.district} · ${f.sector}`} />
          <DetailRow label="Cell / village" value={`${f.cell} · ${f.village}`} />
          <DetailRow label="Main crops" value={f.mainCrops} />
          <DetailRow label="Farm size" value={f.farmSizeHa != null ? `${f.farmSizeHa} ha` : '—'} />
          <DetailRow label="Cooperative" value={cooperative || '—'} />
        </div>

        <p className="mt-5 mb-3 text-[11px] font-semibold uppercase tracking-wider text-[#1E6B45]">Checks</p>
        <ul className="space-y-3">
          <CheckRow
            ok={!f.checks.nationalIdUsedElsewhere}
            tone="danger"
            text={
              f.checks.nationalIdUsedElsewhere
                ? 'National ID is used by another farmer'
                : 'National ID not used by another farmer'
            }
          />
          <CheckRow
            ok={!f.checks.upiUsedElsewhere}
            tone="danger"
            text={f.checks.upiUsedElsewhere ? 'Land UPI is linked to another farm' : 'Land UPI not linked to another farm'}
          />
          {rejectionHistory(f.rejectionCount, farmData?.maxRejections)}
          {f.openVisitRequests > 0 && (
            <CheckRow
              ok={false}
              tone="info"
              text={`Agent visit requested (${f.openVisitRequests} open)`}
            />
          )}
        </ul>

        <DocumentList documents={f.documents} expected={['LandTitle', 'NationalId']} onError={showToast} />

        <VisitHistory visits={f.visits} />

        {decisionInfo(f)}

        {waiting && (
          <>
            {noteBox('Reason shared with the farmer')}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setModal('reject')} className={secondaryBtn}>
                <CircleX className="w-4 h-4" />
                Reject
              </button>
              <button type="button" onClick={() => setModal('visit')} className={secondaryBtn}>
                <Users className="w-4 h-4" />
                Ask agent to visit
              </button>
            </div>
            <button
              type="button"
              onClick={() => setModal('approve')}
              disabled={missingDocuments(f.documents, ['LandTitle', 'NationalId']).length > 0}
              className={`${primaryBtn} w-full mt-3 disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <Check className="w-4 h-4" />
              Approve farm
            </button>
            <MissingDocumentsNote missing={missingDocuments(f.documents, ['LandTitle', 'NationalId'])} who="the farmer" />
            <p className="mt-4 text-xs text-[#637169] leading-relaxed">
              Approving shows this farmer&apos;s listings to buyers with the Verified farm badge. The decision is
              recorded in the audit log.
            </p>
          </>
        )}
      </div>
    );
  };

  // ----- Modal copy -----
  const approveCopy =
    tab === 'businesses' && selectedBusiness
      ? {
          title: `Approve ${selectedBusiness.name}?`,
          description: `${selectedBusiness.contactName ?? 'This business'} will be able to reserve upcoming harvests and place orders straight away.`,
          confirmLabel: 'Approve buyer',
        }
      : selectedFarm
        ? {
            title: `Approve ${selectedFarm.farmName}?`,
            description: `${selectedFarm.farmerName}'s listings become visible to buyers with the Verified farm badge.`,
            confirmLabel: 'Approve farm',
          }
        : null;

  const rejectCopy =
    tab === 'businesses' && selectedBusiness
      ? {
          title: `Reject ${selectedBusiness.name}?`,
          description: `The business can't reserve or order. ${selectedBusiness.contactName ?? 'The contact person'} will see your reason and can correct the details and resubmit.${banWarning(selectedBusiness.rejectionCount, businessData?.maxRejections)}`,
          reasonLabel: 'Reason (shared with the business)',
          confirmLabel: 'Reject business',
        }
      : selectedFarm
        ? {
            title: `Reject ${selectedFarm.farmName}?`,
            description: `${selectedFarm.farmerName} can't sell on AgriFlow until the details are corrected. They will see your reason and can resubmit.${banWarning(selectedFarm.rejectionCount, farmData?.maxRejections)}`,
            reasonLabel: 'Reason (shared with the farmer)',
            confirmLabel: 'Reject farm',
          }
        : null;

  return (
    <AdminLayout breadcrumb={breadcrumb} onComingSoon={(label) => showToast(`${label} is coming soon.`)}>
      {/* Header */}
      <div className="flex items-start gap-4">
        <div className="w-13 h-13 rounded-2xl bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-[#1B2B22]">Verification</h1>
          <p className="text-sm text-[#637169] mt-1">
            Check businesses and self-registered farms before they can trade.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-7 inline-flex gap-1 rounded-2xl border border-[#DDE5DE] bg-white p-1.5">
        {tabButton('businesses', 'Businesses', Store, businessCounts.pending)}
        {tabButton('farms', 'Farms', Sprout, farmCounts.unverified)}
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{loadError}</div>
      )}

      {/* KPI cards */}
      {tab === 'businesses' ? (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          <KpiCard
            icon={TriangleAlert}
            tone="bg-[#FFF3D6] text-[#9A6B12]"
            label="Waiting for review"
            value={businessCounts.pending}
            subtitle={businessCounts.pending > 0 ? businessOldest : 'All caught up'}
          />
          <KpiCard
            icon={ShieldCheck}
            tone="bg-[#E3F1E7] text-[#1E6B45]"
            label="Verified buyers"
            value={businessCounts.verified}
            subtitle={`+${businessData?.stats.verifiedThisMonth ?? 0} this month`}
          />
          <KpiCard
            icon={CircleX}
            tone="bg-[#FBE6E3] text-[#B3392F]"
            label="Rejected"
            value={businessCounts.rejected}
            subtitle={`${businessData?.stats.rejectedLast90Days ?? 0} in the last 90 days`}
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <KpiCard
            icon={Clock}
            tone="bg-[#FFF3D6] text-[#9A6B12]"
            label="Farms waiting"
            value={farmCounts.unverified}
            subtitle={farmCounts.unverified > 0 ? farmOldest : 'All caught up'}
          />
          <KpiCard
            icon={ShieldCheck}
            tone="bg-[#E3F1E7] text-[#1E6B45]"
            label="Verified farms"
            value={farmData?.stats.verifiedTotal ?? 0}
            subtitle={`${farmData?.stats.verifiedByAgents ?? 0} registered by agents`}
          />
          <KpiCard
            icon={Users}
            tone="bg-[#E4EDFB] text-[#2558A8]"
            label="Agent visits requested"
            value={farmData?.openVisitRequests ?? 0}
            subtitle={`${farmData?.stats.visitsDueThisWeek ?? 0} due this week`}
          />
          <KpiCard
            icon={CircleX}
            tone="bg-[#FBE6E3] text-[#B3392F]"
            label="Rejected"
            value={farmCounts.rejected}
            subtitle={`${farmData?.stats.rejectedLast90Days ?? 0} in the last 90 days`}
          />
        </div>
      )}

      {/* Filters + list + detail */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2 mb-6">
            {tab === 'businesses' ? (
              <>
                <FilterPill label="Waiting" count={businessCounts.pending} active={businessStatus === 'Pending'} onClick={() => setBusinessStatus('Pending')} />
                <FilterPill label="Approved" count={businessCounts.verified} active={businessStatus === 'Verified'} onClick={() => setBusinessStatus('Verified')} />
                <FilterPill label="Rejected" count={businessCounts.rejected} active={businessStatus === 'Rejected'} onClick={() => setBusinessStatus('Rejected')} />
              </>
            ) : (
              <>
                <FilterPill label="Waiting" count={farmCounts.unverified} active={farmStatus === 'Unverified'} onClick={() => setFarmStatus('Unverified')} />
                <FilterPill label="Verified" count={farmCounts.verified} active={farmStatus === 'Verified'} onClick={() => setFarmStatus('Verified')} />
                <FilterPill label="Rejected" count={farmCounts.rejected} active={farmStatus === 'Rejected'} onClick={() => setFarmStatus('Rejected')} />
              </>
            )}
          </div>

          {(tab === 'businesses' ? businessLoading : farmLoading) && !loadError ? (
            <div className={`${cardClass} p-6`}>
              <EmptyState text="Loading..." />
            </div>
          ) : tab === 'businesses' ? (
            renderBusinessList()
          ) : (
            renderFarmList()
          )}
        </div>

        <div className="lg:sticky lg:top-24">{tab === 'businesses' ? renderBusinessDetail() : renderFarmDetail()}</div>
      </div>

      {/* Modals */}
      {/* Modals are mounted only while open, so their form state starts fresh each time. */}
      {modal === 'approve' && approveCopy && (
        <ConfirmApproveModal
          isOpen
          title={approveCopy.title}
          description={approveCopy.description}
          confirmLabel={approveCopy.confirmLabel}
          onConfirm={approveSelected}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'reject' && rejectCopy && (
        <RejectModal
          isOpen
          title={rejectCopy.title}
          description={rejectCopy.description}
          reasonLabel={rejectCopy.reasonLabel}
          confirmLabel={rejectCopy.confirmLabel}
          initialReason={note}
          onConfirm={rejectSelected}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'visit' && tab === 'farms' && selectedFarm && (
        <AskAgentVisitModal
          isOpen
          farmerId={selectedFarm.farmerId}
          farmName={selectedFarm.farmName}
          onClose={() => setModal(null)}
          onRequested={(message) => void afterAction(message)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[60] rounded-xl bg-[#123B28] px-4 py-3 text-sm text-white shadow-lg flex items-center gap-2">
          <CircleCheck className="w-4 h-4 text-[#9BE2AE]" />
          {toast}
        </div>
      )}
    </AdminLayout>
  );
};
