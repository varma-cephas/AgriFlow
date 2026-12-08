import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, KeyRound, Lock, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { adminAuditLogApi } from '../../api/adminAuditLogApi';
import type { SecurityAlert, SecurityOverview } from '../../types/admin';
import { SeverityBadge, formatWhen } from './securityLabels';

// Top of the audit log: what needs a look right now, worked out by the API from sign-in
// attempts and audit entries (password guessing, one address trying many accounts, admin
// power changes, repeated access violations, unusual data access).

const PERIODS = [
  { hours: 24, label: 'Last 24 hours' },
  { hours: 72, label: 'Last 3 days' },
  { hours: 168, label: 'Last 7 days' },
];

interface SecurityAlertsPanelProps {
  // Opens the sign-in attempts tab filtered on an email or IP address
  onShowSignIns: (search: string) => void;
  // Filters the activity list to Warning and Critical entries
  onShowAlertsOnly: () => void;
}

export const SecurityAlertsPanel: React.FC<SecurityAlertsPanelProps> = ({ onShowSignIns, onShowAlertsOnly }) => {
  const [hours, setHours] = useState(24);
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const id = ++requestId.current;
    adminAuditLogApi
      .getSecurityOverview(hours)
      .then((data) => {
        if (id !== requestId.current) return;
        setOverview(data);
        setError(null);
      })
      .catch((err: any) => {
        if (id !== requestId.current) return;
        setError(err?.response?.data?.message || 'Unable to load security alerts.');
      });
  }, [hours, reloadKey]);

  const alerts = overview?.alerts ?? [];

  return (
    <section className="mt-6 rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FBE6E3] text-[#B3392F] flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#1B2B22]">Security alerts</h2>
            <p className="text-xs text-[#637169]">Patterns worth checking, worked out from sign-ins and the log below.</p>
          </div>
        </div>
        <div className="relative">
          <select
            aria-label="Alert period"
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="appearance-none rounded-[10px] border border-[#DDE5DE] bg-white pl-3.5 pr-9 py-2 text-sm font-medium text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer"
          >
            {PERIODS.map((p) => (
              <option key={p.hours} value={p.hours}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="font-semibold underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile icon={KeyRound} label="Failed sign-ins" value={overview?.failedSignIns} />
        <Tile icon={Lock} label="Accounts locked now" value={overview?.lockedAccounts} warn={(overview?.lockedAccounts ?? 0) > 0} />
        <Tile
          icon={ShieldAlert}
          label="Critical events"
          value={overview?.criticalEvents}
          warn={(overview?.criticalEvents ?? 0) > 0}
          onClick={onShowAlertsOnly}
        />
        <Tile icon={TriangleAlert} label="Warnings" value={overview?.warningEvents} onClick={onShowAlertsOnly} />
      </div>

      {overview && alerts.length === 0 && (
        <div className="mt-5 flex items-center gap-2 rounded-xl bg-[#E3F1E7] px-4 py-3 text-sm text-[#1E6B45]">
          <ShieldCheck className="w-4 h-4" />
          Nothing suspicious in this period.
        </div>
      )}

      {alerts.length > 0 && (
        <ul className="mt-5 divide-y divide-[#DDE5DE] rounded-xl border border-[#DDE5DE]">
          {alerts.map((a) => (
            <AlertRow key={a.key} alert={a} onShowSignIns={onShowSignIns} />
          ))}
        </ul>
      )}
    </section>
  );
};

const AlertRow: React.FC<{ alert: SecurityAlert; onShowSignIns: (search: string) => void }> = ({ alert, onShowSignIns }) => {
  const search =
    alert.type === 'PasswordGuessing' ? alert.email : alert.type === 'ManyAccountsOneAddress' ? alert.ipAddress : null;
  const when =
    alert.count > 1 && alert.firstSeen !== alert.lastSeen
      ? `${formatWhen(alert.firstSeen)} – ${formatWhen(alert.lastSeen)}`
      : formatWhen(alert.lastSeen);

  return (
    <li className="px-4 py-3.5 flex flex-wrap items-start gap-3">
      <SeverityBadge severity={alert.severity} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#1B2B22]">{alert.title}</p>
        <p className="text-sm text-[#637169] leading-snug">{alert.detail}</p>
        <p className="mt-0.5 text-xs text-[#637169]">
          {when}
          {alert.ipAddress && alert.type !== 'ManyAccountsOneAddress' ? ` · from ${alert.ipAddress}` : ''}
        </p>
      </div>
      {search && (
        <button
          type="button"
          onClick={() => onShowSignIns(search)}
          className="text-sm font-semibold text-[#1E6B45] hover:text-[#185A3A] hover:underline cursor-pointer whitespace-nowrap"
        >
          See attempts
        </button>
      )}
    </li>
  );
};

const Tile: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | undefined;
  warn?: boolean;
  onClick?: () => void;
}> = ({ icon: Icon, label, value, warn, onClick }) => {
  const body = (
    <>
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#637169]">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </div>
      <p className={`mt-1 text-2xl font-bold ${warn ? 'text-[#B3392F]' : 'text-[#1B2B22]'}`}>{value ?? '—'}</p>
    </>
  );
  const tone = `rounded-xl border px-4 py-3 text-left ${warn ? 'border-[#F2C9C3] bg-[#FDF5F4]' : 'border-[#DDE5DE] bg-[#F5F8F5]'}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${tone} hover:border-[#1E6B45] cursor-pointer`}>
      {body}
    </button>
  ) : (
    <div className={tone}>{body}</div>
  );
};
