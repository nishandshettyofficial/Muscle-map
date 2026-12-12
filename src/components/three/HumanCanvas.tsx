"use client";

import React, { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  EcorcheModel,
  type EcorcheMeshInfo,
  type EcorchePreviewMode,
} from "./EcorcheModel";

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
              Unable to load the Écorché 3D model.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CameraPreset({
  preset,
  controlsRef,
}: {
  preset: "front" | "back" | null;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();

  useEffect(() => {
    if (!preset) return;
    if (preset === "front") {
      camera.position.set(0, 0.1, 3.3);
    } else {
      camera.position.set(0, 0.1, -3.3);
    }
    camera.lookAt(0, 0, 0);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [preset, camera, controlsRef]);

  return null;
}

interface HumanCanvasProps {
  previewMode: EcorchePreviewMode;
  showSkeleton: boolean;
  cameraPreset: "front" | "back" | null;
  selectedMeshName: string | null;
  onSelectMesh: (info: EcorcheMeshInfo | null) => void;
  onHoverMesh: (info: EcorcheMeshInfo | null) => void;
  onLoadComplete?: (stats: { meshCount: number; muscleCount: number }) => void;
}

export function HumanCanvas({
  previewMode,
  showSkeleton,
  cameraPreset,
  selectedMeshName,
  onSelectMesh,
  onHoverMesh,
  onLoadComplete,
}: HumanCanvasProps) {
  const [hasError, setHasError] = useState(false);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  if (hasError) {
    return (
      <div className="flex h-full w-full items-center justify-center p-6 text-center">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
            3D Viewport Unavailable
          </p>
          <p className="text-xs text-zinc-500">
            Unable to load the Écorché 3D model.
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
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-200" />
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Loading Écorché Model
                </p>
              </div>
            </div>
          }
        >
          <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 0.1, 3.3], fov: 38 }}
            gl={{ antialias: true, powerPreference: "high-performance" }}
            style={{ width: "100%", height: "100%", touchAction: "none" }}
          >
            <ambientLight intensity={0.65} />
            <directionalLight
              position={[3, 4, 4]}
              intensity={1.1}
              color="#ffffff"
            />
            <directionalLight
              position={[-3.5, 2, -3]}
              intensity={0.85}
              color="#cbd5e1"
            />
            <directionalLight
              position={[-2, -1, 3]}
              intensity={0.4}
              color="#e2e8f0"
            />

            <CameraPreset preset={cameraPreset} controlsRef={controlsRef} />

            <EcorcheModel
              previewMode={previewMode}
              showSkeleton={showSkeleton}
              selectedMeshName={selectedMeshName}
              onSelectMesh={onSelectMesh}
              onHoverMesh={onHoverMesh}
              onLoadComplete={onLoadComplete}
            />

            <OrbitControls
              ref={controlsRef}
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
              minDistance={0.9}
              maxDistance={5.5}
              minAzimuthAngle={-Infinity}
              maxAzimuthAngle={Infinity}
              minPolarAngle={Math.PI * 0.1}
              maxPolarAngle={Math.PI * 0.9}
            />
          </Canvas>
        </Suspense>
      </div>
    </ModelErrorBoundary>
  );
}
