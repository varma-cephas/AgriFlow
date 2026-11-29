import { useState } from 'react';
import { House, LogOut, Menu, Package, Sprout, Store, Tag, Truck, X } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const sections = [
  { label: 'Overview', path: '/farmer/dashboard', icon: House },
  { label: 'Seed stock', icon: Package },
  { label: 'Planting batches', icon: Sprout },
  { label: 'My listings', path: '/farmer/listings', icon: Tag },
  { label: 'Sales & orders', path: '/farmer/orders', icon: Truck },
  { label: 'Marketplace', icon: Store },
];

export function FarmerWorkspace() {
  const { user, profile, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const section = sections.find(item => item.path === pathname)?.label ?? 'Overview';
  const name = user?.fullName ?? 'Farmer';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const navItem = 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium';

  return <div className="min-h-screen bg-[#f3f6f3] text-[#20342a] lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
    <aside className="flex flex-col bg-[#123827] text-white lg:sticky lg:top-0 lg:h-dvh">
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
              `${navItem} ${isActive ? 'bg-white/15 text-white' : 'text-[#d4e5db] hover:bg-white/10'}`}>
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
          <button type="button" onClick={() => { logout(); navigate('/login', { replace: true }); }}
            className="mt-3 flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[#d4e5db] hover:bg-white/10">
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="border-b border-[#e1e8e2] bg-white px-4 py-4 sm:px-7">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <NavLink to="/farmer/dashboard" className="hover:text-agri-800 hover:underline">Farmer workspace</NavLink>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-medium text-[#20342a]">{section}</span>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-7"><Outlet /></main>
    </div>
  </div>;
}
