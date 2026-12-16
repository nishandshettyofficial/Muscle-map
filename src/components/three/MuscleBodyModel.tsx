"use client";

import { useEffect, useMemo, useRef } from "react";
import { Center, useGLTF } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { ANATOMY_MANIFEST, findSubdivisionById } from "@/data/anatomyManifest";
import { classifyMuscleRegion } from "@/lib/muscleRegions";

const MODEL_PATH = "/models/human-body.glb";
// Studio clay neutral medium-grey (renders with ~#c6 highlights, ~#8e midtones, ~#36 shadows under ACES)
const BASE_COLOR = new THREE.Color("#727479");

const REGION_UNIFORMS: Record<string, number> = {
  chest: 1,
  shoulders: 2,
  biceps: 3,
  triceps: 4,
  forearms: 5,
  back: 6,
  core: 7,
  quads: 8,
  hamstrings: 9,
  glutes: 10,
  calves: 11,
  lower_leg: 12,
  adductors: 13,
};

export interface MuscleTargetInfo {
  name: string;
  layer?: string;
  side?: string;
  fma?: string;
  subdivisionId?: string;
}

interface PreparedBody {
  scene: THREE.Group;
  meshes: THREE.Mesh[];
  material: THREE.MeshStandardMaterial;
  selectionUniform: { value: number };
  scale: number;
  bounds: THREE.Box3;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  position: THREE.BufferAttribute;
  vertexOffset: number;
  vertexCount: number;
}

/**
 * Builds a globally welded vertex graph across all mesh chunks in the GLB
 * so Laplacian smoothing and cavity computation never tear or crease at chunk seams.
 */
function buildWeldedGraph(entries: MeshEntry[]) {
  let totalVertices = 0;
  for (const e of entries) totalVertices += e.vertexCount;

  const vertexToWelded = new Int32Array(totalVertices);
  const weldedPos: number[] = [];
  const keyToWelded = new Map<string, number>();
  const world = new THREE.Vector3();

  for (const e of entries) {
    for (let i = 0; i < e.vertexCount; i++) {
      world.fromBufferAttribute(e.position, i);
      e.mesh.localToWorld(world);
      const kx = Math.round(world.x * 2000);
      const ky = Math.round(world.y * 2000);
      const kz = Math.round(world.z * 2000);
      const key = `${kx},${ky},${kz}`;
      let wid = keyToWelded.get(key);
      if (wid === undefined) {
        wid = weldedPos.length / 3;
        keyToWelded.set(key, wid);
        weldedPos.push(world.x, world.y, world.z);
      }
      vertexToWelded[e.vertexOffset + i] = wid;
    }
  }

  const weldedCount = weldedPos.length / 3;
  const neighborSets: Set<number>[] = Array.from(
    { length: weldedCount },
    () => new Set<number>()
  );

  for (const e of entries) {
    const index = e.mesh.geometry.getIndex();
    const base = e.vertexOffset;
    if (index) {
      const arr = index.array;
      for (let i = 0; i < arr.length; i += 3) {
        const a = vertexToWelded[base + arr[i]];
        const b = vertexToWelded[base + arr[i + 1]];
        const c = vertexToWelded[base + arr[i + 2]];
        if (a !== b) {
          neighborSets[a].add(b);
          neighborSets[b].add(a);
        }
        if (b !== c) {
          neighborSets[b].add(c);
          neighborSets[c].add(b);
        }
        if (c !== a) {
          neighborSets[c].add(a);
          neighborSets[a].add(c);
        }
      }
    } else {
      for (let i = 0; i + 2 < e.vertexCount; i += 3) {
        const a = vertexToWelded[base + i];
        const b = vertexToWelded[base + i + 1];
        const c = vertexToWelded[base + i + 2];
        if (a !== b) {
          neighborSets[a].add(b);
          neighborSets[b].add(a);
        }
        if (b !== c) {
          neighborSets[b].add(c);
          neighborSets[c].add(b);
        }
        if (c !== a) {
          neighborSets[c].add(a);
          neighborSets[a].add(c);
        }
      }
    }
  }

  const adjacency = neighborSets.map((s) => Int32Array.from(s));
  return {
    weldedCount,
    weldedPos: new Float32Array(weldedPos),
    vertexToWelded,
    adjacency,
  };
}

