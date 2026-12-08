import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { ratingsApi } from '../../api/ratingsApi';
import type { RateableFarm } from '../../types/rating';
import { StarPicker, Stars } from '../Stars';

/*
 * "Rate the farm" on a buyer's order: once the delivery is checked, within 30 days.
 * A rating can be changed for 7 days. Shown only when there is something to rate or a rating to see.
 */

const MAX_COMMENT = 300;
const toDate = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
const day = (iso: string) => toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const RateFarmCard: React.FC<{ orderId: number; reloadKey: number; className: string }> = ({ orderId, reloadKey, className }) => {
  const [farms, setFarms] = useState<RateableFarm[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    ratingsApi.getForOrder(orderId, controller.signal).then(setFarms).catch(() => setFarms([]));
    return () => controller.abort();
  }, [orderId, reloadKey]);

  const visible = farms.filter((f) => f.canRate || f.rating);
  if (visible.length === 0) return null;

  return (
    <div className={`${className} p-6`}>
      <h2 className="flex items-center gap-2 text-base font-bold text-[#1B2B22]">
        <Star className="w-4 h-4 text-[#E0A526]" /> Rate the farm
      </h2>
      <p className="mt-1 text-xs text-[#637169]">
        Your rating helps other buyers choose. A farm's average shows once it has 3 ratings.
      </p>
      <div className="mt-4 space-y-5">
        {visible.map((farm) => (
          <FarmRatingForm
            key={farm.farmerId}
            orderId={orderId}
            farm={farm}
            onSaved={(next) => setFarms((all) => all.map((f) => (f.farmerId === next.farmerId ? next : f)))}
          />
        ))}
      </div>
    </div>
  );
};

const FarmRatingForm: React.FC<{ orderId: number; farm: RateableFarm; onSaved: (f: RateableFarm) => void }> = ({
  orderId,
  farm,
  onSaved,
}) => {
  const [editing, setEditing] = useState(!farm.rating);
  const [stars, setStars] = useState(farm.rating?.stars ?? 0);
  const [comment, setComment] = useState(farm.rating?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stars < 1) return setError('Choose 1 to 5 stars.');
    setBusy(true);
    setError(null);
    try {
      const next = await ratingsApi.rate(orderId, farm.farmerId, stars, comment.trim() || null);
      onSaved(next);
      setEditing(false);
      setSaved(true);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to save your rating.');
    } finally {
      setBusy(false);
    }
  };

  if (!editing && farm.rating) {
    return (
      <div>
        <p className="text-sm font-semibold text-[#1B2B22]">{farm.farmName}</p>
        <div className="mt-1 flex items-center gap-2">
          <Stars value={farm.rating.stars} />
          <span className="text-xs text-[#637169]">Rated {day(farm.rating.updatedAt)}</span>
        </div>
        {farm.rating.comment && (
          <p className="mt-1 text-sm text-[#1B2B22]">
            “{farm.rating.comment}”
            {farm.rating.commentHidden && <span className="ml-1 text-xs text-[#9A6B12]">(hidden by AgriFlow)</span>}
          </p>
        )}
        {saved && <p role="status" className="mt-1 text-xs text-[#1E6B45]">Thanks, your rating is saved.</p>}
        {farm.canRate ? (
          <button type="button" onClick={() => setEditing(true)} className="mt-2 text-xs font-semibold text-[#1E6B45] hover:underline cursor-pointer">
            Change rating{farm.rateBy ? ` (until ${day(farm.rateBy)})` : ''}
          </button>
        ) : (
          farm.notPossibleReason && <p className="mt-1 text-xs text-[#637169]">{farm.notPossibleReason}</p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={save} noValidate>
      <p className="text-sm font-semibold text-[#1B2B22]">{farm.farmName}</p>
      <div className="mt-1">
        <StarPicker value={stars} onChange={setStars} disabled={busy} label={`Stars for ${farm.farmName}`} />
      </div>
      <label className="mt-2 block text-xs font-semibold text-[#1B2B22]">
        Comment (optional)
        <textarea
          value={comment}
          maxLength={MAX_COMMENT}
          rows={2}
          disabled={busy}
          onChange={(e) => setComment(e.target.value)}
          placeholder="e.g. Well graded, delivered on time."
          className="mt-1 w-full rounded-[10px] border border-[#DDE5DE] px-3 py-2 text-sm font-normal focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
        />
      </label>
      <div className="mt-1 flex items-center justify-between text-xs text-[#637169]">
        <span>{farm.rateBy ? `${farm.rating ? 'Can be changed' : 'Rate'} until ${day(farm.rateBy)}` : ''}</span>
        <span>
          {comment.length}/{MAX_COMMENT}
        </span>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-[#B3392F]">{error}</p>}
      <div className="mt-3 flex gap-2">
        {farm.rating && (
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={busy}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-[10px] bg-[#1E6B45] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#185A3A] cursor-pointer disabled:opacity-60"
        >
          {busy ? 'Saving…' : farm.rating ? 'Save rating' : 'Send rating'}
        </button>
      </div>
    </form>
  );
};
