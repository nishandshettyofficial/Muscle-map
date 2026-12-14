"use client";

import React, { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { EcorcheModel, type EcorcheMeshInfo } from "./EcorcheModel";

export type CameraView = "front" | "back" | "left" | "right";

const CAMERA_POSITIONS: Record<CameraView, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.1, 3.3),
  back: new THREE.Vector3(0, 0.1, -3.3),
  left: new THREE.Vector3(-3.3, 0.1, 0),
  right: new THREE.Vector3(3.3, 0.1, 0),
};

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
              Unable to load the anatomical 3D model.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SmoothCameraRig({
  viewRequest,
  controlsRef,
}: {
  viewRequest: { view: CameraView; nonce: number } | null;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();
  const targetPos = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!viewRequest) return;
    targetPos.current = CAMERA_POSITIONS[viewRequest.view].clone();
  }, [viewRequest]);

  useFrame((_, delta) => {
    if (!targetPos.current) return;
    const step = 1 - Math.exp(-8 * delta);
    camera.position.lerp(targetPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(new THREE.Vector3(0, 0, 0), step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(targetPos.current) < 0.015) {
      camera.position.copy(targetPos.current);
      targetPos.current = null;
    }
  });

  return null;
}

interface HumanCanvasProps {
  selectedSubdivisionId: string | null;
  showSkeleton: boolean;
  viewRequest: { view: CameraView; nonce: number } | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverMesh: (info: EcorcheMeshInfo | null) => void;
  onLoadComplete?: (stats: { meshCount: number; muscleCount: number }) => void;
}

export function HumanCanvas({
  selectedSubdivisionId,
  showSkeleton,
  viewRequest,
  onSelectSubdivision,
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
            Unable to load the anatomical 3D model.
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
                  Loading Anatomy Model
                </p>
              </div>
            </div>
          }
        >
          <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 0.1, 3.3], fov: 38 }}
            gl={{ antialias: true, powerPreference: "high-performance" }}
            style={{ width: "100%", height: "100%", touchAction: "none" }}
          >
            <ambientLight intensity={0.62} />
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
              intensity={0.38}
              color="#e2e8f0"
            />

            <SmoothCameraRig
              viewRequest={viewRequest}
              controlsRef={controlsRef}
            />

            <EcorcheModel
              selectedSubdivisionId={selectedSubdivisionId}
              showSkeleton={showSkeleton}
              onSelectSubdivision={onSelectSubdivision}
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
