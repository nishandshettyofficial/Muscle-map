import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  ANATOMY_MANIFEST,
  findSubdivisionById,
  findSubdivisionByMeshName,
} from "@/data/anatomyManifest";

const ECORCHE_PATH = "/models/ecorche.meshopt.glb";

export type MuscleSide = "left" | "right" | "midline";

export interface RaycastMuscleHit {
  groupId: string;
  subdivisionId: string;
  side: MuscleSide;
  name: string;
}

export interface EcorcheAtlas {
  /** Key per welded vertex: "${groupId}:${side}" ("" if non-muscle / shorts). */
  vertexTarget: string[];
  /** Raycasts a local-space ray against the aligned superficial Écorché meshes. */
  raycastLocal: (
    origin: THREE.Vector3,
    direction: THREE.Vector3
  ) => RaycastMuscleHit | null;
  /** Builds a smooth 0..1 mask per welded vertex for a group/subdivision and optional side. */
  getMask: (
    subdivisionOrGroupId: string | null,
    side?: MuscleSide | null
  ) => Float32Array;
}

interface MusclePoint {
  x: number;
  y: number;
  z: number;
  groupId: string;
  subId: string;
  side: MuscleSide;
}

interface AlignedEcorcheData {
  superficialPoints: MusclePoint[];
  superficialMeshes: Array<{
    geometry: THREE.BufferGeometry;
    groupId: string;
    subId: string;
    side: MuscleSide;
    name: string;
  }>;
}

let cachedDataPromise: Promise<AlignedEcorcheData | null> | null = null;
let cachedAtlasPromise: Promise<EcorcheAtlas | null> | null = null;

export function resolveGroupId(
  subdivisionOrGroupId: string | null
): string | null {
  if (!subdivisionOrGroupId) return null;
  const sub = findSubdivisionById(subdivisionOrGroupId);
  return sub ? sub.groupId : subdivisionOrGroupId;
}

function firstSubdivisionForGroup(groupId: string): string | null {
  return (
    ANATOMY_MANIFEST.find((g) => g.id === groupId)?.subdivisions[0]?.id ?? null
  );
}

function hashCell(cx: number, cy: number, cz: number): number {
  return ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) | 0;
}

function inferSide(rawName: string, userSide?: string): MuscleSide {
  if (userSide === "left" || userSide === "right") return userSide;
  const lower = rawName.toLowerCase();
  if (lower.includes("left ")) return "left";
  if (lower.includes("right ")) return "right";
  return "midline";
}

function transformEcorchePoint(
  wp: THREE.Vector3,
  midX: number,
  minY: number,
  midZ: number,
  spanY: number
): [number, number, number] {
  let x = (wp.x - midX) / spanY;
  let y = (wp.y - minY) / spanY;
  if (y > 0.48 && y < 0.86) {
    const torsoT =
      THREE.MathUtils.smoothstep(y, 0.48, 0.56) *
      (1 - THREE.MathUtils.smoothstep(y, 0.78, 0.86));
    y -= 0.020 * torsoT;
  }

  const rawZ = (wp.z - midZ) / spanY;
  const z = rawZ > 0.01 ? rawZ * 1.18 : rawZ * 1.08;

  const absX = Math.abs(x);
  if (absX < 0.145) {
    const chestBoost = y > 0.68 && y < 0.82 ? 1.26 : 1.16;
    x *= chestBoost;
  }

  const side = Math.sign(x);
  const shX = 0.105;
  const shY = 0.805;
  const armDist = Math.abs(x) - shX;
  if (y > 0.40 && side !== 0 && armDist > 0) {
    const t = Math.min(1, armDist / 0.11);
    const blend = t * t * (3 - 2 * t);
    const ang = side * 0.21 * blend;
    const dx = x - side * shX;
    const dy = y - shY;
    x = side * shX + dx * Math.cos(ang) - dy * Math.sin(ang);
    y = shY + dx * Math.sin(ang) + dy * Math.cos(ang);
  }

  return [x, y, z];
}