function smoothWeldedPositions(
  weldedPos: Float32Array,
  adjacency: Int32Array[],
  weights: Float32Array,
  iterations: number,
  lambda = 0.55
) {
  const count = adjacency.length;
  const next = new Float32Array(weldedPos.length);

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < count; i++) {
      const w = weights[i];
      const o = i * 3;
      const px = weldedPos[o];
      const py = weldedPos[o + 1];
      const pz = weldedPos[o + 2];

      const neighbors = adjacency[i];
      if (w <= 0.001 || neighbors.length === 0) {
        next[o] = px;
        next[o + 1] = py;
        next[o + 2] = pz;
        continue;
      }

      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let j = 0; j < neighbors.length; j++) {
        const nb = neighbors[j] * 3;
        ax += weldedPos[nb];
        ay += weldedPos[nb + 1];
        az += weldedPos[nb + 2];
      }
      const inv = 1 / neighbors.length;
      const blend = w * lambda;
      next[o] = px + (ax * inv - px) * blend;
      next[o + 1] = py + (ay * inv - py) * blend;
      next[o + 2] = pz + (az * inv - pz) * blend;
    }

    weldedPos.set(next);
  }
}

function computeWeldedCavity(
  entries: MeshEntry[],
  weldedCount: number,
  weldedPos: Float32Array,
  vertexToWelded: Int32Array,
  adjacency: Int32Array[]
): Float32Array {
  // Average world normals per welded vertex
  const weldedNorm = new Float32Array(weldedCount * 3);
  const norm = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const e of entries) {
    const nAttr = e.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    if (!nAttr) continue;
    normalMatrix.getNormalMatrix(e.mesh.matrixWorld);
    for (let i = 0; i < e.vertexCount; i++) {
      norm.fromBufferAttribute(nAttr, i).applyMatrix3(normalMatrix).normalize();
      const wid = vertexToWelded[e.vertexOffset + i] * 3;
      weldedNorm[wid] += norm.x;
      weldedNorm[wid + 1] += norm.y;
      weldedNorm[wid + 2] += norm.z;
    }
  }

  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const len =
      Math.hypot(weldedNorm[o], weldedNorm[o + 1], weldedNorm[o + 2]) || 1;
    weldedNorm[o] /= len;
    weldedNorm[o + 1] /= len;
    weldedNorm[o + 2] /= len;
  }

  // Write averaged smooth welded normals back to all mesh vertices so chunk seams are invisible
  const invNormalMatrix = new THREE.Matrix3();
  for (const e of entries) {
    const nAttr = e.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    if (!nAttr) continue;
    invNormalMatrix.getNormalMatrix(e.mesh.matrixWorld).invert();
    for (let i = 0; i < e.vertexCount; i++) {
      const wid = vertexToWelded[e.vertexOffset + i] * 3;
      norm
        .set(weldedNorm[wid], weldedNorm[wid + 1], weldedNorm[wid + 2])
        .applyMatrix3(invNormalMatrix)
        .normalize();
      nAttr.setXYZ(i, norm.x, norm.y, norm.z);
    }
    nAttr.needsUpdate = true;
  }

  const cavity = new Float32Array(weldedCount);
  const smoothed = new Float32Array(weldedCount);

  for (let i = 0; i < weldedCount; i++) {
    const neighbors = adjacency[i];
    if (neighbors.length === 0) {
      cavity[i] = 0.5;
      continue;
    }
    const o = i * 3;
    const px = weldedPos[o];
    const py = weldedPos[o + 1];
    const pz = weldedPos[o + 2];
    const nx = weldedNorm[o];
    const ny = weldedNorm[o + 1];
    const nz = weldedNorm[o + 2];

    let sumDot = 0;
    for (let j = 0; j < neighbors.length; j++) {
      const nb = neighbors[j] * 3;
      const dx = weldedPos[nb] - px;
      const dy = weldedPos[nb + 1] - py;
      const dz = weldedPos[nb + 2] - pz;
      const len = Math.hypot(dx, dy, dz) || 1;
      sumDot += (dx * nx + dy * ny + dz * nz) / len;
    }
    const meanCurv = sumDot / neighbors.length;
    // Gentle clamping so only true anatomical creases darken softly
    cavity[i] = THREE.MathUtils.clamp(0.5 + meanCurv * 1.15, 0, 1);
  }

  // 4 smoothing passes for silky, noise-free clay ambient occlusion
  let src = cavity;
  let dst = smoothed;
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < weldedCount; i++) {
      const neighbors = adjacency[i];
      if (neighbors.length === 0) {
        dst[i] = src[i];
        continue;
      }
      let sum = src[i] * 2;
      for (let j = 0; j < neighbors.length; j++) {
        sum += src[neighbors[j]];
      }
      dst[i] = sum / (neighbors.length + 2);
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }

  return src;
}

