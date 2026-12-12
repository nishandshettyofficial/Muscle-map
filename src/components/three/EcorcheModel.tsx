"use client";

import { useEffect, useMemo, useState } from "react";
import { Center } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  findSubdivisionById,
  findSubdivisionByMeshName,
} from "@/data/anatomyManifest";

const ECORCHE_PATH = "/models/ecorche.meshopt.glb";

export interface EcorcheMeshInfo {
  name: string;
  layer?: string;
  side?: string;
  fma?: string;
  subdivisionId?: string;
}

interface EcorcheModelProps {
  selectedSubdivisionId: string | null;
  showSkeleton: boolean;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverMesh: (info: EcorcheMeshInfo | null) => void;
  onLoadComplete?: (stats: { meshCount: number; muscleCount: number }) => void;
}

export function EcorcheModel({
  selectedSubdivisionId,
  showSkeleton,
  onSelectSubdivision,
  onHoverMesh,
  onLoadComplete,
}: EcorcheModelProps) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [originalMaterials, setOriginalMaterials] = useState<
    Map<string, THREE.Material>
  >(new Map());
  const [normalizedScale, setNormalizedScale] = useState(1);

  const neutralMuscleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#8b9099"),
        roughness: 0.78,
        metalness: 0.05,
        vertexColors: false,
      }),
    []
  );

  const neutralBoneMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#636872"),
        roughness: 0.85,
        metalness: 0.04,
        vertexColors: false,
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(
      ECORCHE_PATH,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene;
        const matMap = new Map<string, THREE.Material>();
        let meshCount = 0;
        let muscleCount = 0;

        root.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            meshCount++;
            const layer = mesh.userData?.layer as string | undefined;
            if (layer === "superficial muscles" || layer === "deep muscles") {
              muscleCount++;
            }
            if (!Array.isArray(mesh.material)) {
              matMap.set(mesh.uuid, mesh.material);
            }
          }
        });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = maxDim > 0 ? 2.15 / maxDim : 1;

        setOriginalMaterials(matMap);
        setNormalizedScale(scale);
        setScene(root);
        onLoadComplete?.({ meshCount, muscleCount });
      },
      undefined,
      (err) => {
        console.error("Failed to load ecorche.meshopt.glb:", err);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [onLoadComplete]);

  // Neutral grey by default; reveal ONLY the selected subdivision's natural reddish tissue vertex colors
  useEffect(() => {
    if (!scene) return;
    const activeSub = findSubdivisionById(selectedSubdivisionId);
    const activeNames = new Set(
      (activeSub?.meshPatterns ?? []).map((p) => p.toLowerCase())
    );

    scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const layer = mesh.userData?.layer as string | undefined;
        const name = (mesh.userData?.name as string) || mesh.name;
        const isSkeleton = layer === "skeleton";

        mesh.visible = isSkeleton ? showSkeleton : true;

        const origMat = originalMaterials.get(mesh.uuid);
        if (!origMat) return;

        if (activeNames.has(name.toLowerCase())) {
          mesh.material = origMat;
        } else {
          mesh.material = isSkeleton ? neutralBoneMat : neutralMuscleMat;
        }
      }
    });
  }, [
    scene,
    originalMaterials,
    showSkeleton,
    selectedSubdivisionId,
    neutralMuscleMat,
    neutralBoneMat,
  ]);

  useEffect(() => {
    return () => {
      neutralMuscleMat.dispose();
      neutralBoneMat.dispose();
    };
  }, [neutralMuscleMat, neutralBoneMat]);

  const getMeshInfo = (obj: THREE.Object3D): EcorcheMeshInfo | null => {
    const data = obj.userData || {};
    const name = (data.name as string) || obj.name;
    if (!name) return null;
    const sub = findSubdivisionByMeshName(name);
    return {
      name,
      layer: data.layer as string | undefined,
      side: data.side as string | undefined,
      fma: data.fma as string | undefined,
      subdivisionId: sub?.id,
    };
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const info = getMeshInfo(event.object);
    if (!info || info.layer === "skeleton") return;
    if (info.subdivisionId) {
      onSelectSubdivision(
        info.subdivisionId === selectedSubdivisionId
          ? null
          : info.subdivisionId
      );
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const info = getMeshInfo(event.object);
    const isSelectable = Boolean(info?.subdivisionId);
    document.body.style.cursor = isSelectable ? "pointer" : "auto";
    onHoverMesh(info && info.layer !== "skeleton" ? info : null);
  };

  const handlePointerOut = () => {
    document.body.style.cursor = "auto";
    onHoverMesh(null);
  };

  if (!scene) return null;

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
