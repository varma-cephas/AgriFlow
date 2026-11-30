import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Info, Link as LinkIcon, Search, X } from 'lucide-react';
import { adminAssignmentsApi } from '../../api/adminAssignmentsApi';
import type { AgentAssignments, AssignmentsOverview } from '../../types/admin';

/*
 * D4.1 · Pop-up · Assign farmers
 * - Opened from a table row: fixed to that agent ("Manage farmers" / "Assign farmers").
 * - Opened from the header: an agent dropdown comes first.
 * Ticking a farmer of another agent moves them; unticking one of this agent's farmers removes them.
 */

interface AssignFarmersModalProps {
  overview: AssignmentsOverview;
  agent: AgentAssignments | null;
  onSaved: (summary: string) => void;
  onRefresh: () => void;
  onClose: () => void;
}

interface FarmerRow {
  farmerId: number;
  fullName: string;
  farmName: string;
  district: string;
  currentAgentId: number | null;
  currentAgentName: string | null;
}

const SEARCH_THRESHOLD = 8;

const selectClass =
  'w-full appearance-none rounded-[10px] border border-[#DDE5DE] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#1B2B22] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45] cursor-pointer';

function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// This agent's farmers + unassigned farmers in the agent's district start ticked ("assign by area").
function initialChecked(rows: FarmerRow[], agent: AgentAssignments | undefined): Set<number> {
  if (!agent) return new Set();
  return new Set(
    rows
      .filter(
        (r) =>
          r.currentAgentId === agent.id ||
          (agent.isActive && r.currentAgentId === null && sameText(r.district, agent.district))
      )
      .map((r) => r.farmerId)
  );
}

