"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Center, useGLTF } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { ANATOMY_MANIFEST, findSubdivisionById } from "@/data/anatomyManifest";
import { classifyMuscleSubdivision } from "@/lib/muscleRegions";
import {
  buildEcorcheAtlasForBody,
  resolveGroupId,
  type EcorcheAtlas,
  type MuscleSide,
} from "@/lib/ecorcheMuscleMap";

const MODEL_PATH = "/models/human-body.glb";
const BASE_COLOR = new THREE.Color("#7c7e83");

const SUBDIVISION_UNIFORMS: Record<string, number> = {
  // Chest (1..4)
  pec_major_clavicular: 1,
  pec_major_sternocostal: 2,
  pec_major_abdominal: 3,
  pec_minor: 4,
  // Shoulders (5..7)
  deltoid_anterior: 5,
  deltoid_lateral: 6,
  deltoid_posterior: 7,
  // Biceps (8..10)
  biceps_long_head: 8,
  biceps_short_head: 9,
  brachialis: 10,
  // Triceps (11..13)
  triceps_long_head: 11,
  triceps_lateral_head: 12,
  triceps_medial_head: 13,
  // Forearms (14..16)
  brachioradialis: 14,
  forearm_flexors: 15,
  forearm_extensors: 16,
  // Back (17..23)
  trapezius_upper: 17,
  trapezius_middle: 18,
  trapezius_lower: 19,
  latissimus_dorsi: 20,
  rhomboids: 21,
  teres_major_minor: 22,
  erector_spinae: 23,
  // Core (24..27)
  rectus_abdominis: 24,
  external_oblique: 25,
  internal_oblique: 26,
  transversus_abdominis: 27,
  // Quads (28..31)
  rectus_femoris: 28,
  vastus_lateralis: 29,
  vastus_medialis: 30,
  vastus_intermedius: 31,
  // Hamstrings (32..34)
  biceps_femoris: 32,
  semitendinosus: 33,
  semimembranosus: 34,
  // Glutes (35..37)
  gluteus_maximus: 35,
  gluteus_medius: 36,
  gluteus_minimus: 37,
  // Calves (38..40)
  gastrocnemius_medial: 38,
  gastrocnemius_lateral: 39,
  soleus: 40,
  // Lower leg & Adductors (41..42)
  tibialis_anterior: 41,
  adductor_group: 42,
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
  entries: MeshEntry[];
  weldedPos: Float32Array;
  weldedNorm: Float32Array;
  weldedCavity: Float32Array;
  vertexToWelded: Int32Array;
  adjacency: Int32Array[];
  material: THREE.MeshStandardMaterial;
  selectedUniform: { value: number };
  hoveredUniform: { value: number };
  scale: number;
  bounds: THREE.Box3;
}

interface MeshEntry {
  mesh: THREE.Mesh;
  position: THREE.BufferAttribute;
  vertexOffset: number;
  vertexCount: number;
}

