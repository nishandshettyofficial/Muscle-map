import { MUSCLE_GROUPS } from "@/data/muscles";

interface MuscleSidebarProps {
  selectedMuscleId: string | null;
  onSelectMuscle: (muscleId: string | null) => void;
}

export function MuscleSidebar({
  selectedMuscleId,
  onSelectMuscle,
}: MuscleSidebarProps) {
  return (
    <aside
      aria-label="Muscle groups"
      className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800/80 bg-[#0c0c0e] flex flex-col"
    >
      <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-800/60 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Muscle Groups
        </h2>
        <span className="font-mono text-[11px] text-zinc-600">
          {MUSCLE_GROUPS.length}
        </span>
      </div>

      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 divide-y divide-zinc-800/40 lg:overflow-y-auto">
        {MUSCLE_GROUPS.map((muscle) => {
          const isSelected = selectedMuscleId === muscle.id;
          return (
            <li
              key={muscle.id}
              className="border-r lg:border-r-0 border-zinc-800/40"
            >
              <button
                type="button"
                onClick={() =>
                  onSelectMuscle(isSelected ? null : muscle.id)
                }
                aria-pressed={isSelected}
                className={`w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left text-sm transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-emerald-500/10 text-emerald-400"
                    : "text-zinc-300 hover:bg-zinc-900/60 hover:text-zinc-100"
                }`}
              >
                <span className="font-medium tracking-tight flex items-center gap-2.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors ${
                      isSelected ? "bg-emerald-400" : "bg-transparent"
                    }`}
                    aria-hidden="true"
                  />
                  {muscle.name}
                </span>
                <span
                  className={`text-[11px] hidden sm:inline lg:inline ${
                    isSelected ? "text-emerald-500/80" : "text-zinc-600"
                  }`}
                >
                  {muscle.region}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
