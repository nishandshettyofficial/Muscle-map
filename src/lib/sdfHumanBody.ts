import * as THREE from "three";
import { extractSdfSurface, SdfEvaluator } from "./marchingCubes";

export const SUBDIVISION_TO_REGION_ID: Record<string, number> = {
  pec_major_clavicular: 1,
  pec_major_sternocostal: 2,
  pec_major_abdominal: 3,
  pec_minor: 2,
  deltoid_anterior: 4,
  deltoid_lateral: 5,
  deltoid_posterior: 6,
  biceps_long_head: 7,
  biceps_short_head: 8,
  brachialis: 7,
  triceps_long_head: 9,
  triceps_lateral_head: 10,
  triceps_medial_head: 11,
  brachioradialis: 12,
  forearm_flexors: 13,
  forearm_extensors: 14,
  trapezius_upper: 15,
  trapezius_middle: 16,
  trapezius_lower: 17,
  latissimus_dorsi: 18,
  rhomboids: 16,
  teres_major_minor: 18,
  erector_spinae: 19,
  rectus_abdominis: 20,
  external_oblique: 21,
  internal_oblique: 21,
  transversus_abdominis: 20,
  rectus_femoris: 22,
  vastus_lateralis: 23,
  vastus_medialis: 24,
  vastus_intermedius: 22,
  biceps_femoris: 25,
  semitendinosus: 26,
  semimembranosus: 26,
  gluteus_maximus: 27,
  gluteus_medius: 28,
  gluteus_minimus: 28,
  gastrocnemius_medial: 29,
  gastrocnemius_lateral: 30,
  soleus: 31,
  tibialis_anterior: 32,
  adductor_group: 33,
};

export const REGION_ID_TO_SUBDIVISION: Record<number, string> = Object.entries(
  SUBDIVISION_TO_REGION_ID
).reduce<Record<number, string>>((acc, [subId, regId]) => {
  if (!acc[regId]) acc[regId] = subId;
  return acc;
}, {});

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdTaperedCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rA: number,
  rB: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const baLenSq = bax * bax + bay * bay + baz * baz || 1e-6;
  const t = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / baLenSq));
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  const r = rA + (rB - rA) * t;
  return Math.hypot(dx, dy, dz) - r;
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const qx = (px - cx) / rx;
  const qy = (py - cy) / ry;
  const qz = (pz - cz) / rz;
  const k0 = Math.hypot(qx, qy, qz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const qx2 = qx / rx;
  const qy2 = qy / ry;
  const qz2 = qz / rz;
  const k1 = Math.hypot(qx2, qy2, qz2);
  return (k0 * (k0 - 1)) / k1;
}