function prepareBody(source: THREE.Group): PreparedBody {
  const scene = source.clone(true) as THREE.Group;
  scene.updateMatrixWorld(true);

  const originalBounds = new THREE.Box3().setFromObject(scene);
  const originalSize = originalBounds.getSize(new THREE.Vector3());
  const halfWidth =
    Math.max(Math.abs(originalBounds.min.x), Math.abs(originalBounds.max.x)) || 1;
  const spanY = originalSize.y || 1;

  const shoulderX = halfWidth * 0.28;
  const shoulderY = originalBounds.min.y + spanY * 0.79;
  const faceCenterY = originalBounds.min.y + spanY * 0.938;
  const faceRadiusX = halfWidth * 0.115;
  const faceRadiusY = spanY * 0.056;
  const faceCenterZ = 0.015;
  const faceDepth = 0.112;

  const entries: MeshEntry[] = [];
  let vertexOffset = 0;

  scene.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    mesh.geometry = mesh.geometry.clone();
    const position = mesh.geometry.getAttribute(
      "position"
    ) as THREE.BufferAttribute;
    if (!position) return;

    entries.push({
      mesh,
      position,
      vertexOffset,
      vertexCount: position.count,
    });
    vertexOffset += position.count;
  });

  // Build globally welded vertex graph across all 5 mesh chunks
  const { weldedCount, weldedPos, vertexToWelded, adjacency } =
    buildWeldedGraph(entries);

  const smoothWeights = new Float32Array(weldedCount);

  // 1. Pre-compute smoothing weights for head/face/ears and shorts/pelvis area
  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const ny = (wy - originalBounds.min.y) / spanY;
    const absNx = Math.abs(wx) / halfWidth;

    // Smooth entire head (melts facial features & ears cleanly into mannequin head)
    if (ny > 0.878) {
      const headFade = THREE.MathUtils.smoothstep(ny, 0.878, 0.90);
      smoothWeights[i] = Math.max(smoothWeights[i], 1.0 * headFade);

      // Strongly tuck ears inward so head silhouette is a clean earless oval
      const earY = 1 - Math.min(1, Math.abs(ny - 0.924) / 0.036);
      const earZ = 1 - Math.min(1, Math.abs(wz + 0.005) / 0.075);
      if (earY > 0 && earZ > 0 && absNx > 0.098) {
        const earFactor = Math.min(1, earY * earZ * 1.4);
        const targetX = Math.sign(wx) * halfWidth * 0.110;
        weldedPos[o] = THREE.MathUtils.lerp(wx, targetX, earFactor * 0.96);
      }
    }

    // Smooth out sculpted brief seams in pelvis/groin/upper-thigh
    if (ny >= 0.425 && ny <= 0.568 && absNx < 0.43) {
      const topFade = 1 - THREE.MathUtils.smoothstep(ny, 0.55, 0.568);
      const botFade = THREE.MathUtils.smoothstep(ny, 0.425, 0.445);
      smoothWeights[i] = Math.max(smoothWeights[i], 1.0 * topFade * botFade);
    }
  }

  // 2. Smooth across welded graph BEFORE ellipsoid face blend so no triangle ever folds
  smoothWeldedPositions(weldedPos, adjacency, smoothWeights, 22, 0.62);

  // 3. Blend front face cleanly toward smooth featureless mannequin ellipsoid, then polish
  const faceFinishWeights = new Float32Array(weldedCount);
  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const ny = (wy - originalBounds.min.y) / spanY;

    if (ny > 0.888 && wz > faceCenterZ - 0.005) {
      const fx = wx / faceRadiusX;
      const fy = (wy - faceCenterY) / faceRadiusY;
      const r2 = fx * fx + fy * fy;
      if (r2 < 1.12) {
        const chinTaper = THREE.MathUtils.smoothstep(ny, 0.888, 0.915);
        const blend = (1 - THREE.MathUtils.smoothstep(r2, 0.55, 1.12)) * chinTaper;
        const targetZ =
          faceCenterZ +
          faceDepth * Math.sqrt(Math.max(0, 1 - Math.min(r2, 0.999)));
        weldedPos[o + 2] = THREE.MathUtils.lerp(wz, targetZ, blend);
        faceFinishWeights[i] = 0.9;
      }
    }
    if (ny > 0.876 && ny <= 0.915) {
      faceFinishWeights[i] = Math.max(faceFinishWeights[i], 0.85);
    }
  }
  smoothWeldedPositions(weldedPos, adjacency, faceFinishWeights, 10, 0.58);

  // 4. Apply relaxed A-pose to arms (~30 deg, matching reference image)
  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const ny = (wy - originalBounds.min.y) / spanY;
    const side = Math.sign(wx);
    const armDistance = Math.abs(wx) - shoulderX;
    if (ny > 0.42 && side !== 0 && armDistance > 0) {
      const blendT = THREE.MathUtils.clamp(
        armDistance / (halfWidth - shoulderX),
        0,
        1
      );
      const blend = blendT * blendT * (3 - 2 * blendT);
      const angle = -side * 0.31 * blend;
      const dx = wx - side * shoulderX;
      const dy = wy - shoulderY;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      weldedPos[o] = side * shoulderX + dx * cosine - dy * sine;
      weldedPos[o + 1] = shoulderY + dx * sine + dy * cosine;
    }
  }

  // Write welded world positions back into each mesh's local space & recompute normals
  const world = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  for (const e of entries) {
    for (let i = 0; i < e.vertexCount; i++) {
      const wid = vertexToWelded[e.vertexOffset + i] * 3;
      world.set(weldedPos[wid], weldedPos[wid + 1], weldedPos[wid + 2]);
      e.mesh.worldToLocal(world);
      e.position.setXYZ(i, world.x, world.y, world.z);
    }
    e.position.needsUpdate = true;
    e.mesh.geometry.computeVertexNormals();
    e.mesh.geometry.computeBoundingBox();
    meshes.push(e.mesh);
  }

  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const size = bounds.getSize(new THREE.Vector3());
  const halfWidthAfterPose =
    Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) || 1;
  const halfDepth =
    Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) || 1;
  const spanYAfter = size.y || 1;

  // Compute smooth welded normals + clay cavity AO across all 5 chunks
  const weldedCavity = computeWeldedCavity(
    entries,
    weldedCount,
    weldedPos,
    vertexToWelded,
    adjacency
  );

  const selectionUniform = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    color: BASE_COLOR,
    roughness: 0.50,
    metalness: 0.03,
    envMapIntensity: 0.16,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSelectedRegion = selectionUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aBodyData;