function buildWeldedGraph(entries: MeshEntry[]) {
  let totalVertices = 0;
  for (const e of entries) totalVertices += e.vertexCount;

  const vertexToWelded = new Int32Array(totalVertices);
  const weldedPos: number[] = [];
  // Numeric 53-bit integer spatial key avoids allocating 316k heap strings
  const keyToWelded = new Map<number, number>();
  const world = new THREE.Vector3();

  for (const e of entries) {
    for (let i = 0; i < e.vertexCount; i++) {
      world.fromBufferAttribute(e.position, i);
      e.mesh.localToWorld(world);
      const kx = Math.round(world.x * 800) + 16384;
      const ky = Math.round(world.y * 800) + 16384;
      const kz = Math.round(world.z * 800) + 16384;
      const key = kx * 1073741824 + ky * 32768 + kz;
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
  // Flat 6-slot fixed neighbor buffer per vertex (falls back only if >6) avoids 150k Set allocations
  const deg = new Uint8Array(weldedCount);
  const flatNb = new Int32Array(weldedCount * 8);

  const addEdge = (a: number, b: number) => {
    if (a === b) return;
    const da = deg[a];
    const baseA = a * 8;
    for (let k = 0; k < da; k++) {
      if (flatNb[baseA + k] === b) return;
    }
    if (da < 8) {
      flatNb[baseA + da] = b;
      deg[a] = da + 1;
    }
  };

  for (const e of entries) {
    const index = e.mesh.geometry.getIndex();
    const base = e.vertexOffset;
    if (index) {
      const arr = index.array;
      for (let i = 0; i < arr.length; i += 3) {
        const a = vertexToWelded[base + arr[i]];
        const b = vertexToWelded[base + arr[i + 1]];
        const c = vertexToWelded[base + arr[i + 2]];
        addEdge(a, b);
        addEdge(b, a);
        addEdge(b, c);
        addEdge(c, b);
        addEdge(c, a);
        addEdge(a, c);
      }
    } else {
      for (let i = 0; i + 2 < e.vertexCount; i += 3) {
        const a = vertexToWelded[base + i];
        const b = vertexToWelded[base + i + 1];
        const c = vertexToWelded[base + i + 2];
        addEdge(a, b);
        addEdge(b, a);
        addEdge(b, c);
        addEdge(c, b);
        addEdge(c, a);
        addEdge(a, c);
      }
    }
  }

  const adjacency: Int32Array[] = new Array(weldedCount);
  for (let i = 0; i < weldedCount; i++) {
    const base = i * 8;
    adjacency[i] = flatNb.slice(base, base + deg[i]);
  }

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
  // Only iterate over active vertices (head + shorts ~25% of mesh) for huge speedup
  const activeList: number[] = [];
  for (let i = 0; i < adjacency.length; i++) {
    if (weights[i] > 0.001 && adjacency[i].length > 0) {
      activeList.push(i);
    }
  }
  const active = Int32Array.from(activeList);
  const next = new Float32Array(active.length * 3);

  for (let iter = 0; iter < iterations; iter++) {
    for (let k = 0; k < active.length; k++) {
      const i = active[k];
      const o = i * 3;
      const px = weldedPos[o];
      const py = weldedPos[o + 1];
      const pz = weldedPos[o + 2];
      const neighbors = adjacency[i];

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
      const blend = weights[i] * lambda;
      const ko = k * 3;
      next[ko] = px + (ax * inv - px) * blend;
      next[ko + 1] = py + (ay * inv - py) * blend;
      next[ko + 2] = pz + (az * inv - pz) * blend;
    }

    for (let k = 0; k < active.length; k++) {
      const o = active[k] * 3;
      const ko = k * 3;
      weldedPos[o] = next[ko];
      weldedPos[o + 1] = next[ko + 1];
      weldedPos[o + 2] = next[ko + 2];
    }
  }
}

function computeWeldedNormalsAndCavity(
  entries: MeshEntry[],
  weldedCount: number,
  weldedPos: Float32Array,
  vertexToWelded: Int32Array,
  adjacency: Int32Array[]
) {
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

  // Gentle 2-pass normal smoothing eliminates single-vertex specular glints on seams
  const normTmp = new Float32Array(weldedNorm.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < weldedCount; i++) {
      const o = i * 3;
      const neighbors = adjacency[i];
      let nx = weldedNorm[o] * 3;
      let ny = weldedNorm[o + 1] * 3;
      let nz = weldedNorm[o + 2] * 3;
      for (let j = 0; j < neighbors.length; j++) {
        const nb = neighbors[j] * 3;
        nx += weldedNorm[nb];
        ny += weldedNorm[nb + 1];
        nz += weldedNorm[nb + 2];
      }
      const len = Math.hypot(nx, ny, nz) || 1;
      normTmp[o] = nx / len;
      normTmp[o + 1] = ny / len;
      normTmp[o + 2] = nz / len;
    }
    weldedNorm.set(normTmp);
  }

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
    cavity[i] = THREE.MathUtils.clamp(0.5 + meanCurv * 1.15, 0, 1);
  }

  let src = cavity;
  let dst = smoothed;
  for (let iter = 0; iter < 2; iter++) {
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

  return { weldedNorm, weldedCavity: src };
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
  const faceCenterY = originalBounds.min.y + spanY * 0.930;
  const faceRadiusX = halfWidth * 0.114;
  const faceRadiusY = spanY * 0.066;
  const faceCenterZ = 0.008;
  const faceDepth = 0.068;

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

  const { weldedCount, weldedPos, vertexToWelded, adjacency } =
    buildWeldedGraph(entries);

  const smoothWeights = new Float32Array(weldedCount);

  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const ny = (wy - originalBounds.min.y) / spanY;
    const absNx = Math.abs(wx) / halfWidth;

    // 1. Smooth entire head & chin-to-neck transition (no hard cutoff) & tuck ears
    if (ny > 0.862) {
      const headFade = THREE.MathUtils.smoothstep(ny, 0.862, 0.892);
      smoothWeights[i] = Math.max(smoothWeights[i], 1.0 * headFade);

      const earY = 1 - Math.min(1, Math.abs(ny - 0.924) / 0.036);
      const earZ = 1 - Math.min(1, Math.abs(wz + 0.005) / 0.075);
      if (earY > 0 && earZ > 0 && absNx > 0.098) {
        const earFactor = Math.min(1, earY * earZ * 1.4);
        const targetX = Math.sign(wx) * halfWidth * 0.110;
        weldedPos[o] = THREE.MathUtils.lerp(wx, targetX, earFactor * 0.96);
      }
    }

    // 2. Smooth out sculpted brief seams & groin contour so compression shorts look clean and natural
    if (ny >= 0.412 && ny <= 0.578 && absNx < 0.44) {
      const topFade = 1 - THREE.MathUtils.smoothstep(ny, 0.558, 0.578);
      const botFade = THREE.MathUtils.smoothstep(ny, 0.412, 0.432);
      smoothWeights[i] = Math.max(smoothWeights[i], 1.0 * topFade * botFade);
    }
  }

  // 2. Smooth head & shorts/pelvis across welded graph (fast active-only loop)
  smoothWeldedPositions(weldedPos, adjacency, smoothWeights, 26, 0.68);

  // 4. Relaxed A-pose (~22 deg, closer to torso like reference image) & straighter feet
  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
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
      const angle = -side * 0.40 * blend;
      const dx = wx - side * shoulderX;
      const dy = wy - shoulderY;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      weldedPos[o] = side * shoulderX + dx * cosine - dy * sine;
      weldedPos[o + 1] = shoulderY + dx * sine + dy * cosine;
    }

    // Slightly straighten outward foot splay toward front
    if (ny < 0.065 && side !== 0) {
      const footFade = 1 - THREE.MathUtils.smoothstep(ny, 0.025, 0.065);
      const ankleX = side * halfWidth * 0.14;
      const footAngle = side * 0.14 * footFade;
      const fx = wx - ankleX;
      const fz = wz;
      const cosF = Math.cos(footAngle);
      const sinF = Math.sin(footAngle);
      weldedPos[o] = ankleX + fx * cosF - fz * sinF;
      weldedPos[o + 2] = fx * sinF + fz * cosF;
    }
  }

  // Write posed positions & compute initial normals before shorts physical thickness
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
    meshes.push(e.mesh);
  }

  scene.updateMatrixWorld(true);
  const preBounds = new THREE.Box3().setFromObject(scene);
  const preSize = preBounds.getSize(new THREE.Vector3());
  const preHalfWidth =
    Math.max(Math.abs(preBounds.min.x), Math.abs(preBounds.max.x)) || 1;
  const preHalfDepth =
    Math.max(Math.abs(preBounds.min.z), Math.abs(preBounds.max.z)) || 1;
  const preSpanY = preSize.y || 1;

  // Compute welded normals for physical shorts inflation & pro-bodybuilder muscle sculpting
  const { weldedNorm: preNorm } = computeWeldedNormalsAndCavity(
    entries,
    weldedCount,
    weldedPos,
    vertexToWelded,
    adjacency
  );

  // 5. Pro-bodybuilder hypertrophy sculpting + compression shorts 3D relief
  const thicknessScale = preSpanY * 0.0018;
  const muscleScale = preSpanY * 0.0032;

  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const bodyX = Math.abs(wx) / preHalfWidth;
    const bodyY = (wy - preBounds.min.y) / preSpanY;
    const bodyZ = wz / preHalfDepth;

    // 5a. Pro-bodybuilder muscle fullness & separation
    let sculpt = 0;
    if (bodyZ > 0.08) {
      // Fuller upper/mid pectorals with crisp sternum & lower-pec separation
      const pecY =
        THREE.MathUtils.smoothstep(bodyY, 0.715, 0.735) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.785, 0.805));
      const pecX =
        THREE.MathUtils.smoothstep(bodyX, 0.012, 0.035) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.19, 0.24));
      sculpt += pecY * pecX * 1.15;

      // Chiseled 6-pack rectus abdominis blocks
      const abY =
        THREE.MathUtils.smoothstep(bodyY, 0.575, 0.592) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.692, 0.712));
      const abX =
        THREE.MathUtils.smoothstep(bodyX, 0.012, 0.028) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.095, 0.125));
      const abSeg = Math.pow(Math.abs(Math.sin((bodyY - 0.575) * Math.PI * 24)), 0.45);
      sculpt += abY * abX * abSeg * 0.75;

      // Quad sweep (rectus femoris & vastus lateralis/medialis)
      const quadY =
        THREE.MathUtils.smoothstep(bodyY, 0.295, 0.325) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.395, 0.415));
      const quadX =
        THREE.MathUtils.smoothstep(bodyX, 0.06, 0.10) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.21, 0.25));
      sculpt += quadY * quadX * 0.7;

      // Serratus anterior & external oblique rib-cage ridges
      const serrY =
        THREE.MathUtils.smoothstep(bodyY, 0.615, 0.640) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.700, 0.720));
      const serrX =
        THREE.MathUtils.smoothstep(bodyX, 0.13, 0.16) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.22, 0.26));
      const serrRibs = Math.pow(Math.abs(Math.sin((bodyY - bodyX * 0.45) * Math.PI * 26)), 0.5);
      sculpt += serrY * serrX * serrRibs * 0.55;
    }

    // Posterior latissimus dorsi & gastrocnemius calf diamond definition
    if (bodyZ < -0.06) {
      const latY =
        THREE.MathUtils.smoothstep(bodyY, 0.59, 0.63) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.73, 0.77));
      const latX =
        THREE.MathUtils.smoothstep(bodyX, 0.08, 0.13) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.23, 0.28));
      sculpt += latY * latX * 0.75;

      const calfY =
        THREE.MathUtils.smoothstep(bodyY, 0.155, 0.185) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.245, 0.275));
      const calfX =
        THREE.MathUtils.smoothstep(bodyX, 0.08, 0.11) *
        (1 - THREE.MathUtils.smoothstep(bodyX, 0.19, 0.23));
      sculpt += calfY * calfX * 0.65;
    }

    // Fuller 3D-capped deltoids (front, side, rear) & bicep/brachioradialis fullness
    const deltY =
      THREE.MathUtils.smoothstep(bodyY, 0.732, 0.755) *
      (1 - THREE.MathUtils.smoothstep(bodyY, 0.805, 0.825));
    const deltX =
      THREE.MathUtils.smoothstep(bodyX, 0.27, 0.32) *
      (1 - THREE.MathUtils.smoothstep(bodyX, 0.42, 0.48));
    sculpt += deltY * deltX * 0.95;

    if (bodyX > 0.36 && bodyY > 0.53 && bodyY < 0.72) {
      const armBell =
        THREE.MathUtils.smoothstep(bodyY, 0.54, 0.58) *
        (1 - THREE.MathUtils.smoothstep(bodyY, 0.69, 0.72));
      sculpt += armBell * 0.50;
    }

    if (sculpt > 0.001) {
      const mOff = muscleScale * sculpt;
      weldedPos[o] += preNorm[o] * mOff;
      weldedPos[o + 1] += preNorm[o + 1] * mOff;
      weldedPos[o + 2] += preNorm[o + 2] * mOff;
    }

    // 5b. Compression shorts physical 3D thickness & waistband/hem relief (smooth hugging transition)
    const shortsTop = 0.560 - bodyX * 0.004 + (1 - THREE.MathUtils.smoothstep(bodyZ, -0.25, 0.10)) * 0.016;
    const shortsBottom = 0.408 + bodyX * 0.003;
    const inX = 1 - THREE.MathUtils.smoothstep(bodyX, 0.47, 0.50);
    const topMask = 1 - THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.008, shortsTop + 0.008);
    const botMask = THREE.MathUtils.smoothstep(bodyY, shortsBottom - 0.008, shortsBottom + 0.008);
    const mask = topMask * botMask * inX;

    if (mask > 0.001) {
      const waistbandBoost =
        THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.015, shortsTop - 0.010) *
        (1 - THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.003, shortsTop + 0.001));
      const hemBoost =
        THREE.MathUtils.smoothstep(bodyY, shortsBottom + 0.002, shortsBottom + 0.006) *
        (1 - THREE.MathUtils.smoothstep(bodyY, shortsBottom + 0.011, shortsBottom + 0.015));
      const offset = preSpanY * 0.0007 * mask * (1.0 + 0.5 * Math.max(waistbandBoost, hemBoost));
      weldedPos[o] += preNorm[o] * offset;
      weldedPos[o + 1] += preNorm[o + 1] * offset;
      weldedPos[o + 2] += preNorm[o + 2] * offset;
    }
  }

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
  }

  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const size = bounds.getSize(new THREE.Vector3());
  const halfWidthAfterPose =
    Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) || 1;
  const halfDepth =
    Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) || 1;
  const spanYAfter = size.y || 1;

  const { weldedNorm, weldedCavity } = computeWeldedNormalsAndCavity(
    entries,
    weldedCount,
    weldedPos,
    vertexToWelded,
    adjacency
  );

  const selectedUniform = { value: 0 };
  const hoveredUniform = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    color: BASE_COLOR,
    roughness: 0.46,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSelectedSubdivision = selectedUniform;
    shader.uniforms.uHoveredSubdivision = hoveredUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aBodyData;
