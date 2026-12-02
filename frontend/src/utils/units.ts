// Helpers for listing selling units such as "Crate (25 kg)", "Bag (50 kg)", "kg" or "Tonne".

const sizedUnit = /^(.+?)\s*\(\s*(\d+(?:\.\d+)?)\s*kg\s*\)$/i;

/** Kilograms in one unit, or null when the unit has no known weight. */
export function unitSizeKg(unit: string | null | undefined): number | null {
  if (!unit) return null;
  const match = sizedUnit.exec(unit.trim());
  if (match) return Number(match[2]);
  if (/^kg$/i.test(unit.trim())) return 1;
  if (/^(t|tonnes?)$/i.test(unit.trim())) return 1000;
  return null;
}

/** Short plural name for a quantity: "crates", "bag", "kg", "tonnes". */
export function unitName(unit: string | null | undefined, quantity: number): string {
  if (!unit) return '';
  const trimmed = unit.trim();
  const base = (sizedUnit.exec(trimmed)?.[1] ?? trimmed).toLowerCase();
  if (base === 'kg' || base === 't') return base;
  return quantity === 1 || base.endsWith('s') ? base : `${base}s`;
}

/** Longer description used in hints: "crates of 25 kg". */
export function unitDescription(unit: string | null | undefined, quantity: number): string {
  if (!unit) return '';
  const match = sizedUnit.exec(unit.trim());
  return match ? `${unitName(unit, quantity)} of ${match[2]} kg` : unitName(unit, quantity);
}

/** Weight in tonnes for a quantity, or null when the unit weight is unknown. */
export function toTonnes(unit: string | null | undefined, quantity: number): number | null {
  const size = unitSizeKg(unit);
  return size === null ? null : (quantity * size) / 1000;
}