export const AssignFarmersModal: React.FC<AssignFarmersModalProps> = ({
  overview,
  agent: fixedAgent,
  onSaved,
  onRefresh,
  onClose,
}) => {
  const allRows = useMemo<FarmerRow[]>(
    () => [
      ...overview.agents.flatMap((a) =>
        a.farmers.map((f) => ({
          farmerId: f.farmerId,
          fullName: f.fullName,
          farmName: f.farmName,
          district: f.district,
          currentAgentId: a.id,
          currentAgentName: a.fullName,
        }))
      ),
      ...overview.unassignedFarmers.map((f) => ({
        farmerId: f.farmerId,
        fullName: f.fullName,
        farmName: f.farmName,
        district: f.district,
        currentAgentId: null,
        currentAgentName: null,
      })),
    ],
    [overview]
  );

  const activeAgents = overview.agents.filter((a) => a.isActive);

  const [agentId, setAgentId] = useState<number | null>(fixedAgent?.id ?? null);
  const agent = overview.agents.find((a) => a.id === agentId);

  const [checked, setChecked] = useState<Set<number>>(() => initialChecked(allRows, fixedAgent ?? undefined));
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chooseAgent = (value: string) => {
    const id = value ? Number(value) : null;
    setAgentId(id);
    setChecked(initialChecked(allRows, overview.agents.find((a) => a.id === id)));
    setError(null);
  };

  // Order: this agent's farmers, unassigned (same district first), then other agents' farmers
  const orderedRows = useMemo(() => {
    const rank = (r: FarmerRow) => {
      if (agent && r.currentAgentId === agent.id) return 0;
      if (r.currentAgentId === null) return agent && sameText(r.district, agent.district) ? 1 : 2;
      return 3;
    };
    return [...allRows].sort((a, b) => rank(a) - rank(b) || a.fullName.localeCompare(b.fullName));
  }, [allRows, agent]);

  const term = search.trim().toLowerCase();
  const visibleRows = term
    ? orderedRows.filter((r) =>
        [r.fullName, r.farmName, r.district, r.currentAgentName ?? ''].some((v) => v.toLowerCase().includes(term))
      )
    : orderedRows;

  const toAssign = agent
    ? allRows.filter((r) => checked.has(r.farmerId) && r.currentAgentId !== agent.id)
    : [];
  const moves = toAssign.filter((r) => r.currentAgentId !== null);
  const toRemove = agent
    ? allRows.filter((r) => r.currentAgentId === agent.id && !checked.has(r.farmerId))
    : [];
  const hasChanges = toAssign.length > 0 || toRemove.length > 0;

  const toggle = (row: FarmerRow) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(row.farmerId)) next.delete(row.farmerId);
      else next.add(row.farmerId);
      return next;
    });
  };

  const handleSave = async () => {
    if (!agent) return setError('Choose an agent first.');
    if (!hasChanges) return;

    setSubmitting(true);
    setError(null);

    const parts: string[] = [];
    let savedSomething = false;

    try {
      if (toAssign.length > 0) {
        const result = await adminAssignmentsApi.assignFarmers({
          agentId: agent.id,
          farmerIds: toAssign.map((r) => r.farmerId),
        });
        savedSomething = true;

        const added = result.results.filter((r) => r.status === 'New').length;
        const moved = result.results.filter((r) => r.status === 'Moved');
        const unchanged = result.results.filter((r) => r.status === 'Unchanged').length;

        if (added > 0) parts.push(`${added} assigned`);
        if (moved.length > 0) {
          const from = [...new Set(moved.map((m) => m.previousAgentName).filter(Boolean))];
          parts.push(`${moved.length} moved${from.length === 1 ? ` from ${from[0]}` : ''}`);
        }
        if (unchanged > 0) parts.push(`${unchanged} unchanged`);
      }

      let removed = 0;
      for (const row of toRemove) {
        await adminAssignmentsApi.removeAssignment(row.farmerId);
        savedSomething = true;
        removed++;
      }
      if (removed > 0) parts.push(`${removed} removed`);

      onSaved(`${agent.fullName}: ${parts.join(' · ')}.`);
    } catch (err: any) {
      const message = err.response?.data?.message || 'Unable to save the assignments. Please try again.';
      if (savedSomething) {
        setError(`${message} Some changes were already saved – the list has been refreshed.`);
        onRefresh();
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!submitting) onClose();
  };

  const saveLabel = submitting
    ? 'Saving…'
    : toRemove.length > 0
      ? 'Save changes'
      : toAssign.length > 0
        ? `Assign ${plural(toAssign.length, 'farmer')}`
        : 'Assign farmers';

  const title = fixedAgent ? `Assign farmers to ${fixedAgent.fullName}` : 'Assign farmers';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F3323]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-farmers-title"
        className="relative w-full max-w-[600px] max-h-[calc(100vh-2rem)] flex flex-col rounded-2xl bg-white p-7 shadow-[0_2px_8px_rgba(15,51,31,0.06)]"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute right-6 top-6 text-[#637169] hover:text-[#1B2B22] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-start gap-4 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#E3F1E7] text-[#1E6B45] flex items-center justify-center shrink-0">
            <LinkIcon className="w-5 h-5" />
          </div>
          <div>
            <h3 id="assign-farmers-title" className="text-xl font-bold text-[#1B2B22]">
              {title}
            </h3>
            <p className="mt-1.5 text-sm text-[#637169] leading-relaxed">
              {agent
                ? `Agent · ${agent.district ?? 'No district'}. They'll be able to act for the farmers you tick.`
                : 'Choose an agent, then tick the farmers they will act for.'}
            </p>
          </div>
        </div>

        {/* Agent picker (header button only) */}
        {!fixedAgent && (
          <div className="mt-5">
            <label htmlFor="af-agent" className="block text-sm font-semibold text-[#1B2B22] mb-1.5">
              Agent <span className="text-[#B3392F]">*</span>
            </label>
            <div className="relative">
              <select
                id="af-agent"
                value={agentId ?? ''}
                onChange={(e) => chooseAgent(e.target.value)}
                className={selectClass}
              >
                <option value="">Choose an agent</option>
                {activeAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName} · {a.district ?? 'No district'} · {plural(a.farmerCount, 'farmer')}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-[#637169] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        )}

        {agent && !agent.isActive && (
          <p className="mt-5 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
            {agent.fullName} is suspended. You can only remove farmers from this agent.
          </p>
        )}

        {/* Farmer list */}
        {agent && (
          <>
            {allRows.length > SEARCH_THRESHOLD && (
              <div className="relative mt-5">
                <Search className="w-4 h-4 text-[#637169] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search farmer, farm, district or agent…"
                  aria-label="Search farmers"
                  className="w-full rounded-[10px] border border-[#DDE5DE] bg-white pl-10 pr-3 py-2.5 text-sm placeholder:text-[#637169] focus:border-[#1E6B45] focus:outline-none focus:ring-1 focus:ring-[#1E6B45]"
                />
              </div>
            )}

            <div className="mt-5 -mx-1 px-1 flex-1 min-h-0 overflow-y-auto space-y-3">
              {visibleRows.map((row) => {
                const isChecked = checked.has(row.farmerId);
                const isOwn = row.currentAgentId === agent.id;
                const disabled = submitting || (!agent.isActive && !isOwn);
                const note = isOwn
                  ? 'assigned to this agent'
                  : row.currentAgentName
                    ? `currently ${row.currentAgentName}`
                    : 'no agent';

                return (
                  <label
                    key={row.farmerId}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 transition ${
                      isChecked ? 'border-[#1E6B45] bg-[#EEF7F0]' : 'border-[#DDE5DE] bg-white hover:bg-[#F5F8F5]'
                    } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={disabled}
                      onChange={() => toggle(row)}
                      className="sr-only peer"
                    />
                    <span
                      aria-hidden="true"
                      className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-[#1E6B45] peer-focus-visible:ring-offset-1 ${
                        isChecked ? 'bg-[#1E6B45] border-[#1E6B45] text-white' : 'bg-white border-[#C9D3CB]'
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#1B2B22] truncate">{row.fullName}</span>
                      <span className="block text-xs text-[#637169] truncate">
                        {row.farmName} · {row.district} · {note}
                      </span>
                    </span>
                  </label>
                );
              })}

              {visibleRows.length === 0 && (
                <p className="py-8 text-center text-sm text-[#637169]">
                  {allRows.length === 0 ? 'There are no farmers yet.' : 'No farmers match your search.'}
                </p>
              )}
            </div>

            {/* One agent at a time */}
            {moves.length > 0 && (
              <div className="mt-5 rounded-xl border border-[#C7D8F3] bg-[#E4EDFB] px-4 py-3 flex items-start gap-3">
                <Info className="w-5 h-5 text-[#2558A8] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#1B2B22]">A farmer can have one agent at a time</p>
                  <p className="mt-1 text-xs text-[#637169] leading-relaxed">
                    {moves.length === 1
                      ? `Assigning ${moves[0].fullName} would move them from ${moves[0].currentAgentName} to ${agent.fullName}.`
                      : `Assigning ${moves
                          .slice(0, 3)
                          .map((m) => `${m.fullName} (from ${m.currentAgentName})`)
                          .join(', ')}${moves.length > 3 ? ` and ${moves.length - 3} more` : ''} would move them to ${agent.fullName}.`}
                  </p>
                </div>
              </div>
            )}

            {toRemove.length > 0 && (
              <p className="mt-3 rounded-xl bg-[#FFF3D6] px-4 py-3 text-sm text-[#9A6B12]">
                {toRemove.length === 1
                  ? `${toRemove[0].fullName} will be removed from ${agent.fullName} and will have no agent.`
                  : `${plural(toRemove.length, 'farmer')} will be removed from ${agent.fullName} and will have no agent.`}
              </p>
            )}
          </>
        )}

        {error && <div className="mt-5 rounded-xl bg-[#FBE6E3] px-4 py-3 text-sm text-[#B3392F]">{error}</div>}

        <div className="mt-7 flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-[10px] border border-[#DDE5DE] bg-white px-5 py-2.5 text-sm font-semibold text-[#1B2B22] hover:bg-[#F5F8F5] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={submitting || !agent || !hasChanges}
            className="rounded-[10px] bg-[#1E6B45] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#185A3A] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
