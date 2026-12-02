import React, { useState } from 'react';
import { EyeOff, X } from 'lucide-react';
import { adminModerationApi, moderationError } from '../../api/adminModerationApi';
import type { HideListingResponse, ModerationListing } from '../../types/moderation';

// "Hide listing L-109?" pop-up with a required reason shared with the farm

const MAX_REASON = 500;

interface HideListingModalProps {
  listing: ModerationListing;
  onHidden: (result: HideListingResponse) => void;
  onClose: () => void;
}

export const HideListingModal: React.FC<HideListingModalProps> = ({ listing, onHidden, onClose }) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = reason.trim();

  const handleConfirm = async () => {
    if (!trimmed) {
      setError('Please give a reason. It is shared with the farm.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await adminModerationApi.hideListing(listing.id, trimmed);
      onHidden(result);
    } catch (err) {
      setError(moderationError(err, 'Unable to hide this listing. Please try again.'));
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hide-listing-title"
        className="relative w-full max-w-[560px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#FBE6E3] text-[#B3392F] flex items-center justify-center shrink-0">
            <EyeOff className="w-5 h-5" />
          </div>
          <div>
            <h3 id="hide-listing-title" className="text-xl font-bold text-[#1B2B22]">
              Hide listing {listing.listingCode}?
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {listing.farmName}&rsquo;s {listing.crop} listing will disappear from the marketplace. Existing
              reservations and orders stay as they are.
            </p>
          </div>
        </div>

        <label htmlFor="hide-reason" className="block mt-5 mb-2 text-xs font-semibold text-[#1B2B22]">
          Reason (shared with the farm) <span className="text-[#B3392F]">*</span>
        </label>
        <textarea
          id="hide-reason"
          rows={3}
          maxLength={MAX_REASON}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Quantity doesn't match the farm's recorded harvest."
          className="w-full rounded-[10px] border border-[#DDE5DE] px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] resize-none"
        />
        <p className="mt-1 text-right text-[11px] text-[#637169]">
          {reason.length}/{MAX_REASON}
        </p>

        {error && <div className="mt-2 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-4 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] transition cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || !trimmed}
            className="rounded-[10px] bg-[#B3392F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#962E26] transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting ? 'Hiding...' : 'Hide listing'}
          </button>
        </div>
      </div>
    </div>
  );
};
