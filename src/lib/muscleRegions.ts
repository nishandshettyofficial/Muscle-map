export interface NormalizedBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Approximate centerline |nx| of the angled A-pose arm as a function of height ny.
 */
function armCenterX(ny: number): number {
  return 0.40 + Math.max(0, 0.76 - ny) * 1.60;
}

/**
 * Approximate centerline |nx| of the leg from hip (ny~0.42) to ankle (ny~0.06).
 */
function legCenterX(ny: number): number {
  return 0.148 - Math.max(0, 0.42 - ny) * 0.065;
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

  // Compression shorts coverage: front/side/groin area is covered & non-selectable
  const shortsTop = 0.562 - absX * 0.012 + (nz < -0.05 ? 0.022 : 0);
  const shortsBottom = 0.408 + absX * 0.006;
  if (ny >= shortsBottom && ny <= shortsTop && absX < 0.44) {
    if (nz < -0.15 && ny >= 0.455) {
      return ny > 0.528 && absX > 0.16 ? "gluteus_medius" : "gluteus_maximus";
    }
    return null;
  }

  // Lower leg (ny: 0.055 .. 0.285)
  if (ny >= 0.055 && ny < 0.285) {
    const lc = legCenterX(ny);
    if (nz >= 0.06) {
      return "tibialis_anterior";
    }
    if (ny < 0.165) return "soleus";
    return absX < lc ? "gastrocnemius_medial" : "gastrocnemius_lateral";
  }

  // Exposed Upper leg / Thigh below shorts (ny: 0.285 .. shortsBottom)
  if (ny >= 0.285 && ny < shortsBottom && absX < 0.34) {
    const lc = legCenterX(ny);
    if (absX < lc - 0.042 && ny >= 0.345) {
      return "adductor_group";
    }
    if (nz >= 0.0) {
      if (ny < 0.355 && absX < lc - 0.005) return "vastus_medialis";
      if (absX > lc + 0.028) return "vastus_lateralis";
      return "rectus_femoris";
    }
    if (absX > lc + 0.022) return "biceps_femoris";
    if (absX > lc - 0.028) return "semitendinosus";
    return "semimembranosus";
  }

  // Forearms (ny: 0.485 .. 0.620, aligned to angled arm centerline; arm Z center is ~ -0.08)
  const ac = armCenterX(ny);
  if (absX > ac - 0.18 && ny >= 0.485 && ny < 0.620) {
    if (ny > 0.535 && nz >= -0.22) return "brachioradialis";
    return nz >= -0.10 ? "forearm_flexors" : "forearm_extensors";
  }

  // Upper arms (ny: 0.620 .. 0.726, aligned to angled arm centerline)
  if (absX > ac - 0.16 && ny >= 0.620 && ny < 0.726) {
    if (nz >= -0.10) {
      if (ny < 0.665 && absX > ac + 0.01) return "brachialis";
      return absX > ac ? "biceps_long_head" : "biceps_short_head";
    }
    if (ny < 0.665) return "triceps_medial_head";
    return absX > ac + 0.01 ? "triceps_lateral_head" : "triceps_long_head";
  }

  // Shoulders / Deltoids (ny: 0.722 .. 0.822, clean non-mixed separation)
  const deltInnerX = 0.32 + Math.max(0, 0.78 - ny) * 0.35;
  if (absX > deltInnerX && ny >= 0.722 && ny <= 0.822) {
    if (nz > 0.04) return "deltoid_anterior";
    if (nz < -0.16) return "deltoid_posterior";
    return "deltoid_lateral";
  }

  // Torso (absX <= 0.32)
  if (absX <= 0.32) {
    if (nz >= 0.0) {
      // Core above shorts (ny: shortsTop .. lower pec fold)
      const pecBottom = 0.712 + Math.pow(Math.max(0, absX - 0.08), 1.5) * 0.32;
      if (ny > shortsTop && ny < pecBottom) {
        const abWidth = 0.105 + Math.max(0, ny - 0.57) * 0.08;
        return absX > abWidth ? "external_oblique" : "rectus_abdominis";
      }
      // Chest (curved clavicle top, curved lower pec fold, deltopectoral groove outer edge)
      const pecTop = 0.808 - absX * 0.04;
      const pecOuter = 0.275 - Math.max(0, 0.765 - ny) * 0.35;
      if (ny >= pecBottom && ny <= pecTop && absX <= pecOuter) {
        if (ny >= 0.768) return "pec_major_clavicular";
        if (ny >= 0.738) return "pec_major_sternocostal";
        return "pec_major_abdominal";
      }
      if (ny > pecTop) {
        return "trapezius_upper";
      }
    }

    // Posterior torso (Back)
    if (nz < 0.0) {
      if (ny >= 0.785) return "trapezius_upper";
      if (ny >= 0.73 && absX < 0.14) return "trapezius_middle";
      if (ny >= 0.675 && absX < 0.11) return "trapezius_lower";
      if (ny >= 0.705 && absX >= 0.14 && absX <= 0.26) return "teres_major_minor";
      if (ny >= 0.580 && ny < 0.675 && absX < 0.095) return "erector_spinae";
      if (ny >= 0.580 && ny < 0.76) return "latissimus_dorsi";
      return "trapezius_middle";
    }
  }

  return null;
}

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
