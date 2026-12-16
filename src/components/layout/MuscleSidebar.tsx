"use client";

import { useState } from "react";
import { ANATOMY_MANIFEST } from "@/data/anatomyManifest";
import type { MuscleGroupId } from "@/types/muscle";

interface MuscleSidebarProps {
  selectedSubdivisionId: string | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
}

export function MuscleSidebar({
  selectedSubdivisionId,
  onSelectSubdivision,
}: MuscleSidebarProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<MuscleGroupId>>(
    () => new Set<MuscleGroupId>(["chest", "shoulders", "biceps", "triceps"])
  );

  const toggleGroup = (groupId: MuscleGroupId) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  return (
    <aside
      aria-label="Muscle groups and anatomical subdivisions"
      className="order-2 w-full lg:order-1 lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/80 bg-[#0c0c0e] flex flex-col lg:overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-800/60 flex items-center justify-between shrink-0">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Anatomy
        </h2>
        <span className="font-mono text-[11px] text-zinc-600">
          {ANATOMY_MANIFEST.length} groups
        </span>
      </div>

      <ul className="divide-y divide-zinc-800/40 overflow-y-auto max-h-64 lg:max-h-none flex-1">
        {ANATOMY_MANIFEST.map((group) => {
          const isExpanded = expandedGroups.has(group.id);
          const hasSelected = group.subdivisions.some(
            (s) => s.id === selectedSubdivisionId
          );

          return (
            <li key={group.id}>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isExpanded}
                className={`w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                  hasSelected
                    ? "text-zinc-100 bg-zinc-900/60"
                    : "text-zinc-300 hover:bg-zinc-900/40 hover:text-zinc-100"
                }`}
              >
                <span>{group.name}</span>
                <span className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                  {group.subdivisions.length}
                  <span aria-hidden="true">{isExpanded ? "−" : "+"}</span>
                </span>
              </button>

              {isExpanded && (
                <ul className="bg-[#09090b]/60 divide-y divide-zinc-800/30 border-t border-zinc-800/40">
                  {group.subdivisions.map((sub) => {
                    const isSelected = selectedSubdivisionId === sub.id;
                    return (
                      <li key={sub.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectSubdivision(isSelected ? null : sub.id)
                          }
                          aria-pressed={isSelected}
                          className={`w-full pl-6 pr-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-zinc-800/80 text-zinc-50"
                              : "text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200"
                          }`}
                        >
                          <span className="truncate">{sub.name}</span>
                          {sub.layer === "deep" && (
                            <span className="shrink-0 rounded border border-zinc-700/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-zinc-500">
                              Deep
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