attribute float aCavity;
attribute float aSelectMask;
attribute float aHoverMask;
varying vec4 vBodyData;
varying float vCavity;
varying float vSelectMask;
varying float vHoverMask;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vBodyData = aBodyData;
vCavity = aCavity;
vSelectMask = aSelectMask;
vHoverMask = aHoverMask;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uSelectedSubdivision;
uniform float uHoveredSubdivision;
varying vec4 vBodyData;
varying float vCavity;
varying float vSelectMask;
varying float vHoverMask;

float band(float v, float lo, float hi, float f) {
  return smoothstep(lo - f, lo + f, v) * (1.0 - smoothstep(hi - f, hi + f, v));
}

float armCenterX(float by) {
  return 0.40 + max(0.0, 0.76 - by) * 1.60;
}

float legCenterX(float by) {
  return 0.148 - max(0.0, 0.42 - by) * 0.065;
}

float subdivisionMask(float id, float bx, float by, float bz) {
  if (id < 0.5) return 0.0;
  float front = smoothstep(0.02, 0.20, bz);
  float back = smoothstep(-0.02, -0.20, bz);
  float torso = 1.0 - smoothstep(0.28, 0.33, bx);

  // Chest (1..4) — curved clavicle top, lower pec fold, sternum cleft, deltopectoral groove
  float pecBottom = 0.712 + pow(max(0.0, bx - 0.08), 1.5) * 0.32;
  float pecTop = 0.808 - bx * 0.04;
  float pecOuter = 0.275 - max(0.0, 0.765 - by) * 0.35;
  float pecShape = smoothstep(0.008, 0.024, bx) * (1.0 - smoothstep(pecOuter - 0.014, pecOuter + 0.008, bx))
    * smoothstep(pecBottom - 0.010, pecBottom + 0.010, by)
    * (1.0 - smoothstep(pecTop - 0.010, pecTop + 0.010, by)) * front;

  if (id < 1.5) return pecShape * smoothstep(0.762, 0.774, by);
  if (id < 2.5) return pecShape * band(by, 0.738, 0.768, 0.008);
  if (id < 3.5) return pecShape * (1.0 - smoothstep(0.732, 0.744, by));
  if (id < 4.5) return band(by, 0.728, 0.778, 0.010) * band(bx, 0.07, 0.21, 0.012) * front;

  // Shoulders (5..7) — teardrop deltoid cap, mutually exclusive anterior/lateral/posterior (arm Z center ~ -0.06)
  float deltInner = 0.32 + max(0.0, 0.78 - by) * 0.35;
  float deltOuter = 0.62 - max(0.0, by - 0.79) * 0.65;
  float deltCap = band(by, 0.720, 0.822, 0.010) * band(bx, deltInner, deltOuter, 0.016);
  if (id < 5.5) return deltCap * smoothstep(0.00, 0.10, bz);
  if (id < 6.5) return deltCap * (1.0 - smoothstep(0.10, 0.24, abs(bz + 0.06)));
  if (id < 7.5) return deltCap * smoothstep(-0.10, -0.22, bz);

  // Angled arm & forearm local cross-axis coordinate (arm Z center ~ -0.08)
  float ac = armCenterX(by);
  float armMask = band(bx, ac - 0.18, ac + 0.18, 0.020);
  float armFront = smoothstep(-0.20, -0.02, bz);
  float armBack = smoothstep(-0.04, -0.22, bz);

  // Biceps (8..10)
  if (id < 8.5) return band(by, 0.625, 0.726, 0.012) * band(bx, ac - 0.01, ac + 0.16, 0.018) * armFront;
  if (id < 9.5) return band(by, 0.625, 0.726, 0.012) * band(bx, ac - 0.15, ac + 0.01, 0.018) * armFront;
  if (id < 10.5) return band(by, 0.608, 0.675, 0.010) * band(bx, ac + 0.00, ac + 0.16, 0.018) * smoothstep(-0.24, -0.04, bz);

  // Triceps (11..13)
  if (id < 11.5) return band(by, 0.625, 0.726, 0.012) * band(bx, ac - 0.15, ac + 0.01, 0.018) * armBack;
  if (id < 12.5) return band(by, 0.635, 0.726, 0.012) * band(bx, ac + 0.00, ac + 0.16, 0.018) * armBack;
  if (id < 13.5) return band(by, 0.608, 0.675, 0.010) * armMask * armBack;

  // Forearms (14..16) — aligned to actual upper/mid forearm (0.495..0.642)
  if (id < 14.5) return band(by, 0.562, 0.642, 0.012) * band(bx, ac - 0.04, ac + 0.22, 0.020) * smoothstep(-0.45, -0.10, bz);
  if (id < 15.5) return band(by, 0.495, 0.595, 0.012) * armMask * armFront;
  if (id < 16.5) return band(by, 0.495, 0.595, 0.012) * armMask * armBack;

  // Back (17..23)
  if (id < 17.5) return band(by, 0.785, 0.848, 0.010) * (1.0 - smoothstep(0.19, 0.25, bx));
  if (id < 18.5) return band(by, 0.730, 0.785, 0.010) * (1.0 - smoothstep(0.13, 0.18, bx)) * back;
  if (id < 19.5) return band(by, 0.665, 0.732, 0.010) * (1.0 - smoothstep(0.10, 0.15, bx)) * back;
  if (id < 20.5) return band(by, 0.575, 0.745, 0.012) * band(bx, 0.06, 0.27, 0.016) * back;
  if (id < 21.5) return band(by, 0.715, 0.775, 0.010) * band(bx, 0.03, 0.16, 0.012) * back;
  if (id < 22.5) return band(by, 0.700, 0.760, 0.010) * band(bx, 0.14, 0.26, 0.012) * back;
  if (id < 23.5) return band(by, 0.570, 0.680, 0.012) * (1.0 - smoothstep(0.07, 0.11, bx)) * back;

  // Core (24..27)
  float abWidth = 0.105 + max(0.0, by - 0.57) * 0.08;
  if (id < 24.5) return band(by, 0.562, 0.710, 0.008) * smoothstep(0.005, 0.018, bx) * (1.0 - smoothstep(abWidth - 0.010, abWidth + 0.010, bx)) * front;
  if (id < 25.5) return band(by, 0.562, 0.702, 0.008) * band(bx, abWidth, 0.25, 0.014) * smoothstep(-0.06, 0.16, bz);
  if (id < 26.5) return band(by, 0.562, 0.655, 0.010) * band(bx, 0.10, 0.23, 0.014) * front;
  if (id < 27.5) return band(by, 0.562, 0.665, 0.010) * torso * front;

  // Leg centerline coordinate
  float lc = legCenterX(by);

  // Quads (28..31)
  if (id < 28.5) return band(by, 0.305, 0.415, 0.010) * band(bx, lc - 0.038, lc + 0.038, 0.012) * front;
  if (id < 29.5) return band(by, 0.295, 0.415, 0.010) * band(bx, lc + 0.025, lc + 0.125, 0.014) * smoothstep(-0.06, 0.14, bz);
  if (id < 30.5) return band(by, 0.285, 0.362, 0.010) * band(bx, lc - 0.095, lc - 0.002, 0.012) * front;
  if (id < 31.5) return band(by, 0.305, 0.415, 0.010) * band(bx, lc - 0.06, lc + 0.08, 0.014) * front;

  // Hamstrings (32..34)
  if (id < 32.5) return band(by, 0.295, 0.415, 0.010) * band(bx, lc + 0.018, lc + 0.115, 0.014) * back;
  if (id < 33.5) return band(by, 0.295, 0.415, 0.010) * band(bx, lc - 0.032, lc + 0.024, 0.012) * back;
  if (id < 34.5) return band(by, 0.295, 0.415, 0.010) * band(bx, lc - 0.095, lc - 0.024, 0.012) * back;

  // Glutes (35..37)
  if (id < 35.5) return band(by, 0.455, 0.555, 0.012) * (1.0 - smoothstep(0.20, 0.25, bx)) * back;
  if (id < 36.5) return band(by, 0.520, 0.575, 0.010) * band(bx, 0.14, 0.26, 0.014) * smoothstep(0.05, -0.20, bz);
  if (id < 37.5) return band(by, 0.505, 0.562, 0.010) * band(bx, 0.11, 0.23, 0.014) * back;

  // Calves (38..40)
  if (id < 38.5) return band(by, 0.160, 0.275, 0.010) * band(bx, lc - 0.075, lc + 0.005, 0.010) * back;
  if (id < 39.5) return band(by, 0.160, 0.275, 0.010) * band(bx, lc - 0.005, lc + 0.085, 0.010) * back;
  if (id < 40.5) return band(by, 0.068, 0.185, 0.010) * band(bx, lc - 0.075, lc + 0.085, 0.012) * back;

  // Lower leg anterior & Adductors (41..42)
  if (id < 41.5) return band(by, 0.075, 0.270, 0.010) * band(bx, lc - 0.055, lc + 0.065, 0.012) * smoothstep(0.04, 0.22, bz);
  if (id < 42.5) return band(by, 0.340, 0.408, 0.010) * band(bx, 0.03, lc - 0.038, 0.010);

  return 0.0;
}

