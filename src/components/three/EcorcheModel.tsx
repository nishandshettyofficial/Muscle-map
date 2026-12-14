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

const FACIAL_MUSCLE_PATTERN =
  /orbicularis|frontalis|temporalis|masseter|zygomaticus|buccinator|mentalis|nasalis|procerus|corrugator|risorius|levator labii|depressor|pterygoid|auricularis|occipitofrontalis/i;

export interface EcorcheMeshInfo {
  name: string;
  layer?: string;
  side?: string;
  fma?: string;
  subdivisionId?: string;
}

interface CachedEcorche {
  scene: THREE.Group;
  meshes: THREE.Mesh[];
  originalMaterials: Map<string, THREE.Material>;
  normalizedScale: number;
  headCenter: [number, number, number];
  headScale: [number, number, number];
  shortsCenter: [number, number, number];
  shortsScale: [number, number, number];
  muscleCount: number;
}

let cachedPromise: Promise<CachedEcorche> | null = null;

function getMuscleHypertrophyAmount(name: string): number {
  const lower = name.toLowerCase();
  if (lower.includes("deltoid")) return 58;
  if (lower.includes("pectoralis major")) return 54;
  if (lower.includes("biceps brachii") || lower.includes("triceps brachii"))
    return 48;
  if (lower.includes("latissimus") || lower.includes("trapezius")) return 44;
  if (
    lower.includes("vastus") ||
    lower.includes("rectus femoris") ||
    lower.includes("gluteus maximus")
  )
    return 48;
  if (lower.includes("gastrocnemius") || lower.includes("rectus abdominis"))
    return 38;
  return 28;
}

function loadEcorcheCached(): Promise<CachedEcorche> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(
      ECORCHE_PATH,
      (gltf) => {
        const root = gltf.scene;
        const rawBox = new THREE.Box3().setFromObject(root);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const minY = rawBox.min.y;
        const spanY = rawSize.y || 1;

        const meshes: THREE.Mesh[] = [];
        const originalMaterials = new Map<string, THREE.Material>();
        let muscleCount = 0;

        root.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const layer = mesh.userData?.layer as string | undefined;
            const name = (mesh.userData?.name as string) || mesh.name;
            const isMuscle =
              layer === "superficial muscles" || layer === "deep muscles";
            const isFacial = FACIAL_MUSCLE_PATTERN.test(name);

            mesh.visible = isMuscle && !isFacial;

            if (mesh.visible) {
              muscleCount++;
              const pos = mesh.geometry.attributes.position;
              const norm = mesh.geometry.attributes.normal;
              if (pos && norm) {
                const inflate = getMuscleHypertrophyAmount(name);
                for (let i = 0; i < pos.count; i++) {
                  const vx = pos.getX(i);
                  const vy = pos.getY(i);
                  const vz = pos.getZ(i);

                  const nx = norm.getX(i);
                  const ny = norm.getY(i);
                  const nz = norm.getZ(i);

                  const heightT = Math.max(0, Math.min(1, (vy - minY) / spanY));
                  const upperT = Math.max(
                    0,
                    Math.min(1, (heightT - 0.55) / 0.25)
                  );
                  const vTaper = 1 + 0.14 * upperT * upperT * (3 - 2 * upperT);
                  const headDamp =
                    heightT > 0.86
                      ? Math.max(0, 1 - (heightT - 0.86) / 0.06)
                      : 1;
                  const scaleX = 1 + (vTaper - 1) * headDamp;

                  pos.setXYZ(
                    i,
                    (vx + nx * inflate) * scaleX,
                    vy + ny * inflate * 0.45,
                    vz + nz * inflate
                  );
                }
                pos.needsUpdate = true;
                mesh.geometry.computeVertexNormals();
                mesh.geometry.computeBoundingBox();
              }
              meshes.push(mesh);
            }

            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();

            if (!Array.isArray(mesh.material)) {
              originalMaterials.set(mesh.uuid, mesh.material);
            }
          }
        });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z);
        const normalizedScale = maxDim > 0 ? 2.15 / maxDim : 1;

        const headY = box.max.y - size.y * 0.066;
        const headZ = center.z + size.z * 0.055;
        const shortsY = box.min.y + size.y * 0.5;

        resolve({
          scene: root,
          meshes,
          originalMaterials,
          normalizedScale,
          headCenter: [center.x, headY, headZ],
          headScale: [size.x * 0.132, size.y * 0.066, size.z * 0.37],
          shortsCenter: [center.x, shortsY, center.z + size.z * 0.015],
          shortsScale: [size.x * 0.265, size.y * 0.105, size.z * 0.43],
          muscleCount,
        });
      },
      undefined,
      (err) => {
        cachedPromise = null;
        reject(err);
      }
    );
  });

  return cachedPromise;
}

