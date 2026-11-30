import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface LowStockWarningProps {
  quantity: number;
  unit: string;
  variety: string;
  cropName: string;
}

export const LowStockWarning: React.FC<LowStockWarningProps> = ({
  quantity,
  unit,
  variety,
  cropName,
}) => {
  if (quantity > 10) return null;

  return (
    <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 flex items-start gap-2 text-xs">
      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
      <div className="text-red-800">
        <p className="font-semibold">Low stock alert</p>
        <p className="text-red-700 mt-0.5">
          Only {quantity} {unit} of {cropName} · {variety} remaining.
        </p>
      </div>
    </div>
  );
};
