import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  findSubdivisionById,
  findSubdivisionByMeshName,
} from "@/data/anatomyManifest";

const ECORCHE_PATH = "/models/ecorche.meshopt.glb";

export interface EcorcheAtlas {
  /** Main muscle group ID per welded vertex of human-body ("" if non-muscle / shorts). */
  vertexGroup: string[];
  /** Builds a smooth 0..1 mask per welded vertex for any main group or subdivision ID. */
  getMask: (subdivisionOrGroupId: string | null) => Float32Array;
}

interface MusclePoint {
  x: number;
  y: number;
  z: number;
  groupId: string;
}

let cachedAtlasPromise: Promise<EcorcheAtlas | null> | null = null;

function hashCell(cx: number, cy: number, cz: number): number {
  return ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) | 0;
}

export function resolveGroupId(subdivisionOrGroupId: string | null): string | null {
  if (!subdivisionOrGroupId) return null;
  const sub = findSubdivisionById(subdivisionOrGroupId);
  return sub ? sub.groupId : subdivisionOrGroupId;
}

function loadEcorchePoints(): Promise<{
  superficial: MusclePoint[];
  deepBySub: Map<string, MusclePoint[]>;
} | null> {
  if (typeof window === "undefined") return Promise.resolve(null);

  return new Promise((resolve) => {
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

            const superficial: MusclePoint[] = [];
            const deepBySub = new Map<string, MusclePoint[]>();
            const v = new THREE.Vector3();

            root.traverse((child) => {
              if (!(child as THREE.Mesh).isMesh) return;
              const mesh = child as THREE.Mesh;
              const rawName =
                (mesh.userData?.name as string | undefined) ||
                mesh.name.replace(/_/g, " ");
              const sub = findSubdivisionByMeshName(rawName);
              if (!sub) return;

              const pos = mesh.geometry.getAttribute("position");
              if (!pos) return;

              // Subsample dense meshes to keep lookup fast with full anatomical coverage
              const stride = pos.count > 2000 ? 3 : 1;
              for (let i = 0; i < pos.count; i += stride) {
                v.fromBufferAttribute(pos, i);
                mesh.localToWorld(v);

                // Normalize into unit-height space
                let x = (v.x - midX) / spanY;
                let y = (v.y - box.min.y) / spanY;
                // Align ecorche torso/chest slightly lower to match bodybuilder pec fold & costal margin
                if (y > 0.48 && y < 0.86) {
                  const torsoT =
                    THREE.MathUtils.smoothstep(y, 0.48, 0.56) *
                    (1 - THREE.MathUtils.smoothstep(y, 0.78, 0.86));
                  y -= 0.020 * torsoT;
                }
                const rawZ = (v.z - midZ) / spanY;
                const z = rawZ > 0.01 ? rawZ * 1.18 : rawZ * 1.08;

                // Match torso muscular width slightly
                const absX = Math.abs(x);
                if (absX < 0.14) {
                  x *= 1.10;
                }

                // Rotate ecorche arms outward (+0.21 rad) around shoulder (0.105, 0.805)
                // to align with posed human-body arms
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

                const pt: MusclePoint = { x, y, z, groupId: sub.groupId };
                if (sub.groupId === "glutes") continue;
                if (sub.layer !== "deep") {
                  superficial.push(pt);
                }
              }
            });

            resolve({ superficial, deepBySub });
          },
          undefined,
          () => resolve(null)
        );
      })
      .catch(() => resolve(null));
  });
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
): { groupId: string; distSq: number } | null {
  const cx = Math.floor(x / cellSize);
  const cy = Math.floor(y / cellSize);
  const cz = Math.floor(z / cellSize);
  let bestDistSq = maxDistSq;
  let bestGroup: string | null = null;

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
            bestGroup = p.groupId;
          }
        }
      }
    }
  }

  return bestGroup ? { groupId: bestGroup, distSq: bestDistSq } : null;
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
    cachedAtlasPromise = loadEcorchePoints().then((data) => {
      if (!data) return null;
      return buildAtlasFromData(data, weldedPos, weldedNorm, adjacency, bounds);
    });
  }
  return cachedAtlasPromise;
}

