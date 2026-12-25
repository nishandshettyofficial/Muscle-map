import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { findSubdivisionByMeshName } from "@/data/anatomyManifest";

const ECORCHE_PATH = "/models/ecorche.meshopt.glb";

export type MuscleSide = "left" | "right" | "midline";

export interface RaycastMuscleHit {
  subdivisionId: string;
  side: MuscleSide;
  name: string;
}

export interface EcorcheAtlas {
  /** Key per welded vertex: "${subId}:${side}" ("" if non-muscle / shorts). */
  vertexTarget: string[];
  /** Deep muscle masks per "${subId}:${side}" (precomputed 0..1 per welded vertex). */
  deepMasks: Map<string, Float32Array>;
  /** Raycasts a local-space ray against the aligned superficial Écorché meshes. */
  raycastLocal: (origin: THREE.Vector3, direction: THREE.Vector3) => RaycastMuscleHit | null;
  /** Builds a smooth 0..1 mask per welded vertex for a subdivision and optional side. */
  getMask: (subdivisionId: string | null, side?: MuscleSide | null) => Float32Array;
}

interface MusclePoint {
  x: number;
  y: number;
  z: number;
  targetKey: string;
  subId: string;
  side: MuscleSide;
}

interface AlignedEcorcheData {
  superficialPoints: MusclePoint[];
  deepByKey: Map<string, MusclePoint[]>;
  superficialMeshes: Array<{
    geometry: THREE.BufferGeometry;
    subId: string;
    side: MuscleSide;
    name: string;
    layer: string;
  }>;
}

let cachedDataPromise: Promise<AlignedEcorcheData | null> | null = null;
let cachedAtlasPromise: Promise<EcorcheAtlas | null> | null = null;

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

/**
 * Transforms an Écorché vertex from raw Écorché world space into unit-height
 * space aligned to the muscular bodybuilder's proportions and A-pose.
 */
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

  // Scale torso/chest width so Écorché muscles reach the full muscular bodybuilder silhouette
  const absX = Math.abs(x);
  if (absX < 0.145) {
    const chestBoost = y > 0.68 && y < 0.82 ? 1.26 : 1.16;
    x *= chestBoost;
  }

  // Rotate Écorché arms outward (+0.21 rad) around shoulder (0.105, 0.805)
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
            const deepByKey = new Map<string, MusclePoint[]>();
            const superficialMeshes: AlignedEcorcheData["superficialMeshes"] = [];
            const v = new THREE.Vector3();

            root.traverse((child) => {
              if (!(child as THREE.Mesh).isMesh) return;
              const mesh = child as THREE.Mesh;
              const rawName =
                (mesh.userData?.name as string | undefined) ||
                mesh.name.replace(/_/g, " ");
              const sub = findSubdivisionByMeshName(rawName);
              if (!sub || sub.groupId === "glutes") return;

              const side = inferSide(
                rawName,
                mesh.userData?.side as string | undefined
              );
              const targetKey = `${sub.id}:${side}`;
              const pos = mesh.geometry.getAttribute("position");
              if (!pos) return;

              // Build aligned geometry in unit-height space for direct mesh raycasting
              if (sub.layer !== "deep") {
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
                  subId: sub.id,
                  side,
                  name: sub.name,
                  layer: sub.layer,
                });
              }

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

                const pt: MusclePoint = {
                  x,
                  y,
                  z,
                  targetKey,
                  subId: sub.id,
                  side,
                };
                if (sub.layer === "deep") {
                  let list = deepByKey.get(targetKey);
                  if (!list) {
                    list = [];
                    deepByKey.set(targetKey, list);
                  }
                  list.push(pt);
                } else {
                  superficialPoints.push(pt);
                }
              }
            });

            resolve({ superficialPoints, deepByKey, superficialMeshes });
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
): { targetKey: string; subId: string; side: MuscleSide; distSq: number } | null {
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

  return best
    ? {
        targetKey: best.targetKey,
        subId: best.subId,
        side: best.side,
        distSq: bestDistSq,
      }
    : null;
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
  adjacency: Int32Array[],
  bounds: THREE.Box3
): Promise<EcorcheAtlas | null> {
  if (!cachedAtlasPromise) {
    cachedAtlasPromise = loadEcorcheData().then((data) => {
      if (!data) return null;
      return buildAtlasFromData(data, weldedPos, weldedNorm, adjacency, bounds);
    });
  }
  return cachedAtlasPromise;
}