if (typeof window !== "undefined") {
  void loadEcorcheCached();
}

function updateSelectedMaterials(
  loaded: CachedEcorche,
  selectedSubdivisionId: string | null,
  neutralMat: THREE.Material
) {
  const activeSub = findSubdivisionById(selectedSubdivisionId);
  const activeNames = new Set(
    (activeSub?.meshPatterns ?? []).map((p) => p.toLowerCase())
  );

  for (const mesh of loaded.meshes) {
    const name = (mesh.userData?.name as string) || mesh.name;
    const origMat = loaded.originalMaterials.get(mesh.uuid);
    if (!origMat) continue;

    mesh.material = activeNames.has(name.toLowerCase()) ? origMat : neutralMat;
  }
}

interface EcorcheModelProps {
  selectedSubdivisionId: string | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverMesh: (info: EcorcheMeshInfo | null) => void;
  onLoadComplete?: (stats: { muscleCount: number }) => void;
}

export function EcorcheModel({
  selectedSubdivisionId,
  onSelectSubdivision,
  onHoverMesh,
  onLoadComplete,
}: EcorcheModelProps) {
  const [model, setModel] = useState<CachedEcorche | null>(null);

  const neutralMuscleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#9aa0a9"),
        roughness: 0.7,
        metalness: 0.06,
        vertexColors: false,
      }),
    []
  );

  const shortsMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#1c1e24"),
        roughness: 0.86,
        metalness: 0.04,
      }),
    []
  );

  const headGeo = useMemo(() => new THREE.SphereGeometry(1, 32, 24), []);
  const shortsGeo = useMemo(
    () => new THREE.CylinderGeometry(0.95, 1.0, 1, 36, 1, false),
    []
  );

  useEffect(() => {
    let cancelled = false;
    loadEcorcheCached()
      .then((loaded) => {
        if (cancelled) return;
        setModel(loaded);
        onLoadComplete?.({ muscleCount: loaded.muscleCount });
      })
      .catch((err) => {
        console.error("Failed to load ecorche.meshopt.glb:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [onLoadComplete]);

  useEffect(() => {
    if (!model) return;
    updateSelectedMaterials(model, selectedSubdivisionId, neutralMuscleMat);
  }, [model, selectedSubdivisionId, neutralMuscleMat]);

  useEffect(() => {
    return () => {
      neutralMuscleMat.dispose();
      shortsMat.dispose();
      headGeo.dispose();
      shortsGeo.dispose();
    };
  }, [neutralMuscleMat, shortsMat, headGeo, shortsGeo]);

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
    if (!info?.subdivisionId) return;
    onSelectSubdivision(
      info.subdivisionId === selectedSubdivisionId ? null : info.subdivisionId
    );
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const info = getMeshInfo(event.object);
    const isSelectable = Boolean(info?.subdivisionId);
    document.body.style.cursor = isSelectable ? "pointer" : "auto";
    onHoverMesh(isSelectable ? info : null);
  };

  const handlePointerOut = () => {
    document.body.style.cursor = "auto";
    onHoverMesh(null);
  };

  if (!model) return null;

  return (
    <Center>
      <group scale={model.normalizedScale}>
        <primitive
          object={model.scene}
          onClick={handleClick}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
        />
        <mesh
          geometry={headGeo}
          material={neutralMuscleMat}
          position={model.headCenter}
          scale={model.headScale}
        />
        <mesh
          geometry={shortsGeo}
          material={shortsMat}
          position={model.shortsCenter}
          scale={model.shortsScale}
        />
      </group>
    </Center>
  );
}
