import { findSubdivisionById } from "@/data/anatomyManifest";
import { getExercisesForSubdivision } from "@/data/exercises";
import type { Exercise } from "@/types/muscle";

interface InfoPanelProps {
  selectedSubdivisionId: string | null;
  onClearSelection: () => void;
}

function ExerciseCard({ exercise }: { exercise: Exercise }) {
  return (
    <li className="p-3.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-zinc-100">{exercise.name}</p>
        <span className="shrink-0 rounded border border-zinc-700/70 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-zinc-400">
          {exercise.difficulty}
        </span>
      </div>
      <p className="text-[11px] text-zinc-500">{exercise.equipment}</p>
      <ol className="space-y-1 pt-1 list-decimal list-inside text-[11px] leading-relaxed text-zinc-400">
        {exercise.instructions.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    </li>
  );
}

export function InfoPanel({
  selectedSubdivisionId,
  onClearSelection,
}: InfoPanelProps) {
  const selectedSub = findSubdivisionById(selectedSubdivisionId);
  const exercises = selectedSub
    ? getExercisesForSubdivision(selectedSub.id)
    : null;

  return (
    <aside
      aria-label="Muscle information and exercises"
      className="w-full lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/80 bg-[#0c0c0e] flex flex-col lg:overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-zinc-800/60 flex items-center justify-between shrink-0">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Muscle Details
        </h2>
        {selectedSub && (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[11px] font-medium text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="p-5 flex-1 flex flex-col gap-6 overflow-y-auto">
        {selectedSub && exercises ? (
          <>
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                <span>{selectedSub.layer}</span>
                {selectedSub.fma && (
                  <>
                    <span>·</span>
                    <span>{selectedSub.fma}</span>
                  </>
                )}
              </div>
              <h3 className="text-base font-semibold tracking-tight text-zinc-100">
                {selectedSub.name}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-400">
                {selectedSub.description}
              </p>
            </div>

            <div className="border-t border-zinc-800/60 pt-5 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                Primary Exercises ({exercises.primary.length})
              </p>
              {exercises.primary.length > 0 ? (
                <ul className="divide-y divide-zinc-800/60 border border-zinc-800/80 rounded-md bg-[#09090b]/70">
                  {exercises.primary.map((ex) => (
                    <ExerciseCard key={ex.id} exercise={ex} />
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-zinc-500">
                  Targeted primarily as a stabilizer or via secondary compound
                  lifts below.
                </p>
              )}
            </div>

            {exercises.secondary.length > 0 && (
              <div className="border-t border-zinc-800/60 pt-5 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                  Secondary Exercises ({exercises.secondary.length})
                </p>
                <ul className="divide-y divide-zinc-800/60 border border-zinc-800/60 rounded-md bg-[#09090b]/40">
                  {exercises.secondary.map((ex) => (
                    <ExerciseCard key={ex.id} exercise={ex} />
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                Selection
              </p>
              <p className="text-sm font-medium text-zinc-200">
                No muscle selected
              </p>
              <p className="text-xs leading-relaxed text-zinc-500">
                Expand a group on the left or click directly on any muscle in
                the 3D model to reveal its natural reddish tissue and view
                targeted exercises.
              </p>
            </div>

            <div className="border-t border-zinc-800/60 pt-5 space-y-3">
              <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">
                Exercise Library
              </p>
              <div className="border border-dashed border-zinc-800/80 rounded-md p-4">
                <p className="text-xs text-zinc-500">
                  Primary and secondary exercises, difficulty, equipment, and
                  step-by-step instructions appear here when a muscle is
                  selected.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
