import { MUSCLE_GROUPS } from "@/data/muscles";

interface InfoPanelProps {
  selectedMuscleId: string | null;
  onClearSelection: () => void;
}

export function InfoPanel({
  selectedMuscleId,
  onClearSelection,
}: InfoPanelProps) {
  const selectedMuscle = selectedMuscleId
    ? MUSCLE_GROUPS.find((m) => m.id === selectedMuscleId) ?? null
    : null;

  return (
    <aside
      aria-label="Muscle information"
      className="w-full lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/80 bg-[#0c0c0e] flex flex-col"
    >
      <div className="px-5 py-3.5 border-b border-zinc-800/60 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Muscle Details
        </h2>
        {selectedMuscle && (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="p-5 flex-1 flex flex-col gap-6 overflow-y-auto">
        {selectedMuscle ? (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider">
                  {selectedMuscle.region}
                </p>
              </div>
              <h3 className="text-lg font-semibold tracking-tight text-zinc-100">
                {selectedMuscle.name}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-400">
                {selectedMuscle.description}
              </p>
            </div>

            <div className="border-t border-zinc-800/60 pt-5 space-y-3">
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
                Target Exercises
              </p>
              <ul className="divide-y divide-zinc-800/50 border border-zinc-800/70 rounded-md bg-[#09090b]/60">
                {selectedMuscle.exercises.map((exercise) => (
                  <li
                    key={exercise}
                    className="px-3.5 py-2.5 text-xs font-medium text-zinc-200"
                  >
                    {exercise}
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
                Selection
              </p>
              <p className="text-sm font-medium text-zinc-200">
                No muscle group selected
              </p>
              <p className="text-xs leading-relaxed text-zinc-500">
                Select a muscle group from the sidebar or click directly on the
                3D model to view anatomical function and targeted exercises.
              </p>
            </div>

            <div className="border-t border-zinc-800/60 pt-5 space-y-3">
              <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
                Target Exercises
              </p>
              <div className="border border-dashed border-zinc-800/80 rounded-md p-4">
                <p className="text-xs text-zinc-500">
                  Exercise recommendations will appear here once a muscle group
                  is selected.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
