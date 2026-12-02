import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminAuditLogApi, type AdminAuditLogItem } from '../../api/adminAuditLogApi';

export function RecentAuditActivityCard() {
  const [items, setItems] = useState<AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminAuditLogApi
      .getRecentActivity(6)
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">Recent Platform Activity</h2>
        <Link
          to="/admin/audit-logs"
          className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
        >
          View full log →
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading recent activity...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">No audit events recorded yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
              <div>
                <p className="font-medium text-slate-900">
                  {item.action}{' '}
                  <span className="font-normal text-slate-600">by {item.actorName}</span>
                </p>
                {item.summary && <p className="text-xs text-slate-500">{item.summary}</p>}
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                  item.result === 'Blocked'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {item.result}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}