// Procedural anatomical striated muscle-fiber color (clean directional fibers, no center pinch)
vec3 muscleTissueColor(float id, float mask, float bx, float by, float bz, float cavityAO) {
  float coord = 0.0;
  if (id < 4.5) {
    // Chest: smooth horizontal-fanning fibers from sternum toward shoulder (no starburst pinch)
    coord = (by - 0.755 + (by - 0.755) * bx * 1.6) * 240.0;
  } else if (id < 7.5) {
    // Deltoids: clean downward-converging fibers
    coord = (bx - 0.38 + (0.80 - by) * 0.25) * 230.0;
  } else if (id >= 23.5 && id < 24.5) {
    // Rectus abdominis: vertical fibers
    coord = bx * 260.0;
  } else if (id >= 16.5 && id < 27.5) {
    // Back / Obliques: diagonal fibers
    coord = (bx * 0.7 + by * 0.7) * 220.0;
  } else {
    // Limbs (Biceps, Triceps, Forearms, Quads, Hamstrings, Calves): longitudinal fibers
    coord = (bx * 0.92 + bz * 0.38) * 240.0;
  }

  float majorBundles = 0.5 + 0.5 * sin(coord + sin(by * 42.0) * 0.6);
  float fineFibers = 0.5 + 0.5 * sin(coord * 2.8 + by * 24.0);
  float striation = mix(majorBundles, fineFibers, 0.40);

  vec3 deepBelly = vec3(0.14, 0.008, 0.008);
  vec3 brightFiber = vec3(0.48, 0.028, 0.024);

  vec3 muscleCol = mix(deepBelly, brightFiber, striation);
  // Subtle darker border definition for crisp anatomical edges
  float borderDarken = mix(0.80, 1.0, smoothstep(0.05, 0.45, mask));
  return muscleCol * cavityAO * borderDarken;
}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float bodyX = abs(vBodyData.x);
float bodyY = vBodyData.y;
float bodyZ = vBodyData.z;

