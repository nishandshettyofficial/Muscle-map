"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { MuscleTargetInfo } from "@/components/three/MuscleBodyModel";
import type { CameraView } from "@/components/three/HumanCanvas";
import { findSubdivisionById } from "@/data/anatomyManifest";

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
  selectedSubdivisionId: string | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
}

const VIEWS: Array<{ id: CameraView; label: string }> = [
  { id: "front", label: "Front" },
  { id: "back", label: "Back" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

export function CenterViewport({
  selectedSubdivisionId,
  onSelectSubdivision,
}: CenterViewportProps) {
  const [viewRequest, setViewRequest] = useState<{
    view: CameraView;
    nonce: number;
  } | null>(null);
  const [hoveredMesh, setHoveredMesh] = useState<MuscleTargetInfo | null>(null);
  const [stats, setStats] = useState<{ muscleCount: number } | null>(null);

  const selectedSub = findSubdivisionById(selectedSubdivisionId);

  return (
    <section
      aria-label="3D anatomical viewport"
      className="anatomy-viewport relative order-1 flex-none min-h-0 lg:order-2 lg:h-auto lg:flex-1 bg-[#111114] overflow-hidden"
    >
      <div className="absolute top-5 left-5 z-20 flex flex-wrap items-center justify-center gap-1 rounded-md border border-zinc-800/90 bg-[#0c0c0e]/90 p-1">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() =>
              setViewRequest((prev) => ({
                view: v.id,
                nonce: (prev?.nonce ?? 0) + 1,
              }))
            }
            className="rounded px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            {v.label}
          </button>
        ))}
      </div>

      {(hoveredMesh || selectedSub) && (
        <div className="pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 z-20 rounded-md border border-zinc-700/80 bg-[#09090b]/92 px-3.5 py-1.5 backdrop-blur-sm text-center">
          <p className="text-[11px] font-semibold tracking-wide text-zinc-100">
            {hoveredMesh ? hoveredMesh.name : selectedSub?.name}
          </p>
          <p className="text-[10px] font-mono text-zinc-500">
            {hoveredMesh
              ? `${hoveredMesh.layer ?? "muscle"}${hoveredMesh.fma ? ` · ${hoveredMesh.fma}` : ""}`
              : `${selectedSub?.layer ?? ""}${selectedSub?.fma ? ` · ${selectedSub.fma}` : ""}`}
          </p>
        </div>
      )}

      {stats && (
        <div className="absolute bottom-3 right-5 z-20 max-w-52 text-right text-[9px] leading-relaxed text-zinc-400">
          <a
            href="https://sketchfab.com/3d-models/muscular-male-figure-287c4443a2e2449d9c0eb061091b2379"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-zinc-600 underline-offset-2"
          >
            Muscular male figure by sila
          </a>
          <span> · CC BY 4.0 · modified pose and color · {stats.muscleCount} targets</span>
        </div>
      )}

      <HumanCanvas
        selectedSubdivisionId={selectedSubdivisionId}
        viewRequest={viewRequest}
        onSelectSubdivision={onSelectSubdivision}
        onHoverMesh={setHoveredMesh}
        onLoadComplete={setStats}
      />
    </section>
  );
}
