import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Sprout, Home, Store, Truck, FileText, Search, Bell, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface BuyerLayoutProps {
  breadcrumb?: string;
  businessName?: string;
  hasNotifications?: boolean;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  onComingSoon?: (featureLabel: string) => void;
  children: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return 'BU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const navClass = (active: boolean) =>
  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition ${
    active
      ? 'bg-white/12 text-white font-semibold'
      : 'text-emerald-100/75 hover:bg-white/6 hover:text-white'
  }`;

export const BuyerLayout: React.FC<BuyerLayoutProps> = ({
  breadcrumb = 'Overview',
  businessName,
  hasNotifications = false,
  searchQuery = '',
  onSearchChange,
  onComingSoon,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, logout } = useAuth();

  const displayName = user?.fullName ?? 'Buyer';
  const displaySubtitle = businessName ?? profile?.buyerBusiness?.name ?? 'Buyer account';
  const initials = getInitials(displayName);

  const isOnDashboard = location.pathname === '/buyer/dashboard';

  const formattedDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleBellClick = () => {
    if (isOnDashboard) {
      document.getElementById('attention-section')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/buyer/dashboard#attention-section');
    }
  };

  return (
    <div className="min-h-screen flex bg-[#f6f8f6] text-slate-900">
      {/* Left forest-green sidebar */}
      <aside className="w-60 bg-[#0d3520] text-white flex flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div>
          <div className="px-5 pt-6 pb-5 flex items-center gap-2.5">
            <Sprout className="w-6 h-6 text-emerald-300" />
            <span className="text-lg font-bold tracking-tight">AgriFlow</span>
          </div>

          <div className="px-3 mt-2">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-emerald-200/50 mb-2">
              Buyer workspace
            </p>

            <nav className="space-y-1">
              <NavLink to="/buyer/dashboard" end className={({ isActive }) => navClass(isActive)}>
                <Home className="w-4 h-4 shrink-0" />
                <span>Overview</span>
              </NavLink>

              <NavLink to="/buyer/marketplace" className={({ isActive }) => navClass(isActive)}>
                <Store className="w-4 h-4 shrink-0" />
                <span>Marketplace</span>
              </NavLink>

              <button
                type="button"
                onClick={() => onComingSoon?.('My orders')}
                className={`w-full cursor-pointer ${navClass(false)}`}
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span>My orders</span>
              </button>

              <button
                type="button"
                onClick={() => onComingSoon?.('Invoices')}
                className={`w-full cursor-pointer ${navClass(false)}`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Invoices</span>
              </button>
            </nav>
          </div>
        </div>

        {/* Bottom profile card */}
        <div className="p-3">
          <div className="rounded-xl bg-white/8 border border-white/10 p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-emerald-300/20 border border-emerald-300/30 text-emerald-200 flex items-center justify-center text-xs font-bold shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{displayName}</p>
                <p className="text-[11px] leading-snug text-emerald-200/65 line-clamp-2">
                  {displaySubtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="p-1.5 rounded-lg text-emerald-200/70 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Right main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-[#f6f8f6] border-b border-slate-200/80 px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
            <span>Buyer workspace</span>
            <span>/</span>
            <span className="font-semibold text-slate-800 truncate">{breadcrumb}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden sm:block w-56 lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-agri-700 focus:outline-none focus:ring-1 focus:ring-agri-700"
              />
            </div>

            <button
              type="button"
              onClick={handleBellClick}
              aria-label="Needs your attention"
              className="relative w-8 h-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {hasNotifications && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-red-500" />
              )}
            </button>

            <span className="text-xs text-slate-500 hidden md:inline">{formattedDate}</span>
          </div>
        </header>

        <main className="flex-1 px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};