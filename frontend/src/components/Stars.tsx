import React from 'react';
import { Star } from 'lucide-react';

// Read-only stars, e.g. ★★★★☆ for 4.2
export const Stars: React.FC<{ value: number; size?: number; label?: string }> = ({ value, size = 14, label }) => (
  <span className="inline-flex items-center gap-0.5" role="img" aria-label={label ?? `${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star
        key={n}
        size={size}
        aria-hidden="true"
        className={n <= Math.round(value) ? 'fill-[#E0A526] text-[#E0A526]' : 'fill-transparent text-[#C9D2CC]'}
      />
    ))}
  </span>
);

// Clickable 1–5 stars
export const StarPicker: React.FC<{ value: number; onChange: (n: number) => void; disabled?: boolean; label: string }> = ({
  value,
  onChange,
  disabled,
  label,
}) => (
  <div role="radiogroup" aria-label={label} className="inline-flex items-center gap-1">
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        role="radio"
        aria-checked={value === n}
        aria-label={`${n} / 5`}
        disabled={disabled}
        onClick={() => onChange(n)}
        className="p-0.5 cursor-pointer disabled:cursor-not-allowed"
      >
        <Star size={24} className={n <= value ? 'fill-[#E0A526] text-[#E0A526]' : 'fill-transparent text-[#C9D2CC] hover:text-[#E0A526]'} />
      </button>
    ))}
  </div>
);
