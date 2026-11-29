import { useState } from 'react';
import { Bell, Home, LogOut, Package, Sprout, Store, Tags, Truck } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Avatar, SearchField } from '../agent/agentUi';
import './farmer.css';

const navigation = [
  { path: 'dashboard', label: 'Overview', icon: Home },
  { path: 'seed-stock', label: 'Seed stock', icon: Package },
  { path: 'planting-batches', label: 'Planting batches', icon: Sprout },
  { path: 'listings', label: 'My listings', icon: Tags },
  { path: 'orders', label: 'Sales & orders', icon: Truck },
  { path: 'marketplace', label: 'Marketplace', icon: Store },
];

export function FarmerWorkspace() {
  const { user, profile, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const [today] = useState(() => new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kigali',
  }).format(new Date()));
  const current = navigation.find(section => pathname === '/farmer/' + section.path);
  const activeSearch = params.get('search') ?? '';
  const name = user?.fullName ?? 'Farmer';

  return <div className="aw fw">
    <aside className="aw-sidebar">
      <Link className="aw-brand" to="/farmer/dashboard"><Sprout size={23} />AgriFlow</Link>
      <div className="aw-sidebar-label">Farmer workspace</div>
      <nav aria-label="Farmer navigation">
        {navigation.map(section => <NavLink key={section.path} to={'/farmer/' + section.path}>
          <section.icon size={17} />{section.label}
        </NavLink>)}
      </nav>
      <div className="aw-profile">
        <Avatar name={name} />
        <span><strong>{name}</strong><small>{profile?.farmerProfile?.farmName ?? 'Farmer'}</small></span>
        <button type="button" className="aw-icon-button" aria-label="Sign out" onClick={() => {
          logout();
          navigate('/login', { replace: true });
        }}><LogOut size={17} /></button>
      </div>
    </aside>
    <div className="fw-main">
      <header className="aw-topbar">
        <div className="aw-breadcrumb"><Link to="/farmer/dashboard">Farmer workspace</Link><span>/</span>{current?.label}</div>
        <OrderSearch key={activeSearch} initialSearch={activeSearch} />
        <Link className="aw-icon-button" to="/farmer/orders?status=ToConfirm" aria-label="Orders needing attention" title="Orders needing attention"><Bell size={17} /></Link>
        <time>{today}</time>
      </header>
      <Outlet />
    </div>
  </div>;
}

function OrderSearch({ initialSearch }: { initialSearch: string }) {
  const [search, setSearch] = useState(initialSearch);
  const navigate = useNavigate();
  return <form className="aw-header-search" role="search" onSubmit={event => {
    event.preventDefault();
    const query = new URLSearchParams({ status: 'All' });
    if (search.trim()) query.set('search', search.trim());
    navigate('/farmer/orders?' + query.toString());
  }}>
    <SearchField label="Search orders…" value={search} onChange={setSearch} />
  </form>;
}

export function FarmerSection() {
  const { pathname } = useLocation();
  const section = navigation.find(item => pathname === '/farmer/' + item.path);
  if (!section) return null;
  return <main className="aw-content">
    <header className="aw-page-heading aw-person">
      <span className="aw-symbol aw-green"><section.icon size={22} /></span><h1>{section.label}</h1>
    </header>
    <section className="aw-card"><p className="aw-muted">This section is currently unavailable.</p></section>
  </main>;
}