export const evaluateHumanSdf: SdfEvaluator = (x, y, z) => {
  const absX = Math.abs(x);

  const ribcage = sdEllipsoid(absX, y, z, 0, 0.41, 0.0, 0.165, 0.175, 0.115);
  const pelvis = sdEllipsoid(absX, y, z, 0, 0.04, 0.0, 0.155, 0.11, 0.108);
  const waist = sdTaperedCapsule(absX, y, z, 0, 0.08, 0, 0, 0.36, 0, 0.145, 0.155);
  let body = smin(smin(ribcage, pelvis, 0.07), waist, 0.06);

  const neck = sdTaperedCapsule(x, y, z, 0, 0.52, -0.005, 0, 0.66, 0.01, 0.064, 0.056);
  const cranium = sdEllipsoid(x, y, z, 0, 0.765, 0.012, 0.084, 0.108, 0.1);
  const jaw = sdEllipsoid(x, y, z, 0, 0.705, 0.025, 0.062, 0.068, 0.078);
  const head = smin(cranium, jaw, 0.035);
  body = smin(body, smin(neck, head, 0.03), 0.035);

  let bestMuscleDist = 1e6;
  let bestRegion = 0;

  const addMuscle = (d: number, blend: number, subId: string) => {
    body = smin(body, d, blend);
    const regId = SUBDIVISION_TO_REGION_ID[subId] ?? 0;
    if (d < bestMuscleDist) {
      bestMuscleDist = d;
      bestRegion = regId;
    }
  };

  // Chest
  addMuscle(sdEllipsoid(absX, y, z, 0.082, 0.495, 0.082, 0.075, 0.034, 0.04), 0.028, "pec_major_clavicular");
  addMuscle(sdEllipsoid(absX, y, z, 0.086, 0.442, 0.095, 0.086, 0.044, 0.046), 0.026, "pec_major_sternocostal");
  addMuscle(sdEllipsoid(absX, y, z, 0.082, 0.388, 0.088, 0.078, 0.028, 0.038), 0.024, "pec_major_abdominal");

  // Shoulders
  addMuscle(sdEllipsoid(absX, y, z, 0.19, 0.49, 0.052, 0.052, 0.062, 0.048), 0.03, "deltoid_anterior");
  addMuscle(sdEllipsoid(absX, y, z, 0.228, 0.482, 0.0, 0.056, 0.072, 0.055), 0.03, "deltoid_lateral");
  addMuscle(sdEllipsoid(absX, y, z, 0.19, 0.485, -0.054, 0.05, 0.06, 0.046), 0.03, "deltoid_posterior");

  // Back
  addMuscle(sdTaperedCapsule(absX, y, z, 0.035, 0.58, -0.045, 0.145, 0.51, -0.05, 0.04, 0.045), 0.03, "trapezius_upper");
  addMuscle(sdEllipsoid(absX, y, z, 0.06, 0.455, -0.098, 0.068, 0.05, 0.035), 0.028, "trapezius_middle");
  addMuscle(sdEllipsoid(absX, y, z, 0.042, 0.37, -0.095, 0.05, 0.065, 0.032), 0.028, "trapezius_lower");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.085, 0.24, -0.075, 0.165, 0.42, -0.065, 0.05, 0.068), 0.035, "latissimus_dorsi");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.042, 0.1, -0.088, 0.042, 0.32, -0.092, 0.038, 0.036), 0.024, "erector_spinae");

  // Core (6-pack + obliques)
  for (let pack = 0; pack < 3; pack++) {
    const py = 0.305 - pack * 0.062;
    addMuscle(sdEllipsoid(absX, y, z, 0.038, py, 0.098, 0.034, 0.026, 0.026), 0.014, "rectus_abdominis");
  }
  addMuscle(sdTaperedCapsule(absX, y, z, 0.125, 0.13, 0.04, 0.145, 0.31, 0.035, 0.046, 0.052), 0.032, "external_oblique");

  // Arms
  addMuscle(sdEllipsoid(absX, y, z, 0.285, 0.345, 0.022, 0.038, 0.084, 0.042), 0.022, "biceps_long_head");
  addMuscle(sdEllipsoid(absX, y, z, 0.262, 0.34, 0.026, 0.034, 0.078, 0.038), 0.022, "biceps_short_head");
  addMuscle(sdEllipsoid(absX, y, z, 0.265, 0.35, -0.034, 0.036, 0.086, 0.04), 0.022, "triceps_long_head");
  addMuscle(sdEllipsoid(absX, y, z, 0.292, 0.362, -0.026, 0.034, 0.072, 0.036), 0.022, "triceps_lateral_head");
  addMuscle(sdEllipsoid(absX, y, z, 0.28, 0.285, -0.03, 0.032, 0.056, 0.032), 0.022, "triceps_medial_head");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.325, 0.21, 0.015, 0.365, 0.08, 0.022, 0.046, 0.036), 0.022, "brachioradialis");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.315, 0.2, 0.025, 0.382, 0.02, 0.032, 0.044, 0.028), 0.022, "forearm_flexors");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.328, 0.2, -0.012, 0.386, 0.02, -0.005, 0.042, 0.028), 0.022, "forearm_extensors");

  const hand = sdEllipsoid(absX, y, z, 0.405, -0.045, 0.032, 0.024, 0.068, 0.038);
  body = smin(body, hand, 0.02);

  // Glutes & Legs
  addMuscle(sdEllipsoid(absX, y, z, 0.082, 0.035, -0.082, 0.082, 0.082, 0.068), 0.032, "gluteus_maximus");
  addMuscle(sdEllipsoid(absX, y, z, 0.142, 0.085, -0.035, 0.052, 0.054, 0.048), 0.028, "gluteus_medius");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.105, -0.04, 0.055, 0.11, -0.35, 0.048, 0.058, 0.042), 0.028, "rectus_femoris");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.148, -0.06, 0.02, 0.138, -0.35, 0.02, 0.062, 0.044), 0.028, "vastus_lateralis");
  addMuscle(sdEllipsoid(absX, y, z, 0.078, -0.3, 0.046, 0.04, 0.078, 0.042), 0.024, "vastus_medialis");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.065, -0.05, 0.005, 0.082, -0.25, 0.005, 0.05, 0.038), 0.025, "adductor_group");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.132, -0.06, -0.048, 0.128, -0.35, -0.035, 0.055, 0.04), 0.028, "biceps_femoris");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.082, -0.06, -0.048, 0.088, -0.35, -0.035, 0.052, 0.038), 0.028, "semitendinosus");

  const knee = sdEllipsoid(absX, y, z, 0.112, -0.4, 0.01, 0.062, 0.065, 0.064);
  body = smin(body, knee, 0.025);

  addMuscle(sdEllipsoid(absX, y, z, 0.094, -0.555, -0.042, 0.036, 0.092, 0.042), 0.024, "gastrocnemius_medial");
  addMuscle(sdEllipsoid(absX, y, z, 0.136, -0.555, -0.042, 0.034, 0.088, 0.04), 0.024, "gastrocnemius_lateral");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.115, -0.58, -0.032, 0.115, -0.78, -0.02, 0.044, 0.032), 0.024, "soleus");
  addMuscle(sdTaperedCapsule(absX, y, z, 0.122, -0.46, 0.026, 0.118, -0.76, 0.008, 0.038, 0.03), 0.024, "tibialis_anterior");

  const foot = sdTaperedCapsule(absX, y, z, 0.116, -0.835, -0.01, 0.118, -0.855, 0.095, 0.038, 0.034);
  body = smin(body, foot, 0.022);

  const finalRegion =
    y > 0.58 || y < -0.79 || (absX > 0.37 && y < -0.01) ? 0 : bestRegion;

  return { dist: body, regionId: finalRegion };
};

let cachedBodyGeometry: THREE.BufferGeometry | null = null;

export function getSdfHumanGeometry(): THREE.BufferGeometry {
  if (cachedBodyGeometry) return cachedBodyGeometry;

  cachedBodyGeometry = extractSdfSurface(
    evaluateHumanSdf,
    {
      min: [-0.48, -0.92, -0.22],
      max: [0.48, 0.92, 0.22],
    },
    [76, 144, 38]
  );

  return cachedBodyGeometry;
}

export function buildShortsGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.168, 0.175, 0.17, 40, 1, true);
  geo.scale(1, 1, 0.76);
  geo.translate(0, 0.04, 0);
  return geo;
}
