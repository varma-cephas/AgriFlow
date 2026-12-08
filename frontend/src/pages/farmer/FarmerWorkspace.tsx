import { useState } from 'react';
import { House, LogOut, Menu, Package, Search, Settings, Sprout, Tag, Truck, X } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NotificationBell } from '../../components/NotificationBell';

const sections = [
  { label: 'Overview', path: '/farmer/dashboard', icon: House },
  { label: 'Seed stock', path: '/farmer/seed-stock', icon: Package },
  { label: 'Planting batches', path: '/farmer/planting-batches', icon: Sprout },
  { label: 'My listings', path: '/farmer/listings', icon: Tag },
  { label: 'Sales & orders', path: '/farmer/orders', icon: Truck },
];

export function FarmerWorkspace() {
  const { user, profile, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', ''));
  // Invoices live under Sales & orders (sidebar highlight + breadcrumb)
  const onInvoices = pathname.startsWith('/farmer/invoices');
  // Record planting sits under Planting batches in the breadcrumb
  const onRecordPlanting = pathname.startsWith('/farmer/planting-batches/new');
  const section = onInvoices ? 'Sales & orders' : pathname.startsWith('/farmer/planting-batches')
    ? 'Planting batches'
    : pathname.startsWith('/farmer/account') ? 'Account'
    : sections.find(item => item.path === pathname)?.label ?? 'Overview';
  const name = user?.fullName ?? 'Farmer';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const navItem = 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium';

  return <div className="min-h-screen bg-[#f5f8f5] text-[#1b2b22] lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
    <aside className="flex flex-col bg-[#163A28] text-white lg:sticky lg:top-0 lg:h-dvh">
      <div className="flex items-center justify-between px-5 py-4 lg:pt-6">
        <NavLink to="/farmer/dashboard" onClick={() => setMenuOpen(false)} className="inline-flex items-center gap-2.5 text-xl font-bold">
          <Sprout size={23} className="text-[#a5e2b8]" /> AgriFlow
        </NavLink>
        <button type="button" className="rounded-md p-2 hover:bg-white/10 lg:hidden" onClick={() => setMenuOpen(open => !open)}
          aria-label={menuOpen ? 'Close farmer menu' : 'Open farmer menu'} aria-expanded={menuOpen} aria-controls="farmer-navigation">
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>
      <div id="farmer-navigation" className={`${menuOpen ? 'flex' : 'hidden'} flex-1 flex-col px-3 lg:flex`}>
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#a7c6b3]">Farmer workspace</p>
        <nav aria-label="Farmer workspace" className="space-y-1">
          {sections.map(({ label, path, icon: Icon }) => path
            ? <NavLink key={label} end to={path} onClick={() => setMenuOpen(false)} className={({ isActive }) =>
              `${navItem} ${isActive || (onInvoices && path === '/farmer/orders') ? 'bg-[#1B5E3A] text-white' : 'text-[#d4e5db] hover:bg-white/10'}`}>
              <Icon size={17} /> {label}
            </NavLink>
            : <span key={label} aria-disabled="true" title="This section is unavailable" className={`${navItem} text-[#a7c6b3]`}>
              <Icon size={17} /> {label}
            </span>)}
        </nav>
        <div className="mt-auto border-t border-white/15 px-2 py-4">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#a5e2b8] text-xs font-bold text-[#123827]">{initials}</span>
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{name}</p>
              <p className="break-words text-xs text-[#b8d2c2]">{profile?.farmerProfile?.farmName ?? 'Farmer account'}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1">
            <NavLink to="/farmer/account" onClick={() => setMenuOpen(false)} className={({ isActive }) =>
              `flex items-center gap-2 rounded-md px-2 py-1.5 text-xs ${isActive ? 'bg-white/15 text-white' : 'text-[#d4e5db] hover:bg-white/10'}`}>
              <Settings size={15} /> Account
            </NavLink>
            <button type="button" onClick={() => { logout(); navigate('/login', { replace: true }); }}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[#d4e5db] hover:bg-white/10">
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e8f0] bg-white px-4 py-3 sm:px-8">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-[#637169]">
          <NavLink to="/farmer/dashboard" className="hover:text-[#1b5e3a] hover:underline">Farmer workspace</NavLink>
          <span aria-hidden="true">/</span>
          {onInvoices
            ? <><NavLink to="/farmer/orders" className="hover:text-[#1b5e3a] hover:underline">{section}</NavLink>
              <span aria-hidden="true">/</span>
              <span aria-current="page">Invoices</span></>
            : onRecordPlanting
              ? <><NavLink to="/farmer/planting-batches" className="hover:text-[#1b5e3a] hover:underline">{section}</NavLink>
                <span aria-hidden="true">/</span>
                <span aria-current="page">Record planting</span></>
              : <span aria-current="page">{section}</span>}
        </nav>
        <div className="flex items-center gap-3">
          <label className="hidden w-64 items-center gap-2 rounded-[10px] border border-[#e2e8f0] px-3 py-2 text-sm text-[#637169] md:flex">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Search" placeholder="Search..." className="min-w-0 flex-1 bg-transparent text-[#1b2b22] outline-none" />
          </label>
          <NotificationBell
            iconSize={18}
            buttonClassName="relative grid size-10 place-items-center rounded-[10px] border border-[#e2e8f0] text-[#1b2b22] hover:bg-[#f5f8f5] cursor-pointer"
          />
          <span className="hidden text-sm text-[#637169] sm:inline">{today}</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[90rem] px-4 py-8 sm:px-8"><Outlet /></main>
    </div>
  </div>;
}
