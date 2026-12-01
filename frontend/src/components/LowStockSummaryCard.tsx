import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface LowStockItem {
  seedStockId: number;
  farmerId: number;
  farmerName: string;
  cropName: string;
  variety: string;
  quantity: number;
  unit: string;
}

interface LowStockSummaryCardProps {
  lowStockCount: number;
  items: LowStockItem[];
}

export const LowStockSummaryCard: React.FC<LowStockSummaryCardProps> = ({
  lowStockCount,
  items,
}) => {
  if (lowStockCount === 0) return null;

  return (
    <div className="rounded-2xl bg-gradient-to-br from-red-50 to-red-50/40 border-2 border-red-200 p-5 overflow-hidden">
      <div className="flex items-start gap-3">
        <div className="w-12 h-12 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-6 h-6 text-red-600" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2">
            <h3 className="text-lg font-bold text-red-900">Low Stock Alert</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-red-200 px-2 py-0.5 text-xs font-bold text-red-900">
              {lowStockCount}
            </span>
          </div>

          <p className="text-sm text-red-700 mt-1">
            {lowStockCount === 1
              ? '1 seed stock item is at or below 10 units'
              : `${lowStockCount} seed stock items are at or below 10 units`}
          </p>

          {items.length > 0 && (
            <div className="mt-3 space-y-2">
              {items.slice(0, 3).map((item) => (
                <div
                  key={item.seedStockId}
                  className="text-xs bg-white/60 rounded border border-red-100 px-2 py-1.5"
                >
                  <p className="font-semibold text-red-900">
                    {item.cropName} · {item.variety}
                  </p>
                  <p className="text-red-700 text-[11px] mt-0.5">
                    {item.farmerName} · {item.quantity} {item.unit} left
                  </p>
                </div>
              ))}
              {items.length > 3 && (
                <p className="text-xs text-red-600 font-semibold italic">
                  +{items.length - 3} more item{items.length - 3 === 1 ? '' : 's'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
