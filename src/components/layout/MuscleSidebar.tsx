import { MUSCLE_GROUPS } from "@/data/muscles";

export function MuscleSidebar() {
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
        {MUSCLE_GROUPS.map((muscle) => (
          <li
            key={muscle.id}
            className="px-4 sm:px-5 py-3 flex items-center justify-between text-sm text-zinc-300 border-r lg:border-r-0 border-zinc-800/40"
          >
            <span className="font-medium tracking-tight">{muscle.name}</span>
            <span className="text-[11px] text-zinc-600 hidden sm:inline lg:inline">
              {muscle.region}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
