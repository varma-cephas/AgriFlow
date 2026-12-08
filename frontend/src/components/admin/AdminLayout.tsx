import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  FileText,
  Flag,
  House,
  Link as LinkIcon,
  LockKeyhole,
  LogOut,
  Settings,
  Search,
  ShieldCheck,
  Sprout,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { NotificationBell } from '../NotificationBell';
import { useAuth } from '../../context/AuthContext';

/*
 * Admin workspace shell – matches Components.png (Administration sidebar)
 * and Foundations.png colour tokens:
 *   Sidebar #123B28 · Lime accent #9BE2AE · Background #F5F8F5 · Border #DDE5DE
 *   Ink #1B2B22 · Muted #637169 · Primary 600 #1E6B45
 */

interface AdminLayoutProps {
  breadcrumb: string[];
  onComingSoon?: (featureLabel: string) => void;
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  icon: LucideIcon;
  to?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', icon: House, to: '/admin/dashboard' },
  { label: 'Verification', icon: ShieldCheck, to: '/admin/verification' },
  { label: 'Users & roles', icon: Users, to: '/admin/users' },
  { label: 'Agent assignments', icon: LinkIcon, to: '/admin/assignments' },
  { label: 'Moderation', icon: Flag, to: '/admin/moderation' },
  { label: 'Orders & disputes', icon: TriangleAlert, to: '/admin/orders' },
  { label: 'Payments', icon: Wallet, to: '/admin/payments' },
  { label: 'Privacy requests', icon: LockKeyhole, to: '/admin/privacy' },
  { label: 'Audit log', icon: FileText, to: '/admin/audit-logs' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const navItemBase =
  'w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-sm font-medium transition cursor-pointer';
const navItemIdle = 'text-white/80 hover:bg-white/5 hover:text-white';
const navItemActive = 'bg-white/10 text-white font-semibold';

export const AdminLayout: React.FC<AdminLayoutProps> = ({ breadcrumb, onComingSoon, children }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const displayName = user?.fullName ?? 'Administrator';
  const initials = getInitials(displayName);

  const [formattedDate] = useState(() =>
    new Date().toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  );

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F5F8F5] text-[#1B2B22]">
      {/* Sidebar */}
      <aside className="w-62 bg-[#123B28] text-white flex flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div>
          <div className="px-6 pt-6 pb-6 flex items-center gap-2.5">
            <Sprout className="w-6 h-6 text-[#9BE2AE]" />
            <span className="text-xl font-bold tracking-tight">AgriFlow</span>
          </div>

          <div className="px-4">
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/55">
              Administration
            </p>

            <nav className="space-y-1">
              {NAV_ITEMS.map(({ label, icon: Icon, to }) =>
                to ? (
                  <NavLink
                    key={label}
                    to={to}
                    className={({ isActive }) =>
                      `${navItemBase} ${isActive ? navItemActive : navItemIdle}`
                    }
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span>{label}</span>
                  </NavLink>
                ) : (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onComingSoon?.(label)}
                    className={`${navItemBase} ${navItemIdle}`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span>{label}</span>
                  </button>
                )
              )}
            </nav>
          </div>
        </div>

        {/* Profile card */}
        <div className="p-4">
          <div className="rounded-xl bg-white/[0.07] p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#9BE2AE] text-[#123B28] flex items-center justify-center text-xs font-bold shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                <p className="text-xs text-white/60 truncate">Administrator</p>
              </div>
            </div>
            <div className="flex items-center shrink-0">
              <Link
                to="/admin/account"
                title="Account settings"
                aria-label="Account settings"
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition"
              >
                <Settings className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#DDE5DE] px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <nav aria-label="Breadcrumb" className="text-sm text-[#637169] flex items-center gap-1.5 truncate">
            {['Administration', ...breadcrumb].map((crumb, i, all) => (
              <React.Fragment key={`${crumb}-${i}`}>
                {i > 0 && <span>/</span>}
                <span className={i === all.length - 1 ? 'text-[#1B2B22]' : undefined}>{crumb}</span>
              </React.Fragment>
            ))}
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            <div className="relative hidden md:block w-64">
              <Search className="w-4 h-4 text-[#637169] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search..."
                className="w-full rounded-[10px] border border-[#DDE5DE] bg-[#F5F8F5] pl-9 pr-3 py-2 text-sm placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
              />
            </div>
            <NotificationBell buttonClassName="relative w-9 h-9 rounded-[10px] border border-[#DDE5DE] bg-white flex items-center justify-center text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer" />
            <span className="text-xs text-[#637169] hidden lg:inline">{formattedDate}</span>
          </div>
        </header>

        <main className="flex-1 px-8 py-8 max-w-[1240px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
