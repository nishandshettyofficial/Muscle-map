export interface NormalizedBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Classifies a normalized 3D point on the human silhouette into a muscle group ID.
 * ny: 0 (feet) -> 1 (head)
 * nx: -1 (left) -> +1 (right)
 * nz: -1 (back/posterior) -> +1 (front/anterior)
 */
export function classifyMuscleRegion(
  nx: number,
  ny: number,
  nz: number
): string | null {
  const absX = Math.abs(nx);

  // Head & neck (above ~0.83) and feet (below ~0.06)
  if (ny > 0.83 || ny < 0.06) return null;

  // Lower body: Calves (posterior lower leg)
  if (ny >= 0.06 && ny < 0.27) {
    return nz < 0.05 ? "calves" : null;
  }

  // Upper leg: Quads (anterior) & Hamstrings (posterior)
  if (ny >= 0.27 && ny < 0.48) {
    return nz >= 0 ? "quads" : "hamstrings";
  }

  // Pelvis / Glutes (posterior)
  if (ny >= 0.48 && ny < 0.56) {
    if (nz < -0.05) return "glutes";
    if (nz >= 0 && absX < 0.32) return "abs";
    return null;
  }

  // Forearms (outer arms, lower arm height)
  if (absX > 0.44 && ny >= 0.46 && ny < 0.63) {
    return "forearms";
  }

  // Upper arms: Biceps (anterior) & Triceps (posterior)
  if (absX > 0.36 && ny >= 0.63 && ny < 0.77) {
    return nz >= 0 ? "biceps" : "triceps";
  }

  // Shoulders (deltoids: upper-outer torso/arm cap)
  if (absX > 0.26 && ny >= 0.72 && ny <= 0.83) {
    return "shoulders";
  }

  // Torso: Abs (lower anterior), Chest (upper anterior), Back (posterior)
  if (absX <= 0.36) {
    if (ny >= 0.56 && ny < 0.69) {
      return nz >= 0 ? "abs" : "back";
    }
    if (ny >= 0.69 && ny <= 0.83) {
      return nz >= 0 ? "chest" : "back";
    }
  }

  return null;
}
