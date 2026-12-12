"use client";

import React, { Component, Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { HumanModel } from "./HumanModel";

interface ErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<
  { children: React.ReactNode; onError?: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onError?: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center p-6 text-center">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              3D Viewport Unavailable
            </p>
            <p className="text-xs text-zinc-500">
              Unable to load the 3D human silhouette.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface HumanCanvasProps {
  selectedMuscleId: string | null;
  hoveredMuscleId: string | null;
  onSelectMuscle: (muscleId: string | null) => void;
  onHoverMuscle: (muscleId: string | null) => void;
}

export function HumanCanvas({
  selectedMuscleId,
  hoveredMuscleId,
  onSelectMuscle,
  onHoverMuscle,
}: HumanCanvasProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6 text-center">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
            3D Viewport Unavailable
          </p>
          <p className="text-xs text-zinc-500">
            Unable to load the 3D human silhouette.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ModelErrorBoundary onError={() => setHasError(true)}>
      <div className="relative h-full w-full">
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center">
              <div className="flex flex-col items-center gap-2.5">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Loading 3D Model
                </p>
              </div>
            </div>
          }
        >
          <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 0.1, 3.2], fov: 38 }}
            gl={{ antialias: true, powerPreference: "high-performance" }}
            style={{ width: "100%", height: "100%", touchAction: "none" }}
          >
            <ambientLight intensity={0.45} />
            <directionalLight position={[3, 4, 4]} intensity={1.15} color="#ffffff" />
            <directionalLight position={[-3.5, 2, -3]} intensity={0.85} color="#cbd5e1" />
            <directionalLight position={[-2, -1, 3]} intensity={0.35} color="#e2e8f0" />

            <HumanModel
              selectedMuscleId={selectedMuscleId}
              hoveredMuscleId={hoveredMuscleId}
              onSelectMuscle={onSelectMuscle}
              onHoverMuscle={onHoverMuscle}
            />

            <OrbitControls
              makeDefault
              enableRotate={true}
              enablePan={true}
              enableZoom={true}
              enableDamping={true}
              dampingFactor={0.06}
              rotateSpeed={0.85}
              zoomSpeed={0.9}
              panSpeed={0.8}
              touches={{
                ONE: THREE.TOUCH.ROTATE,
                TWO: THREE.TOUCH.DOLLY_PAN,
              }}
              minDistance={1.6}
              maxDistance={5.2}
              minAzimuthAngle={-Infinity}
              maxAzimuthAngle={Infinity}
              minPolarAngle={Math.PI * 0.15}
              maxPolarAngle={Math.PI * 0.85}
            />
          </Canvas>
        </Suspense>
      </div>
    </ModelErrorBoundary>
  );
}