function buildAtlasFromData(
  data: {
    superficial: MusclePoint[];
    deepBySub: Map<string, MusclePoint[]>;
  },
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

  const cellSize = 0.055;
  const supGrid = buildSpatialGrid(data.superficial, cellSize);
  const weldedCount = adjacency.length;
  const vertexGroup = new Array<string>(weldedCount).fill("");

  const maxDistSq = 0.088 * 0.088;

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

    // Exclude head, feet, and hands
    if (uy > 0.855 || uy < 0.048) continue;
    if (uy < 0.485 && bx > 0.78) continue;

    // Protect entire compression shorts region (private parts, groin, hips, and glutes)
    const shortsTop = 0.560 - bx * 0.004 + (bz < -0.10 ? 0.016 : 0);
    const shortsBottom = 0.408 + bx * 0.003;
    const inShorts = uy >= shortsBottom - 0.006 && uy <= shortsTop + 0.005 && bx < 0.48;
    if (inShorts) continue;

    // Border-to-border anatomical classification on human-body's exact sculpted proportions
    const pecBottom = 0.715 + Math.pow(Math.max(0, bx - 0.07), 1.45) * 0.30;
    const pecTop = 0.808 - bx * 0.05;
    const pecOuter = 0.268 - Math.max(0, 0.765 - uy) * 0.24;
    const deltInner = 0.268 + Math.max(0, 0.78 - uy) * 0.24;
    const deltBottom = 0.720 + Math.abs(bx - 0.40) * 0.10;
    const legCenter = 0.148 - Math.max(0, 0.42 - uy) * 0.065;

    let groupId = "";

    if (uy >= 0.785 && uy <= 0.848 && bx <= 0.22 && (bz < 0.02 || uy > 0.806)) {
      // Upper traps
      groupId = "back";
    } else if (
      bz > 0.0 &&
      bx >= 0.006 &&
      bx <= pecOuter &&
      uy >= pecBottom &&
      uy <= pecTop
    ) {
      // Full Chest (sternum to deltopectoral groove, collarbone to lower pectoral fold)
      groupId = "chest";
    } else if (uy >= deltBottom && uy <= 0.825 && bx > deltInner) {
      // Full Deltoid cap
      groupId = "shoulders";
    } else if (uy > shortsTop && uy < pecBottom && bx <= 0.265 && bz > -0.10) {
      // Full Core (6-pack + obliques/serratus from lower pec fold to shorts waistband)
      groupId = "core";
    } else if (uy > shortsTop && uy <= 0.810 && bx <= 0.280 && bz <= -0.04) {
      // Full Back (traps, lats, erectors)
      groupId = "back";
    } else if (uy >= 0.682 && uy < deltBottom && bx >= 0.40) {
      // Upper arm (Biceps front, Triceps back) — stops cleanly at elbow crease (0.682)
      groupId = bz > -0.12 ? "biceps" : "triceps";
    } else if (uy >= 0.542 && uy < 0.682 && bx >= 0.36) {
      // Full Forearms (elbow 0.682 to wrist 0.542, zero hand/thumb/knuckle bleed)
      groupId = "forearms";
    } else if (uy < 0.542 && bx >= 0.45) {
      // Hands, wrists, thumbs & fingers: never highlight as forearms
      groupId = "";
    } else if (uy >= 0.288 && uy < shortsBottom && bx < 0.34) {
      // Upper leg (Quads front, Adductors inner-upper, Hamstrings back)
      if (bz >= -0.02) {
        if (uy >= 0.340 && bx < legCenter - 0.048) {
          groupId = "adductors";
        } else {
          groupId = "quads";
        }
      } else {
        groupId = "hamstrings";
      }
    } else if (uy >= 0.065 && uy <= 0.275 && bx < 0.28) {
      // Lower leg (Calves back, Tibialis Anterior front)
      groupId = bz < 0.04 ? "calves" : "lower_leg";
    } else {
      // Fallback to ecorche surface query for any edge transition
      const qx = ux - weldedNorm[o] * 0.010;
      const qy = uy - weldedNorm[o + 1] * 0.010;
      const qz = uz - weldedNorm[o + 2] * 0.010;
      const hit = findNearestPoint(
        qx,
        qy,
        qz,
        data.superficial,
        supGrid,
        cellSize,
        maxDistSq
      );
      if (hit && hit.groupId !== "glutes") {
        if (hit.groupId === "biceps" && (bx < 0.40 || uy < 0.682)) {
          groupId = "";
        } else if (hit.groupId === "forearms" && uy < 0.542) {
          groupId = "";
        } else {
          groupId = hit.groupId;
        }
      }
    }

    if (groupId) {
      vertexGroup[i] = groupId;
    }
  }

  // 4-pass topological majority-vote cleanup across main muscle groups
  const counts = new Map<string, number>();
  for (let pass = 0; pass < 4; pass++) {
    const next = vertexGroup.slice();
    for (let i = 0; i < weldedCount; i++) {
      const cur = vertexGroup[i];
      const nb = adjacency[i];
      if (!cur || nb.length === 0) continue;
      counts.clear();
      let sameCount = 0;
      for (let j = 0; j < nb.length; j++) {
        const nid = vertexGroup[nb[j]];
        if (!nid) continue;
        if (nid === cur) sameCount++;
        counts.set(nid, (counts.get(nid) ?? 0) + 1);
      }
      let bestId = cur;
      let bestCnt = sameCount;
      for (const [nid, cnt] of counts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          bestId = nid;
        }
      }
      if (bestId !== cur && bestCnt >= 3) {
        next[i] = bestId;
      }
    }
    for (let i = 0; i < weldedCount; i++) {
      vertexGroup[i] = next[i];
    }
  }

  const maskCache = new Map<string, Float32Array>();
  const zeroMask = new Float32Array(weldedCount);

  const getMask = (subdivisionOrGroupId: string | null): Float32Array => {
    const groupId = resolveGroupId(subdivisionOrGroupId);
    if (!groupId || groupId === "glutes") return zeroMask;
    const cached = maskCache.get(groupId);
    if (cached) return cached;

    const raw = new Float32Array(weldedCount);
    for (let i = 0; i < weldedCount; i++) {
      if (vertexGroup[i] === groupId) raw[i] = 1;
    }
    const smoothed = smoothMask(raw, adjacency, 2);
    maskCache.set(groupId, smoothed);
    return smoothed;
  };

  return {
    vertexGroup,
    getMask,
  };
}
