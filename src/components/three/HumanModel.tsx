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
  const { scene: rawScene } = useGLTF(MODEL_PATH);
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

  // Clone and convert T-pose to natural standing-straight pose once
  const { scene, normalizedScale, bounds } = useMemo(() => {
    const cloned = rawScene.clone(true);
    const initialBox = new THREE.Box3().setFromObject(cloned);
    const minY = initialBox.min.y;
    const spanY = initialBox.max.y - minY || 1;
    const halfX =
      Math.max(Math.abs(initialBox.min.x), Math.abs(initialBox.max.x)) || 1;

    const shoulderPivotX = halfX * 0.22;
    const shoulderPivotY = minY + spanY * 0.78;
    const armAngle = 1.24; // ~71 degrees downward

    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.geometry = mesh.geometry.clone();
        const pos = mesh.geometry.attributes.position;
        if (!pos) return;

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const absX = Math.abs(x);

          // Smoothly rotate arm vertices downward around shoulder pivot
          if (absX > shoulderPivotX * 0.85 && y > minY + spanY * 0.62) {
            const sign = x >= 0 ? 1 : -1;
            const blend = Math.min(
              1,
              (absX - shoulderPivotX * 0.85) / (shoulderPivotX * 0.35)
            );
            const theta = -sign * armAngle * blend;
            const dx = x - sign * shoulderPivotX;
            const dy = y - shoulderPivotY;

            const cos = Math.cos(theta);
            const sin = Math.sin(theta);

            const nx = sign * shoulderPivotX + dx * cos - dy * sin;
            const ny = shoulderPivotY + dx * sin + dy * cos;

            pos.setXY(i, nx, ny);
          }
        }

        pos.needsUpdate = true;
        mesh.geometry.computeVertexNormals();

        // Anatomical muscle-volume sculpting along vertex normals
        const norm = mesh.geometry.attributes.normal;
        const postPoseBox = new THREE.Box3().setFromBufferAttribute(
          pos as THREE.BufferAttribute
        );
        const pMinY = postPoseBox.min.y;
        const pSpanY = postPoseBox.max.y - pMinY || 1;
        const pHalfX =
          Math.max(Math.abs(postPoseBox.min.x), Math.abs(postPoseBox.max.x)) ||
          1;
        const pHalfZ =
          Math.max(Math.abs(postPoseBox.min.z), Math.abs(postPoseBox.max.z)) ||
          1;

        if (norm) {
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);

            const nx = x / pHalfX;
            const ny = (y - pMinY) / pSpanY;
            const nz = z / pHalfZ;

            const region = classifyMuscleRegion(nx, ny, nz);
            let boost = 0;
            if (region === "shoulders") boost = 0.028;
            else if (region === "chest") boost = 0.024;
            else if (region === "back") boost = 0.022;
            else if (region === "quads") boost = 0.022;
            else if (region === "biceps" || region === "triceps") boost = 0.018;
            else if (region === "glutes" || region === "hamstrings")
              boost = 0.018;
            else if (region === "calves") boost = 0.016;
            else if (region === "forearms") boost = 0.012;
            else if (region === "abs") boost = 0.008;

            if (boost > 0) {
              pos.setXYZ(
                i,
                x + norm.getX(i) * boost,
                y + norm.getY(i) * boost,
                z + norm.getZ(i) * boost
              );
            }
          }
          pos.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
        }

        mesh.geometry.computeBoundingBox();
      }
    });

    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    return {
      scene: cloned,
      normalizedScale: maxDim > 0 ? 2.1 / maxDim : 1,
      bounds: box,
    };
  }, [rawScene]);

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