attribute float aCavity;
varying vec4 vBodyData;
varying float vCavity;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vBodyData = aBodyData;
vCavity = aCavity;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uSelectedRegion;
varying vec4 vBodyData;
varying float vCavity;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float bodyX = abs(vBodyData.x);
float bodyY = vBodyData.y;

// Soft ZBrush-style clay cavity darkening in anatomical grooves
float clayAO = mix(1.04, 0.56, smoothstep(0.47, 0.78, vCavity));
diffuseColor.rgb *= clayAO;

// Compression shorts: clean waistband below navel down to mid-upper thigh
float shortsTop = 0.562 - bodyX * 0.015;
float shortsBottom = 0.405 + bodyX * 0.008;
float inShortsX = 1.0 - smoothstep(0.415, 0.435, bodyX);
float shortsMask = (1.0 - smoothstep(shortsTop - 0.0025, shortsTop + 0.0025, bodyY))
  * smoothstep(shortsBottom - 0.0025, shortsBottom + 0.0025, bodyY)
  * inShortsX;

// Waistband & leg hem subtle stitched bands
float waistband = smoothstep(shortsTop - 0.015, shortsTop - 0.012, bodyY)
  * (1.0 - smoothstep(shortsTop - 0.002, shortsTop + 0.001, bodyY));
