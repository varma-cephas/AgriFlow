import React, { useEffect, useState } from 'react';
import { Users, X } from 'lucide-react';
import { adminVerificationApi } from '../../api/adminVerificationApi';
import type { AgentOption } from '../../types/admin';

// D2b.2 – "Ask an agent to visit <farm>"

const MAX_NOTE = 500;

function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

interface AskAgentVisitModalProps {
  isOpen: boolean;
  farmerId: number;
  farmName: string;
  onClose: () => void;
  onRequested: (message: string) => void;
}

export const AskAgentVisitModal: React.FC<AskAgentVisitModalProps> = ({
  isOpen,
  farmerId,
  farmName,
  onClose,
  onRequested,
}) => {
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [agentId, setAgentId] = useState<string>('');
  const [visitBy, setVisitBy] = useState<string>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The parent mounts this modal only while it is open, so form state starts fresh each time.
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    adminVerificationApi
      .getAgents()
      .then((list) => {
        if (!active) return;
        setAgents(list);
        if (list.length === 1) setAgentId(String(list[0].id));
      })
      .catch((err: any) => {
        if (active) setError(err.response?.data?.message || 'Unable to load agents.');
      })
      .finally(() => {
        if (active) setLoadingAgents(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!agentId) {
      setError('Choose an agent.');
      return;
    }
    if (!visitBy) {
      setError('Choose the date the visit should happen by.');
      return;
    }
    if (visitBy < todayIso()) {
      setError('The visit date cannot be in the past.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await adminVerificationApi.requestFarmVisit(farmerId, {
        agentId: Number(agentId),
        visitBy,
        note: note.trim() || null,
      });
      onRequested(`Visit requested: ${res.agentName} will visit ${farmName} by ${res.visitBy}.`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to request the visit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const fieldClass =
    'w-full rounded-[10px] border border-[#DDE5DE] bg-white px-4 py-3 text-sm text-[#1B2B22] placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-[600px] rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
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
          <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-[#1B2B22]">Ask an agent to visit {farmName}</h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              The agent checks the farm in person. The farm is verified when they confirm the visit.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="visit-agent" className="block mb-2 text-xs font-semibold text-[#1B2B22]">
              Agent <span className="text-[#B3392F]">*</span>
            </label>
            <select
              id="visit-agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              disabled={loadingAgents}
              className={`${fieldClass} cursor-pointer`}
            >
              <option value="">{loadingAgents ? 'Loading agents...' : 'Choose an agent'}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.jobTitle ? `${a.fullName} · ${a.jobTitle}` : a.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="visit-by" className="block mb-2 text-xs font-semibold text-[#1B2B22]">
              Visit by <span className="text-[#B3392F]">*</span>
            </label>
            <input
              id="visit-by"
              type="date"
              min={todayIso()}
              value={visitBy}
              onChange={(e) => setVisitBy(e.target.value)}
              className={fieldClass}
            />
          </div>
        </div>

        <label htmlFor="visit-note" className="block mt-4 mb-2 text-xs font-semibold text-[#1B2B22]">
          Note for the agent
        </label>
        <textarea
          id="visit-note"
          rows={3}
          maxLength={MAX_NOTE}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Please confirm the parcel matches the UPI and the crops listed."
          className={`${fieldClass} resize-none`}
        />

        {error && (
          <div className="mt-3 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>
        )}

        <div className="mt-6 flex justify-end gap-2.5">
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
            onClick={handleSubmit}
            disabled={submitting || loadingAgents}
            className="rounded-[10px] bg-[#1E6B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F3323] transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Requesting...' : 'Request visit'}
          </button>
        </div>
      </div>
    </div>
  );
};
