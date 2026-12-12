"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type {
  EcorcheMeshInfo,
  EcorchePreviewMode,
} from "@/components/three/EcorcheModel";

const HumanCanvas = dynamic(
  () => import("@/components/three/HumanCanvas").then((mod) => mod.HumanCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center">
        <div className="flex flex-col items-center gap-2.5">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-200" />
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
  void selectedMuscleId;
  void onSelectMuscle;

  const [previewMode, setPreviewMode] =
    useState<EcorchePreviewMode>("original");
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<"front" | "back" | null>(
    null
  );
  const [hoveredMesh, setHoveredMesh] = useState<EcorcheMeshInfo | null>(null);
  const [selectedMesh, setSelectedMesh] = useState<EcorcheMeshInfo | null>(
    null
  );
  const [stats, setStats] = useState<{
    meshCount: number;
    muscleCount: number;
  } | null>(null);

  return (
    <section
      aria-label="3D anatomical viewport"
      className="relative flex-1 min-h-[460px] lg:min-h-0 bg-[#09090b] overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 sm:inset-6 border border-zinc-800/40"
      />

      {/* Preview Controls Bar */}
      <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 rounded-md border border-zinc-800/90 bg-[#0c0c0e]/90 p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setPreviewMode("original")}
          className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            previewMode === "original"
              ? "bg-zinc-100 text-zinc-950"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Original
        </button>
        <button
          type="button"
          onClick={() => setPreviewMode("grey-red")}
          className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            previewMode === "grey-red"
              ? "bg-zinc-100 text-zinc-950"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Grey / Red Preview
        </button>
        <div className="h-3.5 w-px bg-zinc-800 mx-0.5" />
        <button
          type="button"
          onClick={() => setCameraPreset("front")}
          className="rounded px-2 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
        >
          Front
        </button>
        <button
          type="button"
          onClick={() => setCameraPreset("back")}
          className="rounded px-2 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
        >
          Back
        </button>
        <div className="h-3.5 w-px bg-zinc-800 mx-0.5" />
        <button
          type="button"
          onClick={() => setShowSkeleton((s) => !s)}
          className={`rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            showSkeleton
              ? "text-zinc-200"
              : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {showSkeleton ? "Skeleton: On" : "Skeleton: Off"}
        </button>
      </div>

      {/* Hovered / Selected Anatomical Mesh Readout */}
      {(hoveredMesh || selectedMesh) && (
        <div className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 z-20 rounded-md border border-zinc-700/80 bg-[#09090b]/92 px-3.5 py-1.5 backdrop-blur-sm text-center">
          <p className="text-[11px] font-semibold tracking-wide text-zinc-100">
            {(hoveredMesh || selectedMesh)?.name}
          </p>
          {(hoveredMesh || selectedMesh)?.fma && (
            <p className="text-[10px] font-mono text-zinc-500">
              {(hoveredMesh || selectedMesh)?.layer} ·{" "}
              {(hoveredMesh || selectedMesh)?.fma}
            </p>
          )}
        </div>
      )}

      {/* Loaded Stats */}
      {stats && (
        <div className="pointer-events-none absolute bottom-7 left-7 z-20 hidden sm:block">
          <p className="text-[10px] font-mono text-zinc-600">
            {stats.meshCount} meshes · {stats.muscleCount} muscles · CC BY-SA 4.0
          </p>
        </div>
      )}

      <HumanCanvas
        previewMode={previewMode}
        showSkeleton={showSkeleton}
        cameraPreset={cameraPreset}
        selectedMeshName={selectedMesh?.name ?? null}
        onSelectMesh={setSelectedMesh}
        onHoverMesh={setHoveredMesh}
        onLoadComplete={setStats}
      />
    </section>
  );
}
