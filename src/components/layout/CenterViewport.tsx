"use client";

import dynamic from "next/dynamic";

const HumanCanvas = dynamic(
  () => import("@/components/three/HumanCanvas").then((mod) => mod.HumanCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center">
        <div className="flex flex-col items-center gap-2.5">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
            Initializing Viewport
          </p>
        </div>
      </div>
    ),
  }
);

interface CenterViewportProps {
  selectedMuscleId: string | null;
  onSelectMuscle: (muscleId: string | null) => void;
}

export function CenterViewport({
  selectedMuscleId,
  onSelectMuscle,
}: CenterViewportProps) {
  return (
    <section
      aria-label="3D anatomical viewport"
      className="relative flex-1 min-h-[460px] lg:min-h-0 bg-[#09090b] overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 sm:inset-6 border border-zinc-800/40"
      />
      <HumanCanvas
        selectedMuscleId={selectedMuscleId}
        onSelectMuscle={onSelectMuscle}
      />
    </section>
  );
}
