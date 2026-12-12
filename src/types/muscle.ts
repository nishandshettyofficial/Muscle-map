export type MuscleRegion = "Upper Body" | "Core" | "Lower Body";

export interface MuscleGroup {
  id: string;
  name: string;
  region: MuscleRegion;
  description: string;
  exercises: string[];
}