float hem = smoothstep(shortsBottom + 0.002, shortsBottom + 0.005, bodyY)
  * (1.0 - smoothstep(shortsBottom + 0.012, shortsBottom + 0.015, bodyY));
float seamLine = max(
  smoothstep(shortsTop - 0.016, shortsTop - 0.014, bodyY) * (1.0 - smoothstep(shortsTop - 0.014, shortsTop - 0.012, bodyY)),
  smoothstep(shortsBottom + 0.012, shortsBottom + 0.014, bodyY) * (1.0 - smoothstep(shortsBottom + 0.014, shortsBottom + 0.016, bodyY))
);

// Subtle contact shadow right above waistband & below leg hem
float contactAO = (1.0 - 0.14 * smoothstep(shortsTop + 0.008, shortsTop, bodyY) * step(shortsTop, bodyY) * inShortsX)
  * (1.0 - 0.16 * smoothstep(shortsBottom - 0.008, shortsBottom, bodyY) * step(bodyY, shortsBottom) * inShortsX);
diffuseColor.rgb *= contactAO;

float shortsCavity = mix(1.04, 0.78, smoothstep(0.48, 0.78, vCavity));
vec3 shortsBase = vec3(0.015, 0.016, 0.018) * shortsCavity;
vec3 shortsBand = vec3(0.025, 0.027, 0.030);
vec3 shortsColor = mix(shortsBase, shortsBand, max(waistband, hem) * 0.65);
shortsColor = mix(shortsColor, vec3(0.008, 0.009, 0.010), seamLine * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, shortsColor, shortsMask);

// Selected muscle highlight
float selectedMask = 1.0 - smoothstep(0.25, 0.70, abs(vBodyData.w - uSelectedRegion));
if (abs(uSelectedRegion - 1.0) < 0.25) {
  float chestWidth = 0.40 - abs(bodyY - 0.755) * 0.55;
  float chestHeight = smoothstep(0.70, 0.73, bodyY)
    * (1.0 - smoothstep(0.80, 0.83, bodyY));
  float chestFront = smoothstep(0.10, 0.34, vBodyData.z);
  selectedMask = chestHeight * (1.0 - smoothstep(chestWidth - 0.02, chestWidth + 0.015, bodyX)) * chestFront;
}
if (uSelectedRegion > 0.5) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.19, 0.15), selectedMask * 0.78);
}`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float sTop = 0.562 - abs(vBodyData.x) * 0.015;
float sBot = 0.405 + abs(vBodyData.x) * 0.008;
float sMask = (1.0 - smoothstep(sTop - 0.0025, sTop + 0.0025, vBodyData.y))
  * smoothstep(sBot - 0.0025, sBot + 0.0025, vBodyData.y)
  * (1.0 - smoothstep(0.415, 0.435, abs(vBodyData.x)));
roughnessFactor = mix(roughnessFactor, 0.80, sMask);`
      );
  };
  material.customProgramCacheKey = () => "muscle-map-smooth-body-v3";

  for (const e of entries) {
    const bodyData = new Float32Array(e.vertexCount * 4);
    const cavityData = new Float32Array(e.vertexCount);

    for (let i = 0; i < e.vertexCount; i++) {
      const wid = vertexToWelded[e.vertexOffset + i];
      const wx = weldedPos[wid * 3];
      const wy = weldedPos[wid * 3 + 1];
      const wz = weldedPos[wid * 3 + 2];

      const nx = wx / halfWidthAfterPose;
      const ny = (wy - bounds.min.y) / spanYAfter;
      const nz = wz / halfDepth;
      const region = classifyMuscleRegion(nx, ny, nz);
      const normalizedRegion = region === "abs" ? "core" : region;

      const offset = i * 4;
      bodyData[offset] = nx;
      bodyData[offset + 1] = ny;
      bodyData[offset + 2] = nz;
      bodyData[offset + 3] = normalizedRegion
        ? REGION_UNIFORMS[normalizedRegion] ?? 0
        : 0;
      cavityData[i] = weldedCavity[wid];
    }

    e.mesh.geometry.setAttribute(
      "aBodyData",
      new THREE.BufferAttribute(bodyData, 4)
    );
    e.mesh.geometry.setAttribute(
      "aCavity",
      new THREE.BufferAttribute(cavityData, 1)
    );
    e.mesh.material = material;
    e.mesh.castShadow = true;
    e.mesh.receiveShadow = true;
  }

  return {
    scene,
    meshes,
    material,
    selectionUniform,
    scale: 2.02 / Math.max(size.x, size.y, size.z),
    bounds,
  };
}