function loadEcorcheData(): Promise<AlignedEcorcheData | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (cachedDataPromise) return cachedDataPromise;

  cachedDataPromise = new Promise((resolve) => {
    MeshoptDecoder.ready
      .then(() => {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        loader.load(
          ECORCHE_PATH,
          (gltf) => {
            const root = gltf.scene;
            root.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(root);
            const size = box.getSize(new THREE.Vector3());
            const spanY = size.y || 1;
            const midX = (box.min.x + box.max.x) * 0.5;
            const midZ = (box.min.z + box.max.z) * 0.5;

            const superficialPoints: MusclePoint[] = [];
            const superficialMeshes: AlignedEcorcheData["superficialMeshes"] =
              [];
            const v = new THREE.Vector3();

            root.traverse((child) => {
              if (!(child as THREE.Mesh).isMesh) return;
              const mesh = child as THREE.Mesh;
              const rawName =
                (mesh.userData?.name as string | undefined) ||
                mesh.name.replace(/_/g, " ");
              const sub = findSubdivisionByMeshName(rawName);
              if (!sub || sub.groupId === "glutes" || sub.layer === "deep") {
                return;
              }

              const side = inferSide(
                rawName,
                mesh.userData?.side as string | undefined
              );
              const pos = mesh.geometry.getAttribute("position");
              if (!pos) return;

              const clonedGeo = mesh.geometry.clone();
              const cPos = clonedGeo.getAttribute(
                "position"
              ) as THREE.BufferAttribute;
              for (let i = 0; i < cPos.count; i++) {
                v.fromBufferAttribute(cPos, i);
                mesh.localToWorld(v);
                const [ux, uy, uz] = transformEcorchePoint(
                  v,
                  midX,
                  box.min.y,
                  midZ,
                  spanY
                );
                cPos.setXYZ(i, ux, uy, uz);
              }
              cPos.needsUpdate = true;
              clonedGeo.computeBoundingBox();
              clonedGeo.computeBoundingSphere();
              superficialMeshes.push({
                geometry: clonedGeo,
                groupId: sub.groupId,
                subId: sub.id,
                side,
                name: sub.name,
              });

              const stride = pos.count > 2000 ? 3 : 1;
              for (let i = 0; i < pos.count; i += stride) {
                v.fromBufferAttribute(pos, i);
                mesh.localToWorld(v);
                const [x, y, z] = transformEcorchePoint(
                  v,
                  midX,
                  box.min.y,
                  midZ,
                  spanY
                );
                superficialPoints.push({
                  x,
                  y,
                  z,
                  groupId: sub.groupId,
                  subId: sub.id,
                  side,
                });
              }
            });

            resolve({ superficialPoints, superficialMeshes });
          },
          undefined,
          () => resolve(null)
        );
      })
      .catch(() => resolve(null));
  });

  return cachedDataPromise;
}

function buildSpatialGrid(points: MusclePoint[], cellSize: number) {
  const grid = new Map<number, number[]>();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const cx = Math.floor(p.x / cellSize);
    const cy = Math.floor(p.y / cellSize);
    const cz = Math.floor(p.z / cellSize);
    const key = hashCell(cx, cy, cz);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(i);
  }
  return grid;
}

function findNearestPoint(
  x: number,
  y: number,
  z: number,
  points: MusclePoint[],
  grid: Map<number, number[]>,
  cellSize: number,
  maxDistSq: number
): MusclePoint | null {
  const cx = Math.floor(x / cellSize);
  const cy = Math.floor(y / cellSize);
  const cz = Math.floor(z / cellSize);
  let bestDistSq = maxDistSq;
  let best: MusclePoint | null = null;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(hashCell(cx + dx, cy + dy, cz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const p = points[bucket[k]];
          const ddx = p.x - x;
          const ddy = p.y - y;
          const ddz = p.z - z;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            best = p;
          }
        }
      }
    }
  }

  return best;
}

