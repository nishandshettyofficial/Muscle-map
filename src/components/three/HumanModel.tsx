"use client";

import { useEffect, useMemo, useRef } from "react";
import { Center, useGLTF } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { classifyMuscleRegion } from "@/lib/muscleRegions";

const MODEL_PATH = "/models/human-body.glb";
const BASE_COLOR = new THREE.Color("#8e949e");
const HOVER_COLOR = new THREE.Color("#6ee7b7");
const SELECTED_COLOR = new THREE.Color("#10b981");

interface HumanModelProps {
  selectedMuscleId: string | null;
  hoveredMuscleId: string | null;
  onSelectMuscle: (muscleId: string | null) => void;
  onHoverMuscle: (muscleId: string | null) => void;
}

export function HumanModel({
  selectedMuscleId,
  hoveredMuscleId,
  onSelectMuscle,
  onHoverMuscle,
}: HumanModelProps) {
  const { scene } = useGLTF(MODEL_PATH);
  const meshRef = useRef<THREE.Mesh | null>(null);

  const matteMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#ffffff"),
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.08,
      }),
    []
  );

  const { normalizedScale, bounds } = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    return {
      normalizedScale: maxDim > 0 ? 2.1 / maxDim : 1,
      bounds: box,
    };
  }, [scene]);

  useEffect(() => {
    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        meshRef.current = mesh;
        mesh.material = matteMaterial;
        mesh.castShadow = false;
        mesh.receiveShadow = false;

        const pos = mesh.geometry.attributes.position;
        if (!pos) return;

        const colors = new Float32Array(pos.count * 3);
        const minY = bounds.min.y;
        const maxY = bounds.max.y;
        const spanY = maxY - minY || 1;
        const halfX =
          Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) || 1;
        const halfZ =
          Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) || 1;

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);

          const nx = x / halfX;
          const ny = (y - minY) / spanY;
          const nz = z / halfZ;

          const region = classifyMuscleRegion(nx, ny, nz);
          let c = BASE_COLOR;
          if (selectedMuscleId !== null && region === selectedMuscleId) {
            c = SELECTED_COLOR;
          } else if (hoveredMuscleId !== null && region === hoveredMuscleId) {
            c = HOVER_COLOR;
          }

          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }

        mesh.geometry.setAttribute(
          "color",
          new THREE.BufferAttribute(colors, 3)
        );
        mesh.geometry.attributes.color.needsUpdate = true;
      }
    });
  }, [scene, matteMaterial, bounds, selectedMuscleId, hoveredMuscleId]);

  useEffect(() => {
    return () => {
      matteMaterial.dispose();
    };
  }, [matteMaterial]);

  const getRegionFromPoint = (worldPoint: THREE.Vector3): string | null => {
    const mesh = meshRef.current;
    if (!mesh) return null;

    const localPt = mesh.worldToLocal(worldPoint.clone());
    const spanY = bounds.max.y - bounds.min.y || 1;
    const halfX =
      Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) || 1;
    const halfZ =
      Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) || 1;

    const nx = localPt.x / halfX;
    const ny = (localPt.y - bounds.min.y) / spanY;
    const nz = localPt.z / halfZ;

    return classifyMuscleRegion(nx, ny, nz);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();

    const region = getRegionFromPoint(event.point);
    if (region) {
      onSelectMuscle(region === selectedMuscleId ? null : region);
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const region = getRegionFromPoint(event.point);
    document.body.style.cursor = region ? "pointer" : "auto";
    if (region !== hoveredMuscleId) {
      onHoverMuscle(region);
    }
  };

  const handlePointerOut = () => {
    document.body.style.cursor = "auto";
    onHoverMuscle(null);
  };

  return (
    <Center>
      <primitive
        object={scene}
        scale={normalizedScale}
        onClick={handleClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      />
    </Center>
  );
}

useGLTF.preload(MODEL_PATH);
