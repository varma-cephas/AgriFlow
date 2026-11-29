import { ArrowRight, CircleCheck, Clock, PackageCheck, Truck, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { farmerOrdersApi, farmerOrdersError } from '../../api/farmerOrdersApi';
import { useAuth } from '../../context/AuthContext';
import { Badge, dateLabel, useAgentQuery } from '../agent/agentUi';

const loadOrders = (signal: AbortSignal) => farmerOrdersApi.list('All', undefined, signal);
const rwf = (amount: number) => 'RWF ' + amount.toLocaleString('en-RW');
const orderPath = (status: string) => '/farmer/orders?status=' + status;
const metrics = [
  { name: 'To confirm', filter: 'ToConfirm', count: 'toConfirm', icon: Truck, tone: 'blue', note: 'Awaiting your confirmation' },
  { name: 'Confirmed', filter: 'Confirmed', count: 'confirmed', icon: CircleCheck, tone: 'green', note: 'Ready to dispatch' },
  { name: 'Dispatched', filter: 'Dispatched', count: 'dispatched', icon: PackageCheck, tone: 'amber', note: 'Awaiting delivery' },
  { name: 'Delivered', filter: 'Delivered', count: 'delivered', icon: CircleCheck, tone: 'purple', note: 'Delivered to buyers' },
] as const;

export function FarmerDashboard() {
  const { user, profile } = useAuth();
  const farm = profile?.farmerProfile;
  const verification = farm?.verificationStatus ?? user?.verificationStatus;
  const { data, error, retry } = useAgentQuery(loadOrders);
  const waiting = data?.counts.toConfirm;
  const upcoming = data?.orders
    .filter(order => order.deliverBy && ['Placed', 'Reserved', 'Confirmed', 'Dispatched'].includes(order.status))
    .sort((a, b) => (a.deliverBy ?? '').localeCompare(b.deliverBy ?? ''))
    .slice(0, 5);
  const [firstName] = (user?.fullName ?? 'Farmer').trim().split(/\s+/);

  return <main className="aw-content">
    <section className="aw-hero">
      <div>
        <p className="aw-eyebrow">Farm overview</p>
        <h1>Welcome, {firstName}</h1>
        <p>{[farm?.farmName, farm?.district, farm?.province].filter(Boolean).join(' · ')}</p>
        <div className="aw-actions">
          <Link className="aw-button" to="/farmer/orders"><Truck size={16} /> Sales &amp; orders</Link>
        </div>
      </div>
      <Link className="aw-next" to={orderPath('ToConfirm')}>
        <span className="aw-symbol"><Truck size={19} /></span>
        <span><strong>{waiting ? waiting + (waiting === 1 ? ' item waiting' : ' items waiting') + ' for confirmation' : waiting === 0 ? 'No items waiting for confirmation' : 'Orders to confirm'}</strong>
          {data && <small>{rwf(data.totals.toConfirmValueRwf)} to confirm</small>}</span>
      </Link>
    </section>

    {verification && verification !== 'Verified' && <div className="aw-notice">
      <Clock size={18} /><div><strong>Farm verification is {verification.toLowerCase()}</strong>
        <p><Link className="aw-text-link" to="/pending">View verification status <ArrowRight size={14} /></Link></p></div>
    </div>}
    {error ? <div className="aw-card aw-empty" role="alert">{farmerOrdersError(error)} <button type="button" className="aw-button" onClick={retry}>Retry</button></div> : !data ?
      <p className="aw-card aw-empty" role="status">Loading sales activity…</p> : <>
      <div className="aw-metrics">
        {metrics.slice(0, 3).map(metric => <Link className="aw-card aw-metric" key={metric.count} to={orderPath(metric.filter)}>
          <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={19} /></span>
          <strong>{data.counts[metric.count]}</strong><span>{metric.name}</span><small>{metric.note}</small>
        </Link>)}
        <div className="aw-card aw-metric">
          <span className="aw-symbol aw-purple"><Wallet size={19} /></span><strong>{rwf(data.totals.paidThisMonthRwf)}</strong><span>Paid this month</span>
        </div>
      </div>
      <div className="aw-dashboard-grid">
        <section className="aw-card">
          <h2>Order pipeline</h2><p className="aw-muted">Order items by fulfilment status</p>
          <div className="fw-bars">
            {metrics.map(metric => <Link to={orderPath(metric.filter)} key={metric.count}>
              <span>{metric.name}</span><span className="aw-progress"><progress value={data.counts[metric.count]} max={Math.max(data.counts.total, 1)} aria-label={metric.name} /></span><strong>{data.counts[metric.count]}</strong>
            </Link>)}
          </div>
        </section>
        <section className="aw-card">
          <div className="aw-heading-row"><h2>Needs your attention</h2><Badge tone="amber">{data.counts.toConfirm + data.counts.confirmed} items</Badge></div>
          {metrics.slice(0, 2).filter(metric => data.counts[metric.count] > 0).map(metric => <Link key={metric.count} className="aw-attention" to={orderPath(metric.filter)}>
            <span className={'aw-symbol aw-' + metric.tone}><metric.icon size={17} /></span>
            <span><strong>{data.counts[metric.count]} {metric.name.toLowerCase()}</strong><small>{metric.note}</small></span>
            <span className="aw-attention-view">Review <ArrowRight className="inline" size={13} /></span>
          </Link>)}
          {!data.counts.toConfirm && !data.counts.confirmed && <p className="aw-empty">You’re all caught up.</p>}
        </section>
      </div>
      <section className="aw-card">
        <div className="aw-heading-row"><div><h2>Scheduled deliveries</h2><p className="aw-muted">Open orders with a delivery date</p></div>
          <Link className="aw-text-link" to={orderPath('All')}>View orders <ArrowRight size={15} /></Link>
        </div>
        {upcoming?.length ? <div className="aw-table-wrap mt-3" tabIndex={0} role="region" aria-label="Scheduled deliveries">
          <table className="aw-table">
            <thead><tr>{['Order', 'Buyer', 'Listing', 'Deliver by', 'Status'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{upcoming.map(order => <tr key={order.itemId}>
              <td><Link className="aw-text-link" to={orderPath('All') + '&search=' + encodeURIComponent(order.orderNumber)}>{order.orderNumber}</Link></td>
              <td>{order.buyer.business}<small>{order.buyer.city}</small></td>
              <td>{order.item.listingCode}</td><td>{order.deliverBy && dateLabel(order.deliverBy)}</td>
              <td><Badge tone={order.status === 'Placed' ? 'amber' : order.status === 'Confirmed' ? 'green' : 'blue'}>{order.status === 'Placed' ? 'To confirm' : order.status}</Badge></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="aw-empty">No deliveries scheduled.</p>}
      </section>
    </>}
  </main>;
}