function smoothMask(
  raw: Float32Array,
  adjacency: Int32Array[],
  passes: number
): Float32Array {
  let src: Float32Array = raw;
  let dst: Float32Array = new Float32Array(raw.length);
  for (let iter = 0; iter < passes; iter++) {
    for (let i = 0; i < src.length; i++) {
      const nb = adjacency[i];
      if (nb.length === 0) {
        dst[i] = src[i];
        continue;
      }
      let sum = src[i] * 2;
      for (let j = 0; j < nb.length; j++) sum += src[nb[j]];
      dst[i] = sum / (nb.length + 2);
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  return src;
}

export async function buildEcorcheAtlasForBody(
  weldedPos: Float32Array,
  weldedNorm: Float32Array,
  weldedCavity: Float32Array,
  adjacency: Int32Array[],
  bounds: THREE.Box3
): Promise<EcorcheAtlas | null> {
  if (!cachedAtlasPromise) {
    cachedAtlasPromise = loadEcorcheData().then((data) => {
      if (!data) return null;
      return buildAtlasFromData(
        data,
        weldedPos,
        weldedNorm,
        weldedCavity,
        adjacency,
        bounds
      );
    });
  }
  return cachedAtlasPromise;
}

function buildAtlasFromData(
  data: AlignedEcorcheData,
  weldedPos: Float32Array,
  weldedNorm: Float32Array,
  weldedCavity: Float32Array,
  adjacency: Int32Array[],
  bounds: THREE.Box3
): EcorcheAtlas {
  const size = bounds.getSize(new THREE.Vector3());
  const spanY = size.y || 1;
  const midX = (bounds.min.x + bounds.max.x) * 0.5;
  const midZ = (bounds.min.z + bounds.max.z) * 0.5;
  const halfWidth =
    Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) || 1;
  const halfDepth =
    Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) || 1;

  // Build invisible Three.js Group of aligned Écorché meshes for direct mesh raycasting
  const raycastGroup = new THREE.Group();
  const dummyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const meshMeta = new Map<
    THREE.Object3D,
    { groupId: string; subId: string; side: MuscleSide; name: string }
  >();
  for (const item of data.superficialMeshes) {
    const m = new THREE.Mesh(item.geometry, dummyMat);
    m.position.set(midX, bounds.min.y, midZ);
    m.scale.set(spanY, spanY, spanY);
    m.updateMatrixWorld(true);
    raycastGroup.add(m);
    meshMeta.set(m, {
      groupId: item.groupId,
      subId: item.subId,
      side: item.side,
      name: item.name,
    });
  }
  raycastGroup.updateMatrixWorld(true);

  const weldedCount = adjacency.length;
  const selectable = new Uint8Array(weldedCount);
  const vertexTarget = new Array<string>(weldedCount).fill("");

  // Identify all valid muscle-surface vertices (excluding head, hands/wrists, feet, shorts/glutes)
  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const uy = (wy - bounds.min.y) / spanY;
    const bx = Math.abs(wx) / halfWidth;
    const bz = wz / halfDepth;

    if (uy > 0.850 || uy < 0.055) continue;
    if (uy < 0.542 && bx >= 0.45) continue;
    const shortsTop = 0.560 - bx * 0.004 + (bz < -0.10 ? 0.016 : 0);
    const shortsBottom = 0.408 + bx * 0.003;
    if (uy >= shortsBottom - 0.006 && uy <= shortsTop + 0.005 && bx < 0.48) {
      continue;
    }
    selectable[i] = 1;
  }

  // Seed high-confidence muscle belly interiors (away from cuttings where cavity > 0.53)
  // using the aligned Écorché muscles, then grow along welded mesh stopping at sculpted cuttings!
  const cellSize = 0.055;
  const supGrid = buildSpatialGrid(data.superficialPoints, cellSize);
  const maxDistSq = 0.095 * 0.095;

  const targetKeys: string[] = [""];
  const keyToInt = new Map<string, number>();
  const label = new Int32Array(weldedCount);
  const dist = new Float32Array(weldedCount).fill(Infinity);

  // Min-heap for cavity-weighted Dijkstra watershed
  const heapVert: number[] = [];
  const heapCost: number[] = [];
  const pushHeap = (v: number, c: number) => {
    heapVert.push(v);
    heapCost.push(c);
    let idx = heapVert.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heapCost[parent] <= heapCost[idx]) break;
      const tv = heapVert[parent];
      const tc = heapCost[parent];
      heapVert[parent] = heapVert[idx];
      heapCost[parent] = heapCost[idx];
      heapVert[idx] = tv;
      heapCost[idx] = tc;
      idx = parent;
    }
  };
  const popHeap = (): [number, number] => {
    const v = heapVert[0];
    const c = heapCost[0];
    const lastV = heapVert.pop()!;
    const lastC = heapCost.pop()!;
    if (heapVert.length > 0) {
      heapVert[0] = lastV;
      heapCost[0] = lastC;
      let idx = 0;
      const n = heapVert.length;
      while (true) {
        let sm = idx;
        const l = idx * 2 + 1;
        const r = l + 1;
        if (l < n && heapCost[l] < heapCost[sm]) sm = l;
        if (r < n && heapCost[r] < heapCost[sm]) sm = r;
        if (sm === idx) break;
        const tv = heapVert[idx];
        const tc = heapCost[idx];
        heapVert[idx] = heapVert[sm];
        heapCost[idx] = heapCost[sm];
        heapVert[sm] = tv;
        heapCost[sm] = tc;
        idx = sm;
      }
    }
    return [v, c];
  };

  for (let i = 0; i < weldedCount; i++) {
    if (!selectable[i]) continue;
    // Only seed on smooth muscle belly interiors, NOT inside sculpted cuttings/grooves
    if (weldedCavity[i] > 0.53) continue;

    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];
    const ux = (wx - midX) / spanY;
    const uy = (wy - bounds.min.y) / spanY;
    const uz = (wz - midZ) / spanY;
    const bx = Math.abs(wx) / halfWidth;
    const bz = wz / halfDepth;

    // Seed strict core bellies so neighboring muscles never cross cuttings at init
    let groupId = "";
    const pecBottom = 0.720 + Math.pow(Math.max(0, bx - 0.07), 1.45) * 0.26;
    const pecTop = 0.802 - bx * 0.04;
    const pecOuter = 0.255 - Math.max(0, 0.765 - uy) * 0.22;

    if (
      bz > 0.08 &&
      bx >= 0.018 &&
      bx <= pecOuter &&
      uy >= pecBottom &&
      uy <= pecTop
    ) {
      groupId = "chest";
    } else if (uy >= 0.728 && uy <= 0.820 && bx >= 0.305) {
      groupId = "shoulders";
    } else if (uy >= 0.688 && uy <= 0.718 && bx >= 0.42) {
      groupId = bz > -0.10 ? "biceps" : "triceps";
    } else if (uy >= 0.560 && uy <= 0.665 && bx >= 0.50) {
      groupId = "forearms";
    } else if (uy >= 0.575 && uy <= 0.700 && bx >= 0.015 && bx <= 0.24 && bz > 0.02) {
      groupId = "core";
    } else if (uy >= 0.585 && uy <= 0.805 && bx <= 0.31 && bz < -0.08) {
      groupId = "back";
    } else if (uy >= 0.305 && uy <= 0.395 && bx < 0.32 && bz > 0.06) {
      groupId = "quads";
    } else if (uy >= 0.305 && uy <= 0.395 && bx < 0.32 && bz < -0.06) {
      groupId = "hamstrings";
    } else if (uy >= 0.085 && uy <= 0.255 && bx < 0.26) {
      groupId = bz < 0.0 ? "calves" : "lower_leg";
    } else {
      const qx = ux - weldedNorm[o] * 0.010;
      const qy = uy - weldedNorm[o + 1] * 0.010;
      const qz = uz - weldedNorm[o + 2] * 0.010;
      const hit = findNearestPoint(
        qx,
        qy,
        qz,
        data.superficialPoints,
        supGrid,
        cellSize,
        maxDistSq
      );
      if (hit && hit.groupId !== "glutes") {
        // Keep fallback seeds strictly within valid anatomical zones
        if (hit.groupId === "chest" || hit.groupId === "shoulders") continue;
        if ((hit.groupId === "biceps" || hit.groupId === "triceps") && (bx < 0.42 || uy < 0.685 || uy > 0.725)) continue;
        if (hit.groupId === "forearms" && (uy < 0.545 || uy > 0.680)) continue;
        if (hit.groupId === "back" && bz > -0.05) continue;
        groupId = hit.groupId;
      }
    }

    if (!groupId) continue;
    const side: MuscleSide = wx >= 0 ? "left" : "right";
    const key = `${groupId}:${side}`;
    let lid = keyToInt.get(key);
    if (lid === undefined) {
      lid = targetKeys.length;
      keyToInt.set(key, lid);
      targetKeys.push(key);
    }
    label[i] = lid;
    dist[i] = 0;
    pushHeap(i, 0);
  }

  // Cavity-weighted Dijkstra: floods smoothly across muscle bellies and stops at sculpted cuttings
  while (heapVert.length > 0) {
    const [u, d] = popHeap();
    if (d > dist[u]) continue;
    const uLabel = label[u];
    const uKey = targetKeys[uLabel];
    const [uGroup, uSide] = uKey.split(":");
    const nb = adjacency[u];
    const uo = u * 3;
    const ux = weldedPos[uo];
    const uy = weldedPos[uo + 1];
    const uz = weldedPos[uo + 2];

    for (let j = 0; j < nb.length; j++) {
      const v = nb[j];
      if (!selectable[v]) continue;

      const vo = v * 3;
      const vx = weldedPos[vo];
      const vy = weldedPos[vo + 1];
      const vz = weldedPos[vo + 2];
      const vSide = vx >= 0 ? "left" : "right";
      // Prevent left & right muscles from crossing the anatomical midline
      if (vSide !== uSide && Math.abs(vx) > halfWidth * 0.015) continue;

      // Hard anatomical guardrails for elbow/wrist/armpit so limbs never bleed
      const vUy = (vy - bounds.min.y) / spanY;
      const vBx = Math.abs(vx) / halfWidth;
      if (uGroup === "forearms" && (vUy < 0.542 || vUy > 0.688)) continue;
      if ((uGroup === "biceps" || uGroup === "triceps") && (vUy < 0.678 || vUy > 0.745 || vBx < 0.39)) {
        continue;
      }
      if (uGroup === "chest" && vUy < 0.708) continue;

      const edgeLen = Math.hypot(vx - ux, vy - uy, vz - uz);
      // Heavy penalty when crossing a sculpted muscle cutting (weldedCavity > 0.50)
      const groove = Math.max(0, weldedCavity[v] - 0.50);
      const penalty = 1.0 + 48.0 * groove * groove;
      const nd = d + edgeLen * penalty;

      if (nd < dist[v]) {
        dist[v] = nd;
        label[v] = uLabel;
        pushHeap(v, nd);
      }
    }
  }

  for (let i = 0; i < weldedCount; i++) {
    if (label[i] > 0) {
      vertexTarget[i] = targetKeys[label[i]];
    }
  }

  const raycaster = new THREE.Raycaster();
  const raycastLocal = (
    origin: THREE.Vector3,
    direction: THREE.Vector3
  ): RaycastMuscleHit | null => {
    const ny = (origin.y - bounds.min.y) / spanY;
    const bx = Math.abs(origin.x) / halfWidth;
    const bz = origin.z / halfDepth;

    if (ny > 0.850 || ny < 0.055) return null;
    if (ny < 0.542 && bx >= 0.45) return null;
    const shortsTop = 0.560 - bx * 0.004 + (bz < -0.10 ? 0.016 : 0);
    const shortsBottom = 0.408 + bx * 0.003;
    if (ny >= shortsBottom - 0.006 && ny <= shortsTop + 0.005 && bx < 0.48) {
      return null;
    }

    raycaster.set(origin, direction);
    raycaster.near = 0;
    raycaster.far = spanY * 0.14;
    const hits = raycaster.intersectObjects(raycastGroup.children, false);
    if (hits.length === 0) return null;

    for (const h of hits) {
      const meta = meshMeta.get(h.object);
      if (!meta) continue;
      if (meta.groupId === "core" && ny > 0.715 && bz > 0.01) continue;
      if (meta.groupId === "biceps" && (ny > 0.728 || ny < 0.680 || bx < 0.39)) {
        continue;
      }
      const repSub = firstSubdivisionForGroup(meta.groupId) ?? meta.subId;
      const groupInfo = ANATOMY_MANIFEST.find((g) => g.id === meta.groupId);
      return {
        groupId: meta.groupId,
        subdivisionId: repSub,
        side: meta.side,
        name: groupInfo?.name ?? meta.name,
      };
    }
    return null;
  };

  const maskCache = new Map<string, Float32Array>();
  const zeroMask = new Float32Array(weldedCount);

  const getMask = (
    subdivisionOrGroupId: string | null,
    side: MuscleSide | null = null
  ): Float32Array => {
    const groupId = resolveGroupId(subdivisionOrGroupId);
    if (!groupId || groupId === "glutes") return zeroMask;
    const cacheKey = `${groupId}:${side ?? "both"}`;
    const cached = maskCache.get(cacheKey);
    if (cached) return cached;

    const raw = new Float32Array(weldedCount);
    const prefix = `${groupId}:`;
    const exact = side && side !== "midline" ? `${groupId}:${side}` : null;
    for (let i = 0; i < weldedCount; i++) {
      const t = vertexTarget[i];
      if (!t) continue;
      if (exact ? t === exact : t.startsWith(prefix)) {
        raw[i] = 1;
      }
    }
    const smoothed = smoothMask(raw, adjacency, 1);
    maskCache.set(cacheKey, smoothed);
    return smoothed;
  };

  return {
    vertexTarget,
    raycastLocal,
    getMask,
  };
}
