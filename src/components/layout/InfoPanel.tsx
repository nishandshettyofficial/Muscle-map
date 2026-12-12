export function InfoPanel() {
  return (
    <aside
      aria-label="Muscle information"
      className="w-full lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/80 bg-[#0c0c0e] flex flex-col"
    >
      <div className="px-5 py-3.5 border-b border-zinc-800/60">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Muscle Details
        </h2>
      </div>

      <div className="p-5 flex-1 flex flex-col gap-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
            Selection
          </p>
          <p className="text-sm font-medium text-zinc-200">
            No muscle group selected
          </p>
          <p className="text-xs leading-relaxed text-zinc-500">
            Select a muscle group from the sidebar or 3D model to view
            anatomical function, primary movement patterns, and targeted
            exercises.
          </p>
        </div>

        <div className="border-t border-zinc-800/60 pt-5 space-y-3">
          <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
            Target Exercises
          </p>
          <div className="border border-dashed border-zinc-800/80 rounded-md p-4">
            <p className="text-xs text-zinc-500">
              Exercise recommendations will appear here once a muscle group is
              selected.
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
