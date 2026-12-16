export interface NormalizedBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Classifies a normalized 3D point on the human silhouette into a specific
 * anatomical subdivision ID from ANATOMY_MANIFEST (42 subdivisions).
 *
 * ny: 0 (feet) -> 1 (head)
 * nx: -1 (viewer left) -> +1 (viewer right)
 * nz: -1 (posterior / back) -> +1 (anterior / front)
 */
export function classifyMuscleSubdivision(
  nx: number,
  ny: number,
  nz: number
): string | null {
  const absX = Math.abs(nx);

  // Head, neck & feet
  if (ny > 0.845 || ny < 0.055) return null;

  // Lower leg (ny: 0.055 .. 0.285)
  if (ny >= 0.055 && ny < 0.285) {
    if (nz >= 0.08) {
      // Anterior shin (Tibialis Anterior)
      return "tibialis_anterior";
    }
    // Posterior calf
    if (ny < 0.16) return "soleus";
    return absX < 0.14 ? "gastrocnemius_medial" : "gastrocnemius_lateral";
  }

  // Upper leg / Thigh (ny: 0.285 .. 0.485)
  if (ny >= 0.285 && ny < 0.485 && absX < 0.34) {
    // Inner thigh adductors
    if (absX < 0.095 && ny >= 0.355) {
      return "adductor_group";
    }
    if (nz >= 0.0) {
      // Quadriceps subdivisions
      if (ny < 0.345 && absX < 0.15) return "vastus_medialis";
      if (absX > 0.17) return "vastus_lateralis";
      return "rectus_femoris";
    }
    // Posterior hamstrings
    if (absX > 0.165) return "biceps_femoris";
    if (absX > 0.105) return "semitendinosus";
    return "semimembranosus";
  }

  // Pelvis / Glutes / Lower Core (ny: 0.485 .. 0.565)
  if (ny >= 0.485 && ny < 0.565 && absX < 0.34) {
    if (nz < -0.04) {
      return ny > 0.53 && absX > 0.16 ? "gluteus_medius" : "gluteus_maximus";
    }
    if (nz >= 0.0) {
      return absX > 0.145 ? "external_oblique" : "rectus_abdominis";
    }
    return null;
  }

  // Forearms (ny: 0.44 .. 0.63, outer arms)
  if (absX > 0.40 && ny >= 0.44 && ny < 0.63) {
    if (ny > 0.565 && nz >= -0.05) return "brachioradialis";
    return nz >= 0.0 ? "forearm_flexors" : "forearm_extensors";
  }

  // Upper arms (ny: 0.62 .. 0.735, outer arms below deltoid cap)
  if (absX > 0.33 && ny >= 0.62 && ny < 0.735) {
    if (nz >= 0.0) {
      if (ny < 0.675 && absX > 0.39) return "brachialis";
      return absX > 0.39 ? "biceps_long_head" : "biceps_short_head";
    }
    if (ny < 0.68) return "triceps_medial_head";
    return absX > 0.40 ? "triceps_lateral_head" : "triceps_long_head";
  }

  // Shoulders / Deltoids (ny: 0.735 .. 0.825, rounded shoulder cap)
  if (absX > 0.27 && ny >= 0.735 && ny <= 0.825) {
    if (nz > 0.04) return "deltoid_anterior";
    if (nz < -0.08) return "deltoid_posterior";
    return "deltoid_lateral";
  }

  // Torso (absX <= 0.33)
  if (absX <= 0.33) {
    // Anterior torso
    if (nz >= 0.0) {
      // Core (ny: 0.565 .. 0.712)
      if (ny >= 0.565 && ny < 0.712) {
        return absX > 0.145 ? "external_oblique" : "rectus_abdominis";
      }
      // Chest (ny: 0.712 .. 0.808)
      if (ny >= 0.712 && ny < 0.808) {
        if (ny >= 0.768) return "pec_major_clavicular";
        if (ny >= 0.736) return "pec_major_sternocostal";
        return "pec_major_abdominal";
      }
      // Upper traps visible from front (ny: 0.805 .. 0.845)
      if (ny >= 0.805) {
        return "trapezius_upper";
      }
    }

    // Posterior torso (Back)
    if (nz < 0.0) {
      if (ny >= 0.785) return "trapezius_upper";
      if (ny >= 0.73 && absX < 0.14) return "trapezius_middle";
      if (ny >= 0.675 && absX < 0.11) return "trapezius_lower";
      if (ny >= 0.705 && absX >= 0.14 && absX <= 0.26) return "teres_major_minor";
      if (ny >= 0.565 && ny < 0.675 && absX < 0.105) return "erector_spinae";
      if (ny >= 0.565 && ny < 0.76) return "latissimus_dorsi";
      return "trapezius_middle";
    }
  }

  return null;
}

/**
 * Classifies a normalized 3D point on the human silhouette into a coarse muscle group ID.
 * ny: 0 (feet) -> 1 (head)
 * nx: -1 (left) -> +1 (right)
 * nz: -1 (back/posterior) -> +1 (front/anterior)
 */
export function classifyMuscleRegion(
  nx: number,
  ny: number,
  nz: number
): string | null {
  const sub = classifyMuscleSubdivision(nx, ny, nz);
  if (!sub) return null;
  if (sub.startsWith("pec_")) return "chest";
  if (sub.startsWith("deltoid_")) return "shoulders";
  if (sub.startsWith("biceps_") || sub === "brachialis") return "biceps";
  if (sub.startsWith("triceps_")) return "triceps";
  if (sub === "brachioradialis" || sub.startsWith("forearm_")) return "forearms";
  if (
    sub.startsWith("trapezius_") ||
    sub === "latissimus_dorsi" ||
    sub === "rhomboids" ||
    sub === "teres_major_minor" ||
    sub === "erector_spinae"
  ) {
    return "back";
  }
  if (
    sub === "rectus_abdominis" ||
    sub.endsWith("_oblique") ||
    sub === "transversus_abdominis"
  ) {
    return "abs";
  }
  if (sub === "rectus_femoris" || sub.startsWith("vastus_")) return "quads";
  if (
    sub === "biceps_femoris" ||
    sub === "semitendinosus" ||
    sub === "semimembranosus"
  ) {
    return "hamstrings";
  }
  if (sub.startsWith("gluteus_")) return "glutes";
  if (sub.startsWith("gastrocnemius_") || sub === "soleus") return "calves";
  if (sub === "tibialis_anterior") return "lower_leg";
  if (sub === "adductor_group") return "adductors";
  return null;
}
