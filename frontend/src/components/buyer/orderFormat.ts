// Formatting and colour helpers shared by My orders and Order details.

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function unitLabel(unit: string, qty: number): string {
  if (qty === 1 || unit.endsWith('s')) return unit;
  return `${unit}s`;
}

// "28 crates"
export function qtyWithUnit(qty: number, unit: string): string {
  return `${formatQty(qty)} ${unitLabel(unit, qty)}`;
}

export function formatRwf(amount: number): string {
  return `RWF ${Math.round(amount).toLocaleString('en-US')}`;
}

export const cardClass = 'rounded-2xl bg-white border border-[#DDE5DE] shadow-[0_2px_8px_rgba(15,51,31,0.06)]';

export const STATUS_TONES: Record<string, { pill: string; dot: string }> = {
  Reserved: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Placed: { pill: 'bg-[#E4EDFB] text-[#2558A8]', dot: 'bg-[#2558A8]' },
  Confirmed: { pill: 'bg-[#E3F1E7] text-[#1E6B45]', dot: 'bg-[#1E6B45]' },
  Dispatched: { pill: 'bg-[#FFF3D6] text-[#9A6B12]', dot: 'bg-[#9A6B12]' },
  Delivered: { pill: 'bg-[#EFE9FB] text-[#6B46C1]', dot: 'bg-[#6B46C1]' },
  Cancelled: { pill: 'bg-[#FBE6E3] text-[#B3392F]', dot: 'bg-[#B3392F]' },
};

const CROP_TONES = [
  'bg-[#FFF3D6] text-[#9A6B12]',
  'bg-[#FBE6E3] text-[#B3392F]',
  'bg-[#E3F1E7] text-[#1E6B45]',
  'bg-[#E4EDFB] text-[#2558A8]',
  'bg-[#EFE9FB] text-[#6B46C1]',
];

export function cropTone(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CROP_TONES[hash % CROP_TONES.length];
}
