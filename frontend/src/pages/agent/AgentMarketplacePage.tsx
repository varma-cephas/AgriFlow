import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AgentLayout } from '../../components/agent/AgentLayout';
import { agentApi } from '../../api/agentApi';
import type { AssignedFarmerRow } from '../../types/agent';
import { FarmerListings } from '../farmer/FarmerListings';
import { FarmerOrders } from '../farmer/FarmerOrders';

/*
 * Marketplace   /agent/marketplace?farmer=ID&tab=listings|orders
 * An agent sells for the farms assigned to them: the farm's own listings and orders screens,
 * acting on the farm's behalf (every change is in the audit log as "on behalf of").
 */

type Tab = 'listings' | 'orders';

export const AgentMarketplacePage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [farmers, setFarmers] = useState<AssignedFarmerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    agentApi
      .getMyFarmers()
      .then((rows) => !cancelled && setFarmers(rows))
      .catch((err: any) => !cancelled && setError(err.response?.data?.message || 'Unable to load your farmers.'));
    return () => {
      cancelled = true;
    };
  }, []);

  const tab: Tab = params.get('tab') === 'orders' ? 'orders' : 'listings';
  const requested = Number(params.get('farmer'));
  const farmer = farmers?.find((f) => f.farmerId === requested) ?? farmers?.[0];

  const update = (changes: Record<string, string>) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      Object.entries(changes).forEach(([key, value]) => next.set(key, value));
      if ('farmer' in changes) next.delete('status');      // order filter belongs to the previous farm
      return next;
    });

  return (
    <AgentLayout breadcrumb="Marketplace">
      <div className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Marketplace</h1>
            <p className="mt-1 text-sm text-slate-500">
              Sell for the farms you look after: open their harvests for orders, confirm and dispatch orders.
            </p>
          </div>
          {farmers && farmers.length > 0 && (
            <label className="text-xs font-semibold text-slate-600">
              Farm
              <select
                value={farmer?.farmerId ?? ''}
                onChange={(e) => update({ farmer: e.target.value })}
                className="mt-1 block w-full min-w-[260px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              >
                {farmers.map((f) => (
                  <option key={f.farmerId} value={f.farmerId}>
                    {f.farmName} · {f.fullName}
                    {f.ordersToConfirmCount > 0 ? ` (${f.ordersToConfirmCount} to confirm)` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {!error && !farmers && <p className="text-sm text-slate-500">Loading your farmers…</p>}
        {farmers && farmers.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            No farms are assigned to you yet. Ask an administrator to assign farms.
          </p>
        )}

        {farmer && (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Marketplace section">
              {(
                [
                  ['listings', 'Listings'],
                  ['orders', 'Sales & orders'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  onClick={() => update({ tab: key, farmer: String(farmer.farmerId) })}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    tab === key
                      ? 'bg-agri-700 text-white shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* key: a fresh screen per farm, so nothing from the previous farm stays on screen */}
            {tab === 'listings' ? (
              <FarmerListings key={`l-${farmer.farmerId}`} farmerId={farmer.farmerId} />
            ) : (
              <FarmerOrders key={`o-${farmer.farmerId}`} farmerId={farmer.farmerId} />
            )}
          </>
        )}
      </div>
    </AgentLayout>
  );
};