// Soft ZBrush-style clay cavity darkening in anatomical grooves (sharper pro-bodybuilder definition)
float clayAO = mix(1.06, 0.42, smoothstep(0.45, 0.72, vCavity));
diffuseColor.rgb *= clayAO;

// Original compression shorts: clean level waistband below navel down to mid-upper thigh
float shortsTop = 0.560 - bodyX * 0.004 + (1.0 - smoothstep(-0.25, 0.10, bodyZ)) * 0.016;
float shortsBottom = 0.408 + bodyX * 0.003;
float inShortsX = 1.0 - smoothstep(0.47, 0.50, bodyX);
float shortsMask = (1.0 - smoothstep(shortsTop - 0.0025, shortsTop + 0.0025, bodyY))
  * smoothstep(shortsBottom - 0.0025, shortsBottom + 0.0025, bodyY)
  * inShortsX;

float waistband = smoothstep(shortsTop - 0.015, shortsTop - 0.011, bodyY)
  * (1.0 - smoothstep(shortsTop - 0.002, shortsTop + 0.001, bodyY));
float hem = smoothstep(shortsBottom + 0.002, shortsBottom + 0.005, bodyY)
  * (1.0 - smoothstep(shortsBottom + 0.011, shortsBottom + 0.014, bodyY));