function subdivisionForRegion(region: string | null): string | null {
  const groupId = region === "abs" ? "core" : region;
  if (!groupId) return null;
  return (
    ANATOMY_MANIFEST.find((group) => group.id === groupId)?.subdivisions[0]
      ?.id ?? null
  );
}

interface MuscleBodyModelProps {
  selectedSubdivisionId: string | null;
  onSelectSubdivision: (subdivisionId: string | null) => void;
  onHoverMesh: (info: MuscleTargetInfo | null) => void;
  onLoadComplete?: (stats: { muscleCount: number }) => void;
}

export function MuscleBodyModel({
  selectedSubdivisionId,
  onSelectSubdivision,
  onHoverMesh,
  onLoadComplete,
}: MuscleBodyModelProps) {
  const { scene: source } = useGLTF(MODEL_PATH);
  const groupRef = useRef<THREE.Group>(null);
  const body = useMemo(() => prepareBody(source), [source]);
  const selectedGroup = findSubdivisionById(selectedSubdivisionId)?.groupId;

  useEffect(() => {
    body.selectionUniform.value = selectedGroup
      ? REGION_UNIFORMS[selectedGroup] ?? 0
      : 0;
  }, [body, selectedGroup]);

  useEffect(() => {
    const muscleCount = ANATOMY_MANIFEST.reduce(
      (count, group) => count + group.subdivisions.length,
      0
    );
    onLoadComplete?.({ muscleCount });
  }, [onLoadComplete]);

  useEffect(
    () => () => {
      for (const mesh of body.meshes) {
        mesh.geometry.dispose();
      }
      body.material.dispose();
    },
    [body]
  );

  const regionAt = (point: THREE.Vector3) => {
    const localPoint = groupRef.current?.worldToLocal(point.clone()) ?? point;
    const size = body.bounds.getSize(new THREE.Vector3());
    const halfWidth =
      Math.max(Math.abs(body.bounds.min.x), Math.abs(body.bounds.max.x)) || 1;
    const halfDepth =
      Math.max(Math.abs(body.bounds.min.z), Math.abs(body.bounds.max.z)) || 1;
    const nx = localPoint.x / halfWidth;
    const ny = (localPoint.y - body.bounds.min.y) / (size.y || 1);
    const nz = localPoint.z / halfDepth;
    return classifyMuscleRegion(nx, ny, nz);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const subdivisionId = subdivisionForRegion(regionAt(event.point));
    if (subdivisionId) {
      onSelectSubdivision(
        subdivisionId === selectedSubdivisionId ? null : subdivisionId
      );
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const subdivisionId = subdivisionForRegion(regionAt(event.point));
    const subdivision = findSubdivisionById(subdivisionId);
    document.body.style.cursor = subdivision ? "pointer" : "auto";
    onHoverMesh(
      subdivision
        ? {
            name: subdivision.name,
            layer: subdivision.layer,
            fma: subdivision.fma,
            subdivisionId: subdivision.id,
          }
        : null
    );
  };

  const handlePointerOut = () => {
    document.body.style.cursor = "auto";
    onHoverMesh(null);
  };

  return (
    <Center>
      <group ref={groupRef} scale={body.scale}>
        <primitive
          object={body.scene}
          onClick={handleClick}
          onPointerMove={handlePointerMove}
          onPointerOut={handlePointerOut}
        />
      </group>
    </Center>
  );
}

useGLTF.preload(MODEL_PATH);
