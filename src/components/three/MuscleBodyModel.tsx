"use client";

import { useEffect, useMemo, useRef } from "react";
import { Center, useGLTF } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { ANATOMY_MANIFEST, findSubdivisionById } from "@/data/anatomyManifest";
import { classifyMuscleSubdivision } from "@/lib/muscleRegions";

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
  const keyToWelded = new Map<string, number>();
  const world = new THREE.Vector3();

  for (const e of entries) {
    for (let i = 0; i < e.vertexCount; i++) {
      world.fromBufferAttribute(e.position, i);
      e.mesh.localToWorld(world);
      const kx = Math.round(world.x * 800);
      const ky = Math.round(world.y * 800);
      const kz = Math.round(world.z * 800);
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

    // 2. Smooth out sculpted brief seams in pelvis/groin/upper-thigh (higher at back waistband)
    if (ny >= 0.425 && ny <= 0.582 && absNx < 0.43) {
      const topFade = 1 - THREE.MathUtils.smoothstep(ny, 0.562, 0.582);
      const botFade = THREE.MathUtils.smoothstep(ny, 0.425, 0.445);
      smoothWeights[i] = Math.max(smoothWeights[i], 1.0 * topFade * botFade);
    }
  }

  // 2. Smooth head & shorts/pelvis across welded graph (pure Laplacian melt eliminates any chin lip or nose bulge)
  smoothWeldedPositions(weldedPos, adjacency, smoothWeights, 44, 0.64);

  // 4. Natural, relaxed pro-bodybuilder posture (contrapposto weight shift, spine S-curve,
  //    relaxed shoulders, natural elbow bend, relaxed wrists/fingers, and natural leg/foot stance)
  const elbowY = originalBounds.min.y + spanY * 0.625;
  const wristY = originalBounds.min.y + spanY * 0.475;

  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    let wx = weldedPos[o];
    let wy = weldedPos[o + 1];
    let wz = weldedPos[o + 2];
    const ny = (wy - originalBounds.min.y) / spanY;
    const absNx = Math.abs(wx) / halfWidth;
    const side = Math.sign(wx);

    // 4a. Subtle contrapposto weight shift onto viewer-left leg (x < 0) & relaxed hip drop on viewer-right (x > 0)
    const pelvisWeight =
      THREE.MathUtils.smoothstep(ny, 0.25, 0.48) *
      (1 - THREE.MathUtils.smoothstep(ny, 0.62, 0.78));
    wx -= spanY * 0.011 * pelvisWeight;

    // Gentle hip tilt (viewer-right hip drops slightly) + counter-tilt at shoulders
    const hipTilt = THREE.MathUtils.smoothstep(ny, 0.38, 0.52) * (1 - THREE.MathUtils.smoothstep(ny, 0.58, 0.74));
    wy -= (wx / halfWidth) * spanY * 0.008 * hipTilt;

    // 4b. Natural spine S-curve (subtle lumbar lordosis + thoracic poise + relaxed head tilt)
    if (ny > 0.50) {
      const lumbar = Math.sin(THREE.MathUtils.clamp((ny - 0.50) / 0.22, 0, 1) * Math.PI);
      const upper = THREE.MathUtils.smoothstep(ny, 0.72, 0.88);
      wz += spanY * (0.007 * lumbar - 0.005 * upper);
    }
    if (ny > 0.87) {
      const headT = THREE.MathUtils.smoothstep(ny, 0.87, 0.94);
      wx += spanY * 0.004 * headT;
      wz += spanY * 0.005 * headT;
    }

    // 4c. Relaxed shoulders (drop outer shoulder cap slightly so traps aren't hunched/squared)
    if (ny > 0.73 && absNx > 0.18) {
      const dropX = THREE.MathUtils.smoothstep(absNx, 0.18, 0.36);
      const dropY = THREE.MathUtils.smoothstep(ny, 0.73, 0.79);
      wy -= spanY * 0.010 * dropX * dropY;
    }

    // 4d. Arms: natural hang with lat clearance, subtle asymmetry, elbow bend, & relaxed curved fingers
    //     Strictly mask to actual arm vertices (shoulder/upper-arm ny>0.66 or forearm/hand absNx>0.33)
    //     so outer hips and shorts are NEVER pulled by arm rotation.
    const armDistance = Math.abs(wx) - shoulderX;
    const armRegionMask = Math.min(
      1,
      THREE.MathUtils.smoothstep(ny, 0.66, 0.73) +
        THREE.MathUtils.smoothstep(absNx, 0.32, 0.37)
    );
    if (ny > 0.40 && side !== 0 && armDistance > 0 && armRegionMask > 0.001) {
      const blendT = THREE.MathUtils.clamp(
        armDistance / (halfWidth - shoulderX),
        0,
        1
      );
      const blend = blendT * blendT * (3 - 2 * blendT) * armRegionMask;
      // Slight natural asymmetry between left & right arm hang (both rotate downward)
      const armHangAngle = -side * (side > 0 ? 0.43 : 0.39);
      const angle = armHangAngle * blend;
      const dx = wx - side * shoulderX;
      const dy = wy - shoulderY;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      wx = side * shoulderX + dx * cosine - dy * sine;
      wy = shoulderY + dx * sine + dy * cosine;

      // Subtle natural forward bend at the elbow (~10 deg left, ~12 deg right)
      const postNy = (wy - originalBounds.min.y) / spanY;
      if (postNy < 0.635) {
        const elbowT = 1 - THREE.MathUtils.smoothstep(postNy, 0.565, 0.635);
        const elbowAngle = (side > 0 ? 0.21 : 0.17) * elbowT;
        const ey = wy - elbowY;
        const ez = wz;
        const cosE = Math.cos(elbowAngle);
        const sinE = Math.sin(elbowAngle);
        wy = elbowY + ey * cosE + ez * sinE;
        wz = -ey * sinE + ez * cosE;
      }

      // Relaxed wrist & gently curled resting fingers
      const handNy = (wy - originalBounds.min.y) / spanY;
      if (handNy < 0.485) {
        const wristT = 1 - THREE.MathUtils.smoothstep(handNy, 0.445, 0.485);
        // Subtle inward wrist relaxation
        wx -= side * spanY * 0.005 * wristT;
        // Gentle finger curl (more curl toward fingertips)
        if (handNy < 0.455) {
          const curlT = 1 - THREE.MathUtils.smoothstep(handNy, 0.415, 0.455);
          const hy = wy - wristY;
          wz += spanY * 0.014 * curlT * curlT;
          wx -= side * spanY * 0.009 * curlT * curlT;
          wy = wristY + hy * (1 - 0.04 * curlT);
        }
      }
    }

    // 4e. Legs & Feet: planted weight-bearing leg (x < 0), relaxed slightly-forward leg (x > 0)
    //     Only bend below the shorts hem (ny < 0.38) with smooth X-fade so shorts/crotch never tear
    if (ny < 0.38 && wx > 0) {
      const sideFade = THREE.MathUtils.smoothstep(wx / halfWidth, 0.02, 0.09);
      const legRelax = (1 - THREE.MathUtils.smoothstep(ny, 0.28, 0.38)) * sideFade;
      const kneeSoft = Math.sin(THREE.MathUtils.clamp(ny / 0.34, 0, 1) * Math.PI) * sideFade;
      wz += spanY * (0.011 * legRelax + 0.006 * kneeSoft);
      wx += spanY * 0.005 * legRelax;
    }

    // Natural foot stance (~8 deg planted, ~12 deg relaxed)
    if (ny < 0.065 && side !== 0) {
      const footFade = 1 - THREE.MathUtils.smoothstep(ny, 0.025, 0.065);
      const ankleX = side * halfWidth * 0.14;
      const footAngle = side * (side > 0 ? 0.10 : 0.14) * footFade;
      const fx = wx - ankleX;
      const fz = wz;
      const cosF = Math.cos(footAngle);
      const sinF = Math.sin(footAngle);
      wx = ankleX + fx * cosF - fz * sinF;
      wz = fx * sinF + fz * cosF;
      // Keep relaxed knee/foot height grounded at y >= originalBounds.min.y
      if (wy < originalBounds.min.y) wy = originalBounds.min.y;
    }

    weldedPos[o] = wx;
    weldedPos[o + 1] = wy;
    weldedPos[o + 2] = wz;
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

  // 5. Pro-bodybuilder hypertrophy sculpting + gentle compression shorts 3D relief
  const thicknessScale = preSpanY * 0.0008;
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
    }

    // Fuller 3D-capped deltoids (front, side, rear)
    const deltY =
      THREE.MathUtils.smoothstep(bodyY, 0.732, 0.755) *
      (1 - THREE.MathUtils.smoothstep(bodyY, 0.805, 0.825));
    const deltX =
      THREE.MathUtils.smoothstep(bodyX, 0.27, 0.32) *
      (1 - THREE.MathUtils.smoothstep(bodyX, 0.42, 0.48));
    sculpt += deltY * deltX * 0.95;

    if (sculpt > 0.001) {
      const mOff = muscleScale * sculpt;
      weldedPos[o] += preNorm[o] * mOff;
      weldedPos[o + 1] += preNorm[o + 1] * mOff;
      weldedPos[o + 2] += preNorm[o + 2] * mOff;
    }

    // 5b. Compression shorts physical 3D thickness & waistband/hem relief (smooth transition, hugs thighs)
    const shortsTop = 0.562 - bodyX * 0.012 + (1 - THREE.MathUtils.smoothstep(bodyZ, -0.25, 0.10)) * 0.022;
    const shortsBottom = 0.408 + bodyX * 0.006;
    const inX = 1 - THREE.MathUtils.smoothstep(bodyX, 0.46, 0.49);
    const topMask = 1 - THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.008, shortsTop + 0.008);
    const botMask = THREE.MathUtils.smoothstep(bodyY, shortsBottom - 0.008, shortsBottom + 0.008);
    const mask = topMask * botMask * inX;

    if (mask > 0.001) {
      const waistbandBoost =
        THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.016, shortsTop - 0.010) *
        (1 - THREE.MathUtils.smoothstep(bodyY, shortsTop - 0.003, shortsTop + 0.001));
      const hemBoost =
        THREE.MathUtils.smoothstep(bodyY, shortsBottom + 0.002, shortsBottom + 0.006) *
        (1 - THREE.MathUtils.smoothstep(bodyY, shortsBottom + 0.012, shortsBottom + 0.016));
      const offset = thicknessScale * mask * (1.0 + 0.65 * Math.max(waistbandBoost, hemBoost));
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

  const { weldedCavity } = computeWeldedNormalsAndCavity(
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
uniform float uSelectedSubdivision;
uniform float uHoveredSubdivision;
varying vec4 vBodyData;
varying float vCavity;

float band(float v, float lo, float hi, float f) {
  return smoothstep(lo - f, lo + f, v) * (1.0 - smoothstep(hi - f, hi + f, v));
}

float subdivisionMask(float id, float bx, float by, float bz) {
  if (id < 0.5) return 0.0;
  float front = smoothstep(0.02, 0.22, bz);
  float back = smoothstep(-0.02, -0.22, bz);
  float torso = 1.0 - smoothstep(0.28, 0.34, bx);

  // Chest (1..4)
  if (id < 1.5) return band(by, 0.768, 0.812, 0.012) * (1.0 - smoothstep(0.24 - abs(by - 0.785)*0.4, 0.28, bx)) * front;
  if (id < 2.5) return band(by, 0.736, 0.768, 0.010) * (1.0 - smoothstep(0.25, 0.29, bx)) * front;
  if (id < 3.5) return band(by, 0.710, 0.736, 0.010) * (1.0 - smoothstep(0.23, 0.27, bx)) * front;
  if (id < 4.5) return band(by, 0.725, 0.780, 0.012) * band(bx, 0.08, 0.23, 0.015) * front;

  // Shoulders (5..7) — mutually exclusive Anterior, Lateral, and Posterior heads
  if (id < 5.5) return band(by, 0.728, 0.818, 0.012) * band(bx, 0.28, 0.48, 0.02) * smoothstep(0.06, 0.16, bz);
  if (id < 6.5) return band(by, 0.722, 0.822, 0.012) * band(bx, 0.34, 0.58, 0.02) * (1.0 - smoothstep(0.06, 0.16, abs(bz)));
  if (id < 7.5) return band(by, 0.728, 0.818, 0.012) * band(bx, 0.28, 0.48, 0.02) * smoothstep(-0.06, -0.16, bz);

  // Biceps (8..10)
  if (id < 8.5) return band(by, 0.635, 0.735, 0.014) * band(bx, 0.38, 0.56, 0.02) * smoothstep(-0.02, 0.18, bz);
  if (id < 9.5) return band(by, 0.635, 0.735, 0.014) * band(bx, 0.31, 0.40, 0.02) * smoothstep(-0.02, 0.18, bz);
  if (id < 10.5) return band(by, 0.615, 0.678, 0.012) * band(bx, 0.36, 0.56, 0.02) * smoothstep(-0.05, 0.18, bz);

  // Triceps (11..13)
  if (id < 11.5) return band(by, 0.635, 0.735, 0.014) * band(bx, 0.31, 0.41, 0.02) * back;
  if (id < 12.5) return band(by, 0.640, 0.735, 0.014) * band(bx, 0.39, 0.56, 0.02) * back;
  if (id < 13.5) return band(by, 0.615, 0.675, 0.012) * band(bx, 0.33, 0.52, 0.02) * back;

  // Forearms (14..16)
  if (id < 14.5) return band(by, 0.535, 0.630, 0.014) * band(bx, 0.46, 0.85, 0.025) * smoothstep(-0.15, 0.15, bz);
  if (id < 15.5) return band(by, 0.420, 0.580, 0.014) * band(bx, 0.48, 0.88, 0.025) * smoothstep(-0.05, 0.18, bz);
  if (id < 16.5) return band(by, 0.420, 0.585, 0.014) * band(bx, 0.48, 0.88, 0.025) * smoothstep(0.05, -0.18, bz);

  // Back (17..23)
  if (id < 17.5) return band(by, 0.785, 0.848, 0.012) * (1.0 - smoothstep(0.20, 0.26, bx));
  if (id < 18.5) return band(by, 0.730, 0.785, 0.012) * (1.0 - smoothstep(0.14, 0.19, bx)) * back;
  if (id < 19.5) return band(by, 0.665, 0.732, 0.012) * (1.0 - smoothstep(0.11, 0.16, bx)) * back;
  if (id < 20.5) return band(by, 0.565, 0.745, 0.015) * band(bx, 0.07, 0.28, 0.02) * back;
  if (id < 21.5) return band(by, 0.715, 0.775, 0.012) * band(bx, 0.04, 0.17, 0.015) * back;
  if (id < 22.5) return band(by, 0.700, 0.760, 0.012) * band(bx, 0.14, 0.27, 0.015) * back;
  if (id < 23.5) return band(by, 0.555, 0.680, 0.014) * (1.0 - smoothstep(0.08, 0.12, bx)) * back;

  // Core (24..27)
  if (id < 24.5) return band(by, 0.560, 0.710, 0.010) * (1.0 - smoothstep(0.125, 0.16, bx)) * front;
  if (id < 25.5) return band(by, 0.560, 0.695, 0.010) * band(bx, 0.13, 0.26, 0.018) * smoothstep(-0.05, 0.18, bz);
  if (id < 26.5) return band(by, 0.530, 0.650, 0.014) * band(bx, 0.11, 0.24, 0.018) * front;
  if (id < 27.5) return band(by, 0.525, 0.660, 0.014) * torso * front;

  // Quads (28..31)
  if (id < 28.5) return band(by, 0.305, 0.485, 0.014) * band(bx, 0.075, 0.175, 0.015) * front;
  if (id < 29.5) return band(by, 0.295, 0.485, 0.014) * band(bx, 0.16, 0.28, 0.016) * smoothstep(-0.08, 0.15, bz);
  if (id < 30.5) return band(by, 0.285, 0.365, 0.012) * band(bx, 0.04, 0.155, 0.015) * front;
  if (id < 31.5) return band(by, 0.305, 0.475, 0.014) * band(bx, 0.07, 0.23, 0.016) * front;

  // Hamstrings (32..34)
  if (id < 32.5) return band(by, 0.295, 0.480, 0.014) * band(bx, 0.155, 0.27, 0.016) * back;
  if (id < 33.5) return band(by, 0.295, 0.480, 0.014) * band(bx, 0.095, 0.17, 0.015) * back;
  if (id < 34.5) return band(by, 0.295, 0.475, 0.014) * band(bx, 0.035, 0.11, 0.014) * back;

  // Glutes (35..37)
  if (id < 35.5) return band(by, 0.465, 0.550, 0.014) * (1.0 - smoothstep(0.21, 0.26, bx)) * back;
  if (id < 36.5) return band(by, 0.520, 0.570, 0.012) * band(bx, 0.14, 0.27, 0.016) * smoothstep(0.05, -0.20, bz);
  if (id < 37.5) return band(by, 0.505, 0.560, 0.012) * band(bx, 0.11, 0.24, 0.016) * back;

  // Calves (38..40)
  if (id < 38.5) return band(by, 0.155, 0.275, 0.012) * band(bx, 0.04, 0.145, 0.012) * back;
  if (id < 39.5) return band(by, 0.155, 0.275, 0.012) * band(bx, 0.135, 0.23, 0.012) * back;
  if (id < 40.5) return band(by, 0.065, 0.185, 0.012) * band(bx, 0.05, 0.22, 0.015) * back;

  // Lower leg anterior & Adductors (41..42)
  if (id < 41.5) return band(by, 0.075, 0.270, 0.012) * band(bx, 0.06, 0.21, 0.015) * smoothstep(0.05, 0.25, bz);
  if (id < 42.5) return band(by, 0.345, 0.485, 0.014) * (1.0 - smoothstep(0.085, 0.12, bx));

  return 0.0;
}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float bodyX = abs(vBodyData.x);
float bodyY = vBodyData.y;
float bodyZ = vBodyData.z;

// Soft ZBrush-style clay cavity darkening in anatomical grooves (sharper pro-bodybuilder definition)
float clayAO = mix(1.06, 0.44, smoothstep(0.46, 0.72, vCavity));
diffuseColor.rgb *= clayAO;

// Original compression shorts: clean waistband below navel down to mid-upper thigh
float shortsTop = 0.562 - bodyX * 0.012 + (1.0 - smoothstep(-0.25, 0.10, bodyZ)) * 0.022;
float shortsBottom = 0.408 + bodyX * 0.006;
float inShortsX = 1.0 - smoothstep(0.46, 0.49, bodyX);
float shortsMask = (1.0 - smoothstep(shortsTop - 0.0025, shortsTop + 0.0025, bodyY))
  * smoothstep(shortsBottom - 0.0025, shortsBottom + 0.0025, bodyY)
  * inShortsX;

float waistband = smoothstep(shortsTop - 0.016, shortsTop - 0.012, bodyY)
  * (1.0 - smoothstep(shortsTop - 0.002, shortsTop + 0.001, bodyY));
float hem = smoothstep(shortsBottom + 0.002, shortsBottom + 0.005, bodyY)
  * (1.0 - smoothstep(shortsBottom + 0.012, shortsBottom + 0.015, bodyY));
float centerStitch = smoothstep(0.008, 0.002, bodyX) * smoothstep(0.0, 0.25, bodyZ)
  * (1.0 - smoothstep(0.48, 0.53, bodyY));
float sideSeam = (1.0 - smoothstep(0.01, 0.05, abs(bodyZ))) * smoothstep(0.18, 0.25, bodyX);
float seamLine = max(
  max(
    smoothstep(shortsTop - 0.017, shortsTop - 0.015, bodyY) * (1.0 - smoothstep(shortsTop - 0.015, shortsTop - 0.013, bodyY)),
    smoothstep(shortsBottom + 0.012, shortsBottom + 0.014, bodyY) * (1.0 - smoothstep(shortsBottom + 0.014, shortsBottom + 0.016, bodyY))
  ),
  max(centerStitch, sideSeam) * 0.45
);

// Subtle contact shadow right above waistband & below leg hem
float contactAO = (1.0 - 0.16 * smoothstep(shortsTop + 0.009, shortsTop, bodyY) * step(shortsTop, bodyY) * inShortsX)
  * (1.0 - 0.18 * smoothstep(shortsBottom - 0.009, shortsBottom, bodyY) * step(bodyY, shortsBottom) * inShortsX);
diffuseColor.rgb *= contactAO;

float shortsCavity = mix(1.04, 0.78, smoothstep(0.48, 0.78, vCavity));
vec3 shortsBase = vec3(0.014, 0.015, 0.017) * shortsCavity;
vec3 shortsBand = vec3(0.024, 0.026, 0.029);
vec3 shortsColor = mix(shortsBase, shortsBand, max(waistband, hem) * 0.65);
shortsColor = mix(shortsColor, vec3(0.007, 0.008, 0.009), seamLine * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, shortsColor, shortsMask);

// Detailed 42-subdivision hover & selection highlights — NEVER highlight private parts / anterior shorts
float hoverMask = subdivisionMask(uHoveredSubdivision, bodyX, bodyY, bodyZ);
float selectMask = subdivisionMask(uSelectedSubdivision, bodyX, bodyY, bodyZ);
float allowHoverOnShorts = (uHoveredSubdivision >= 34.5 && uHoveredSubdivision <= 37.5 && bodyZ < -0.10) ? 1.0 : 0.0;
float allowSelectOnShorts = (uSelectedSubdivision >= 34.5 && uSelectedSubdivision <= 37.5 && bodyZ < -0.10) ? 1.0 : 0.0;
hoverMask *= mix(1.0 - shortsMask, 1.0, allowHoverOnShorts);
selectMask *= mix(1.0 - shortsMask, 1.0, allowSelectOnShorts);

if (uHoveredSubdivision > 0.5 && abs(uHoveredSubdivision - uSelectedSubdivision) > 0.25) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.28, 0.22), hoverMask * 0.34);
}
if (uSelectedSubdivision > 0.5) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.17, 0.13), selectMask * 0.80);
}`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
float sTop = 0.562 - abs(vBodyData.x) * 0.012 + (1.0 - smoothstep(-0.25, 0.10, vBodyData.z)) * 0.022;
float sBot = 0.408 + abs(vBodyData.x) * 0.006;
float sMask = (1.0 - smoothstep(sTop - 0.0025, sTop + 0.0025, vBodyData.y))
  * smoothstep(sBot - 0.0025, sBot + 0.0025, vBodyData.y)
  * (1.0 - smoothstep(0.46, 0.49, abs(vBodyData.x)));
roughnessFactor = mix(roughnessFactor, 0.84, sMask);`
      );
  };
  material.customProgramCacheKey = () => "muscle-map-detailed-v4";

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
    e.mesh.material = material;
    e.mesh.castShadow = true;
    e.mesh.receiveShadow = true;
  }

  return {
    scene,
    meshes,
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

  useEffect(() => {
    body.selectedUniform.value = selectedSubdivisionId
      ? SUBDIVISION_UNIFORMS[selectedSubdivisionId] ?? 0
      : 0;
  }, [body, selectedSubdivisionId]);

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

  const subdivisionAt = (point: THREE.Vector3) => {
    const localPoint = groupRef.current?.worldToLocal(point.clone()) ?? point;
    const size = body.bounds.getSize(new THREE.Vector3());
    const halfWidth =
      Math.max(Math.abs(body.bounds.min.x), Math.abs(body.bounds.max.x)) || 1;
    const halfDepth =
      Math.max(Math.abs(body.bounds.min.z), Math.abs(body.bounds.max.z)) || 1;
    const nx = localPoint.x / halfWidth;
    const ny = (localPoint.y - body.bounds.min.y) / (size.y || 1);
    const nz = localPoint.z / halfDepth;
    return classifyMuscleSubdivision(nx, ny, nz);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const subdivisionId = subdivisionAt(event.point);
    if (subdivisionId) {
      onSelectSubdivision(
        subdivisionId === selectedSubdivisionId ? null : subdivisionId
      );
    }
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const subdivisionId = subdivisionAt(event.point);
    const subdivision = findSubdivisionById(subdivisionId);
    body.hoveredUniform.value = subdivisionId
      ? SUBDIVISION_UNIFORMS[subdivisionId] ?? 0
      : 0;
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
    body.hoveredUniform.value = 0;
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