float sideSeam = (1.0 - smoothstep(0.01, 0.04, abs(bodyZ))) * smoothstep(0.20, 0.28, bodyX);
float seamLine = max(
  max(
    smoothstep(shortsTop - 0.016, shortsTop - 0.014, bodyY) * (1.0 - smoothstep(shortsTop - 0.014, shortsTop - 0.012, bodyY)),
    smoothstep(shortsBottom + 0.011, shortsBottom + 0.013, bodyY) * (1.0 - smoothstep(shortsBottom + 0.013, shortsBottom + 0.015, bodyY))
  ),
  sideSeam * 0.40
);

// Subtle contact shadow right above waistband & below leg hem
float contactAO = (1.0 - 0.14 * smoothstep(shortsTop + 0.008, shortsTop, bodyY) * step(shortsTop, bodyY) * inShortsX)
  * (1.0 - 0.16 * smoothstep(shortsBottom - 0.008, shortsBottom, bodyY) * step(bodyY, shortsBottom) * inShortsX);
diffuseColor.rgb *= contactAO;

float shortsCavity = mix(1.03, 0.84, smoothstep(0.48, 0.78, vCavity));
vec3 shortsBase = vec3(0.015, 0.016, 0.019) * shortsCavity;
vec3 shortsBand = vec3(0.025, 0.027, 0.031);
vec3 shortsColor = mix(shortsBase, shortsBand, max(waistband, hem) * 0.65);
shortsColor = mix(shortsColor, vec3(0.007, 0.008, 0.009), seamLine * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, shortsColor, shortsMask);

