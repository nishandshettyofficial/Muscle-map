export function CenterViewport() {
  return (
    <section
      aria-label="3D anatomical viewport"
      className="relative flex-1 min-h-[420px] lg:min-h-0 bg-[#09090b] flex items-center justify-center overflow-hidden"
    >
      {/* Subtle architectural crosshair & framing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 sm:inset-10 border border-zinc-800/40"
      />

      <div className="relative z-10 flex flex-col items-center text-center px-6">
        <div className="h-10 w-10 rounded-full border border-zinc-800 flex items-center justify-center mb-4">
          <div className="h-1.5 w-1.5 rounded-full bg-emerald-500/80" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">
          3D Anatomical Viewport
        </p>
        <p className="mt-1.5 text-xs text-zinc-500 max-w-xs">
          Interactive 3D human silhouette will be mounted here.
        </p>
      </div>
    </section>
  );
}
