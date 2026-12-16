"use client";

import React, { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { MuscleBodyModel, type MuscleTargetInfo } from "./MuscleBodyModel";

export type CameraView = "front" | "back" | "left" | "right";

const CAMERA_POSITIONS: Record<CameraView, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.02, 3.65),
  back: new THREE.Vector3(0, 0.02, -3.65),
  left: new THREE.Vector3(-3.65, 0.02, 0),
  right: new THREE.Vector3(3.65, 0.02, 0),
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

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = renderTarget.texture;
    return () => {
      scene.environment = null;
      renderTarget.dispose();
      envScene.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface HumanCanvasProps {
  selectedSubdivisionId: string | null;
  viewRequest: { view: CameraView; nonce: number } | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverMesh: (info: MuscleTargetInfo | null) => void;
  onLoadComplete?: (stats: { muscleCount: number }) => void;
}

export function HumanCanvas({
  selectedSubdivisionId,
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
            dpr={[1, 2]}
            camera={{ position: [0, 0.02, 3.65], fov: 36 }}
            gl={{
              antialias: true,
              alpha: true,
              powerPreference: "high-performance",
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 0.94,
            }}
            style={{
              width: "100%",
              height: "100%",
              touchAction: "none",
              background:
                "radial-gradient(circle at 50% 44%, #191a1f 0%, #131418 52%, #0e0f12 100%)",
            }}
          >
            <StudioEnvironment />
            <hemisphereLight args={["#dfe2e8", "#16171b", 0.14]} />
            <directionalLight
              position={[-1.4, 4.8, 3.6]}
              intensity={1.18}
              color="#fffdf9"
            />
            <directionalLight
              position={[3.4, 1.2, 2.6]}
              intensity={0.32}
              color="#e4e9f2"
            />
            <directionalLight
              position={[0, 3.5, -3.8]}
              intensity={0.72}
              color="#dde3ee"
            />

            <SmoothCameraRig
              viewRequest={viewRequest}
              controlsRef={controlsRef}
            />

            <MuscleBodyModel
              selectedSubdivisionId={selectedSubdivisionId}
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
