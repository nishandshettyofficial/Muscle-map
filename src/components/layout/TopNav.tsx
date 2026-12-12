export function TopNav() {
  return (
    <header className="h-14 shrink-0 border-b border-zinc-800/80 bg-[#09090b] px-4 sm:px-6 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span
          className="h-2 w-2 rounded-full bg-emerald-500"
          aria-hidden="true"
        />
        <span className="text-sm font-semibold tracking-[0.18em] text-zinc-100 uppercase">
          MUSCLE MAP
        </span>
      </div>

      <nav
        aria-label="Primary"
        className="flex items-center gap-6 text-xs font-medium tracking-wide text-zinc-400"
      >
        <span className="text-zinc-100">Anatomy</span>
        <span className="hidden sm:inline text-zinc-500">Exercises</span>
        <span className="hidden sm:inline text-zinc-500">Programs</span>
      </nav>
    </header>
  );
}
