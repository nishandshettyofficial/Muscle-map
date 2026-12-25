import * as THREE from "three";

const ATLAS_VERSION = "4";
const ATLAS_META_PATH = `/models/muscle-atlas.json?v=${ATLAS_VERSION}`;
const ATLAS_BIN_PATH = `/models/muscle-atlas.bin?v=${ATLAS_VERSION}`;

export interface EcorcheAtlas {
  /** Superficial subdivision ID per welded vertex of human-body ("" if non-muscle / covered). */
  vertexSubdivision: string[];
  /** Deep muscle masks per deep subdivision ID (precomputed 0..1 per welded vertex). */
  deepMasks: Map<string, Float32Array>;
  /** Builds a smooth 0..1 mask per welded vertex for any subdivision ID. */
  getMask: (subdivisionId: string | null) => Float32Array;
}

interface AtlasMeta {
  vertexCount: number;
  subdivisionIds: string[];
  deepOffsets: Record<string, { offset: number; count: number }>;
}

let cachedAtlasPromise: Promise<EcorcheAtlas | null> | null = null;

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
  vertexToWelded: Int32Array,
  adjacency: Int32Array[]
): Promise<EcorcheAtlas | null> {
  if (typeof window === "undefined") return null;

  if (!cachedAtlasPromise) {
    cachedAtlasPromise = (async () => {
      try {
        const [metaRes, binRes] = await Promise.all([
          fetch(ATLAS_META_PATH),
          fetch(ATLAS_BIN_PATH),
        ]);
        if (!metaRes.ok || !binRes.ok) return null;

        const meta = (await metaRes.json()) as AtlasMeta;
        const buf = await binRes.arrayBuffer();
        const view = new DataView(buf);
        const rawIds = new Uint8Array(buf, 0, meta.vertexCount);

        const weldedCount = adjacency.length;
        const vertexSubdivision = new Array<string>(weldedCount).fill("");
        const count = Math.min(meta.vertexCount, vertexToWelded.length);

        for (let i = 0; i < count; i++) {
          const idNum = rawIds[i];
          if (idNum > 0 && idNum <= meta.subdivisionIds.length) {
            const wid = vertexToWelded[i];
            if (!vertexSubdivision[wid]) {
              vertexSubdivision[wid] = meta.subdivisionIds[idNum - 1];
            }
          }
        }

        const deepMasks = new Map<string, Float32Array>();
        for (const [subId, info] of Object.entries(meta.deepOffsets)) {
          const raw = new Float32Array(weldedCount);
          let ptr = info.offset;
          for (let k = 0; k < info.count; k++) {
            const rawIdx = view.getUint32(ptr, true);
            const q = view.getUint8(ptr + 4);
            ptr += 5;
            if (rawIdx < vertexToWelded.length) {
              const wid = vertexToWelded[rawIdx];
              const w = q / 255;
              if (w > raw[wid]) raw[wid] = w;
            }
          }
          deepMasks.set(subId, smoothMask(raw, adjacency, 2));
        }

        const maskCache = new Map<string, Float32Array>();
        const zeroMask = new Float32Array(weldedCount);

        const getMask = (subdivisionId: string | null): Float32Array => {
          if (!subdivisionId) return zeroMask;
          const cached = maskCache.get(subdivisionId);
          if (cached) return cached;

          const deep = deepMasks.get(subdivisionId);
          if (deep) {
            maskCache.set(subdivisionId, deep);
            return deep;
          }

          const raw = new Float32Array(weldedCount);
          for (let i = 0; i < weldedCount; i++) {
            if (vertexSubdivision[i] === subdivisionId) raw[i] = 1;
          }
          const smoothed = smoothMask(raw, adjacency, 2);
          maskCache.set(subdivisionId, smoothed);
          return smoothed;
        };

        return {
          vertexSubdivision,
          deepMasks,
          getMask,
        };
      } catch {
        return null;
      }
    })();
  }
  return cachedAtlasPromise;
}

// Keep unused THREE import out of lint issues if not needed
void THREE;