// Organic 3D anatomical muscle-fiber hover & selection highlights — NEVER highlight shorts, private areas, or glutes
float hoverMask = clamp(vHoverMask, 0.0, 1.0) * (1.0 - shortsMask);
float selectMask = clamp(vSelectMask, 0.0, 1.0) * (1.0 - shortsMask);
if (uHoveredSubdivision >= 34.5 && uHoveredSubdivision <= 37.5) hoverMask = 0.0;
if (uSelectedSubdivision >= 34.5 && uSelectedSubdivision <= 37.5) selectMask = 0.0;

if (uHoveredSubdivision > 0.5 && abs(uHoveredSubdivision - uSelectedSubdivision) > 0.25) {
  vec3 hoverMuscle = muscleTissueColor(uHoveredSubdivision, hoverMask, bodyX, bodyY, bodyZ, clayAO);
  diffuseColor.rgb = mix(diffuseColor.rgb, hoverMuscle, hoverMask * 0.48);
}
if (uSelectedSubdivision > 0.5) {
  vec3 selectMuscle = muscleTissueColor(uSelectedSubdivision, selectMask, bodyX, bodyY, bodyZ, clayAO);
  diffuseColor.rgb = mix(diffuseColor.rgb, selectMuscle, selectMask * 0.94);
}`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float sTop = 0.560 - abs(vBodyData.x) * 0.004 + (1.0 - smoothstep(-0.25, 0.10, vBodyData.z)) * 0.016;
float sBot = 0.408 + abs(vBodyData.x) * 0.003;
float sMask = (1.0 - smoothstep(sTop - 0.0025, sTop + 0.0025, vBodyData.y))
  * smoothstep(sBot - 0.0025, sBot + 0.0025, vBodyData.y)
  * (1.0 - smoothstep(0.47, 0.50, abs(vBodyData.x)));
roughnessFactor = mix(roughnessFactor, 0.84, sMask);
float selMuscleMask = clamp(vSelectMask, 0.0, 1.0) * (1.0 - sMask);
if (uSelectedSubdivision >= 34.5 && uSelectedSubdivision <= 37.5) selMuscleMask = 0.0;
roughnessFactor = mix(roughnessFactor, 0.30, selMuscleMask * step(0.5, uSelectedSubdivision));`
      );
  };
  material.customProgramCacheKey = () => "muscle-map-organic-shorts-v7";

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
      const subId = classifyMuscleSubdivision(nx, ny, nz);

      const offset = i * 4;
      bodyData[offset] = nx;
      bodyData[offset + 1] = ny;
      bodyData[offset + 2] = nz;
      bodyData[offset + 3] = subId ? SUBDIVISION_UNIFORMS[subId] ?? 0 : 0;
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
    e.mesh.geometry.setAttribute(
      "aSelectMask",
      new THREE.BufferAttribute(new Float32Array(e.vertexCount), 1)
    );
    e.mesh.geometry.setAttribute(
      "aHoverMask",
      new THREE.BufferAttribute(new Float32Array(e.vertexCount), 1)
    );
    e.mesh.material = material;
    e.mesh.castShadow = true;
    e.mesh.receiveShadow = true;
  }

  return {
    scene,
    meshes,
    entries,
    weldedPos,
    weldedNorm,
    weldedCavity,
    vertexToWelded,
    adjacency,
    material,
    selectedUniform,
    hoveredUniform,
    scale: 2.04 / Math.max(size.x, size.y, size.z),
    bounds,
  };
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
  const [atlas, setAtlas] = useState<EcorcheAtlas | null>(null);
  const [selectedSide, setSelectedSide] = useState<MuscleSide | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<{
    subId: string | null;
    side: MuscleSide | null;
  }>({ subId: null, side: null });
  const clickSideLockRef = useRef<MuscleSide | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    buildEcorcheAtlasForBody(
      body.weldedPos,
      body.weldedNorm,
      body.weldedCavity,
      body.adjacency,
      body.bounds
    ).then((built) => {
      if (!cancelled && built) setAtlas(built);
    });
    return () => {
      cancelled = true;
    };
  }, [body]);

  useEffect(() => {
    // If selection came from sidebar (not a 3D click), highlight both sides
    if (clickSideLockRef.current !== undefined) {
      clickSideLockRef.current = undefined;
    } else {
      setSelectedSide(null);
    }
  }, [selectedSubdivisionId]);

  useEffect(() => {
    body.selectedUniform.value = selectedSubdivisionId
      ? SUBDIVISION_UNIFORMS[selectedSubdivisionId] ?? 0
      : 0;

    if (!atlas) return;
    const weldedMask = atlas.getMask(selectedSubdivisionId, selectedSide);
    for (const e of body.entries) {
      const attr = e.mesh.geometry.getAttribute(
        "aSelectMask"
      ) as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < e.vertexCount; i++) {
        arr[i] = weldedMask[body.vertexToWelded[e.vertexOffset + i]];
      }
      attr.needsUpdate = true;
    }
  }, [body, atlas, selectedSubdivisionId, selectedSide]);

  useEffect(() => {
    body.hoveredUniform.value = hoveredTarget.subId
      ? SUBDIVISION_UNIFORMS[hoveredTarget.subId] ?? 0
      : 0;

    if (!atlas) return;
    const weldedMask = atlas.getMask(hoveredTarget.subId, hoveredTarget.side);
    for (const e of body.entries) {
      const attr = e.mesh.geometry.getAttribute(
        "aHoverMask"
      ) as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < e.vertexCount; i++) {
        arr[i] = weldedMask[body.vertexToWelded[e.vertexOffset + i]];
      }
      attr.needsUpdate = true;
    }
  }, [body, atlas, hoveredTarget]);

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

  const hitAtEvent = (
    event: ThreeEvent<MouseEvent | PointerEvent>
  ): { subId: string; groupId: string; side: MuscleSide } | null => {
    if (atlas && groupRef.current) {
      // Read the exact cavity-watershed muscle label at the clicked surface vertex first
      // so hit-testing matches the sculpted muscle cutting borders 100% pixel-for-pixel,
      // and corroborate with Three.js mesh raycasting against aligned Écorché meshes.
      if (event.face) {
        const hitMesh = event.object as THREE.Mesh;
        const entry = body.entries.find((e) => e.mesh === hitMesh);
        if (entry) {
          const wid = body.vertexToWelded[entry.vertexOffset + event.face.a];
          const target = atlas.vertexTarget[wid];
          if (target) {
            const [groupId, side] = target.split(":");
            const subId =
              ANATOMY_MANIFEST.find((g) => g.id === groupId)?.subdivisions[0]
                ?.id ?? "";
            if (subId) {
              return {
                subId,
                groupId,
                side: (side as MuscleSide) || "midline",
              };
            }
          }
        }
      }

      const localOrigin = groupRef.current.worldToLocal(event.point.clone());
      const worldForward = event.point
        .clone()
        .addScaledVector(event.ray.direction, 1);
      const localDir = groupRef.current
        .worldToLocal(worldForward)
        .sub(localOrigin)
        .normalize();
      localOrigin.addScaledVector(localDir, -0.015);

      const rayHit = atlas.raycastLocal(localOrigin, localDir);
      if (rayHit) {
        return {
          subId: rayHit.subdivisionId,
          groupId: rayHit.groupId,
          side: rayHit.side,
        };
      }
      return null;
    }

    const localPoint =
      groupRef.current?.worldToLocal(event.point.clone()) ?? event.point;
    const size = body.bounds.getSize(new THREE.Vector3());
    const halfWidth =
      Math.max(Math.abs(body.bounds.min.x), Math.abs(body.bounds.max.x)) || 1;
    const halfDepth =
      Math.max(Math.abs(body.bounds.min.z), Math.abs(body.bounds.max.z)) || 1;
    const nx = localPoint.x / halfWidth;
    const ny = (localPoint.y - body.bounds.min.y) / (size.y || 1);
    const nz = localPoint.z / halfDepth;
    const subId = classifyMuscleSubdivision(nx, ny, nz);
    if (!subId) return null;
    const groupId = resolveGroupId(subId) ?? "";
    const side: MuscleSide = localPoint.x >= 0 ? "left" : "right";
    return { subId, groupId, side };
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const hit = hitAtEvent(event);
    if (hit) {
      const selectedGroup = resolveGroupId(selectedSubdivisionId);
      const sameTarget =
        hit.groupId === selectedGroup && hit.side === selectedSide;
      if (sameTarget) {
        clickSideLockRef.current = null;
        setSelectedSide(null);
        onSelectSubdivision(null);
      } else {
        clickSideLockRef.current = hit.side;
        setSelectedSide(hit.side);
        onSelectSubdivision(hit.subId);
      }
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const hit = hitAtEvent(event);
    const subdivision = findSubdivisionById(hit?.subId ?? null);
    const group = hit
      ? ANATOMY_MANIFEST.find((g) => g.id === hit.groupId)
      : null;
    setHoveredTarget({
      subId: hit?.subId ?? null,
      side: hit?.side ?? null,
    });
    document.body.style.cursor = subdivision ? "pointer" : "auto";
    onHoverMesh(
      subdivision && hit
        ? {
            name: group?.name ?? subdivision.name,
            layer: group?.region ?? subdivision.layer,
            side: hit.side === "midline" ? undefined : hit.side,
            fma: subdivision.fma,
            subdivisionId: subdivision.id,
          }
        : null
    );
  };

  const handlePointerOut = () => {
    setHoveredTarget({ subId: null, side: null });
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