function buildAtlasFromData(
  data: AlignedEcorcheData,
  weldedPos: Float32Array,
  weldedNorm: Float32Array,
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
    { subId: string; side: MuscleSide; name: string }
  >();
  for (const item of data.superficialMeshes) {
    const m = new THREE.Mesh(item.geometry, dummyMat);
    m.position.set(midX, bounds.min.y, midZ);
    m.scale.set(spanY, spanY, spanY);
    m.updateMatrixWorld(true);
    raycastGroup.add(m);
    meshMeta.set(m, { subId: item.subId, side: item.side, name: item.name });
  }
  raycastGroup.updateMatrixWorld(true);

  const raycaster = new THREE.Raycaster();
  const raycastLocal = (
    origin: THREE.Vector3,
    direction: THREE.Vector3
  ): RaycastMuscleHit | null => {
    const ny = (origin.y - bounds.min.y) / spanY;
    const bx = Math.abs(origin.x) / halfWidth;
    const bz = origin.z / halfDepth;

    // Exclude head, feet, hands, wrists, and shorts/private/glutes regions
    if (ny > 0.855 || ny < 0.048) return null;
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
      // Keep pectoral costal slips off abs & keep biceps proximal tendon off delts
      if (meta.subId === "rectus_abdominis" && ny > 0.715 && bz > 0.01) continue;
      if (meta.subId.startsWith("biceps_") && (ny > 0.728 || ny < 0.682 || bx < 0.40)) {
        continue;
      }
      if (meta.subId === "pec_major_abdominal" && ny < 0.710) continue;
      return {
        subdivisionId: meta.subId,
        side: meta.side,
        name: meta.name,
      };
    }
    return null;
  };

  // Map every welded human-body vertex to its anatomical (subId, side) from Écorché
  const cellSize = 0.055;
  const supGrid = buildSpatialGrid(data.superficialPoints, cellSize);
  const weldedCount = adjacency.length;
  const vertexTarget = new Array<string>(weldedCount).fill("");
  const maxDistSq = 0.095 * 0.095;

  for (let i = 0; i < weldedCount; i++) {
    const o = i * 3;
    const wx = weldedPos[o];
    const wy = weldedPos[o + 1];
    const wz = weldedPos[o + 2];

    const ux = (wx - midX) / spanY;
    const uy = (wy - bounds.min.y) / spanY;
    const uz = (wz - midZ) / spanY;

    const bx = Math.abs(wx) / halfWidth;
    const bz = wz / halfDepth;

    // Exclude head, feet, hands/wrists, and compression shorts (private areas & glutes)
    if (uy > 0.855 || uy < 0.048) continue;
    if (uy < 0.542 && bx >= 0.45) continue;
    const shortsTop = 0.560 - bx * 0.004 + (bz < -0.10 ? 0.016 : 0);
    const shortsBottom = 0.408 + bx * 0.003;
    if (uy >= shortsBottom - 0.006 && uy <= shortsTop + 0.005 && bx < 0.48) {
      continue;
    }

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
    if (!hit) continue;

    let subId = hit.subId;
    // Enforce clean anatomical separation (no drips onto abs, no armpit slivers, no hand bleed)
    const pecBottom = 0.715 + Math.pow(Math.max(0, bx - 0.07), 1.45) * 0.30;
    if (subId.startsWith("pec_major_") && uy < pecBottom && bz > 0.01) {
      subId = "rectus_abdominis";
    }
    if (subId === "rectus_abdominis" && uy > 0.718 && bz > 0.01) {
      subId = "pec_major_abdominal";
    }
    if (
      subId === "external_oblique" &&
      Math.abs(ux) < 0.058 &&
      uy >= 0.555 &&
      uy <= 0.715 &&
      bz > 0.01
    ) {
      subId = "rectus_abdominis";
    }
    if ((subId.startsWith("biceps_") || subId === "brachialis") && (uy > 0.728 || bx < 0.40)) {
      if (uy > 0.728) subId = bz > 0.02 ? "deltoid_anterior" : "deltoid_lateral";
      else continue;
    }
    if ((subId.startsWith("biceps_") || subId.startsWith("triceps_")) && uy < 0.682) {
      subId = subId.startsWith("biceps_") ? "brachioradialis" : "forearm_extensors";
    }

    // Preserve anatomical left/right side
    const side: MuscleSide =
      hit.side !== "midline" ? hit.side : wx >= 0 ? "left" : "right";
    vertexTarget[i] = `${subId}:${side}`;
  }

  // 3-pass majority-vote cleanup across welded neighbors for crisp organic borders
  const counts = new Map<string, number>();
  for (let pass = 0; pass < 3; pass++) {
    const next = vertexTarget.slice();
    for (let i = 0; i < weldedCount; i++) {
      const cur = vertexTarget[i];
      const nb = adjacency[i];
      if (!cur || nb.length === 0) continue;
      counts.clear();
      let sameCount = 0;
      for (let j = 0; j < nb.length; j++) {
        const nid = vertexTarget[nb[j]];
        if (!nid) continue;
        if (nid === cur) sameCount++;
        counts.set(nid, (counts.get(nid) ?? 0) + 1);
      }
      let bestKey = cur;
      let bestCnt = sameCount;
      for (const [nid, cnt] of counts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestKey = nid;
        }
      }
      if (bestKey !== cur && bestCnt >= 3) {
        next[i] = bestKey;
      }
    }
    for (let i = 0; i < weldedCount; i++) {
      vertexTarget[i] = next[i];
    }
  }

  // Precompute deep muscle projections (per subdivision & side)
  const deepMasks = new Map<string, Float32Array>();
  for (const [targetKey, pts] of data.deepByKey.entries()) {
    const deepGrid = buildSpatialGrid(pts, cellSize);
    const raw = new Float32Array(weldedCount);
    const deepMaxDistSq = 0.068 * 0.068;
    for (let i = 0; i < weldedCount; i++) {
      const o = i * 3;
      const wx = weldedPos[o];
      const wy = weldedPos[o + 1];
      const wz = weldedPos[o + 2];
      const ux = (wx - midX) / spanY;
      const uy = (wy - bounds.min.y) / spanY;
      const uz = (wz - midZ) / spanY;
      const bx = Math.abs(wx) / halfWidth;
      const bz = wz / halfDepth;
      if (uy > 0.85 || uy < 0.05) continue;
      const shortsTop = 0.560 - bx * 0.004 + (bz < -0.10 ? 0.016 : 0);
      const shortsBottom = 0.408 + bx * 0.003;
      if (uy >= shortsBottom - 0.006 && uy <= shortsTop + 0.005 && bx < 0.48) {
        continue;
      }

      const hit = findNearestPoint(
        ux,
        uy,
        uz,
        pts,
        deepGrid,
        cellSize,
        deepMaxDistSq
      );
      if (hit) {
        const d = Math.sqrt(hit.distSq);
        raw[i] = 1 - THREE.MathUtils.smoothstep(d, 0.032, 0.068);
      }
    }
    deepMasks.set(targetKey, smoothMask(raw, adjacency, 2));
  }

  const maskCache = new Map<string, Float32Array>();
  const zeroMask = new Float32Array(weldedCount);

  const getMask = (
    subdivisionId: string | null,
    side: MuscleSide | null = null
  ): Float32Array => {
    if (!subdivisionId) return zeroMask;
    const cacheKey = `${subdivisionId}:${side ?? "both"}`;
    const cached = maskCache.get(cacheKey);
    if (cached) return cached;

    if (side) {
      const deep = deepMasks.get(`${subdivisionId}:${side}`);
      if (deep) {
        maskCache.set(cacheKey, deep);
        return deep;
      }
    } else {
      const dl = deepMasks.get(`${subdivisionId}:left`);
      const dr = deepMasks.get(`${subdivisionId}:right`);
      if (dl || dr) {
        const combined = new Float32Array(weldedCount);
        for (let i = 0; i < weldedCount; i++) {
          combined[i] = Math.max(dl ? dl[i] : 0, dr ? dr[i] : 0);
        }
        maskCache.set(cacheKey, combined);
        return combined;
      }
    }

    const raw = new Float32Array(weldedCount);
    const prefix = `${subdivisionId}:`;
    const exact = side ? `${subdivisionId}:${side}` : null;
    for (let i = 0; i < weldedCount; i++) {
      const t = vertexTarget[i];
      if (!t) continue;
      if (exact ? t === exact : t.startsWith(prefix)) {
        raw[i] = 1;
      }
    }
    const smoothed = smoothMask(raw, adjacency, 2);
    maskCache.set(cacheKey, smoothed);
    return smoothed;
  };

  return {
    vertexTarget,
    deepMasks,
    raycastLocal,
    getMask,
  };
}
