export type MuscleGroupId =
  | "chest"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "back"
  | "core"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "lower_leg"
  | "adductors";

export type MuscleRegion = "Upper Body" | "Core" | "Lower Body";

export type AnatomicalLayer = "superficial" | "deep";

export type ExerciseDifficulty = "Beginner" | "Intermediate" | "Advanced";

export interface MuscleSubdivision {
  /** Stable unique ID (e.g. "deltoid_anterior") */
  id: string;
  /** Display name */
  name: string;
  /** Parent group ID */
  groupId: MuscleGroupId;
  /** Layer classification */
  layer: AnatomicalLayer;
  /** Anatomical description & function */
  description: string;
  /** Exact substrings/names matching ecorche.meshopt.glb userData.name */
  meshPatterns: string[];
  /** Foundational Model of Anatomy ID (when present) */
  fma?: string;
}

export interface AnatomicalGroup {
  id: MuscleGroupId;
  name: string;
  region: MuscleRegion;
  subdivisions: MuscleSubdivision[];
}

export interface Exercise {
  id: string;
  name: string;
  primarySubdivisions: string[];
  secondarySubdivisions: string[];
  primaryGroups: MuscleGroupId[];
  secondaryGroups: MuscleGroupId[];
  difficulty: ExerciseDifficulty;
  equipment: string;
  instructions: string[];
}

/** Legacy compatibility type for existing layout files */
export interface MuscleGroup {
  id: string;
  name: string;
  region: MuscleRegion;
  description: string;
  exercises: string[];
}
