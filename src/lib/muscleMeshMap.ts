/**
 * Maps anatomical mesh names from a segmented GLB model to canonical muscle group IDs.
 * Supports left/right suffixes (_L, _R, .L, .R, _left, _right) and muscle head subdivisions.
 */
const MESH_NAME_PATTERNS: Array<{ pattern: RegExp; muscleId: string }> = [
  { pattern: /pectoral|chest|pec_/i, muscleId: "chest" },
  { pattern: /latissimus|trapezius|rhomboid|teres|erector|back/i, muscleId: "back" },
  { pattern: /deltoid|shoulder/i, muscleId: "shoulders" },
  { pattern: /bicep|brachialis/i, muscleId: "biceps" },
  { pattern: /tricep/i, muscleId: "triceps" },
  { pattern: /forearm|brachioradialis|flexor|extensor/i, muscleId: "forearms" },
  { pattern: /rectus_abdominis|oblique|abs|core/i, muscleId: "abs" },
  { pattern: /quad|rectus_femoris|vastus/i, muscleId: "quads" },
  { pattern: /hamstring|biceps_femoris|semitendinosus|semimembranosus/i, muscleId: "hamstrings" },
  { pattern: /glute/i, muscleId: "glutes" },
  { pattern: /calf|calves|gastrocnemius|soleus|tibialis/i, muscleId: "calves" },
];

export function mapMeshNameToMuscleId(meshName: string): string | null {
  if (!meshName || meshName.toLowerCase() === "model") {
    return null;
  }

  for (const { pattern, muscleId } of MESH_NAME_PATTERNS) {
    if (pattern.test(meshName)) {
      return muscleId;
    }
  }

  return null;
}
