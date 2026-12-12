import { MuscleGroup } from "@/types/muscle";

export const MUSCLE_GROUPS: MuscleGroup[] = [
  {
    id: "chest",
    name: "Chest",
    region: "Upper Body",
    description:
      "Pectoralis major and minor; drives horizontal pressing, shoulder adduction, and arm flexion.",
    exercises: [
      "Barbell Bench Press",
      "Incline Dumbbell Press",
      "Cable Chest Fly",
      "Weighted Dips",
    ],
  },
  {
    id: "back",
    name: "Back",
    region: "Upper Body",
    description:
      "Latissimus dorsi, rhomboids, and trapezius; responsible for vertical and horizontal pulling and scapular stability.",
    exercises: [
      "Pull-Ups",
      "Barbell Bent-Over Row",
      "Lat Pulldown",
      "Seated Cable Row",
    ],
  },
  {
    id: "shoulders",
    name: "Shoulders",
    region: "Upper Body",
    description:
      "Anterior, lateral, and posterior deltoids; stabilizes the glenohumeral joint and powers overhead pressing.",
    exercises: [
      "Overhead Barbell Press",
      "Dumbbell Lateral Raise",
      "Face Pulls",
      "Arnold Press",
    ],
  },
  {
    id: "biceps",
    name: "Biceps",
    region: "Upper Body",
    description:
      "Biceps brachii and brachialis; primary elbow flexors and forearm supinators.",
    exercises: [
      "Barbell Curl",
      "Incline Dumbbell Curl",
      "Hammer Curl",
      "Preacher Curl",
    ],
  },
  {
    id: "triceps",
    name: "Triceps",
    region: "Upper Body",
    description:
      "Long, lateral, and medial heads of the triceps brachii; extends the elbow and locks out pressing movements.",
    exercises: [
      "Close-Grip Bench Press",
      "Cable Triceps Pushdown",
      "Overhead Triceps Extension",
      "Skull Crushers",
    ],
  },
  {
    id: "forearms",
    name: "Forearms",
    region: "Upper Body",
    description:
      "Wrist flexors, extensors, and brachioradialis; governs grip strength and wrist stability.",
    exercises: [
      "Wrist Curl",
      "Reverse Barbell Curl",
      "Farmer's Carry",
      "Dead Hang",
    ],
  },
  {
    id: "abs",
    name: "Abs",
    region: "Core",
    description:
      "Rectus abdominis and obliques; braces the spine, flexes the trunk, and transfers force between upper and lower body.",
    exercises: [
      "Hanging Leg Raise",
      "Cable Crunch",
      "Ab Wheel Rollout",
      "Pallof Press",
    ],
  },
  {
    id: "quads",
    name: "Quads",
    region: "Lower Body",
    description:
      "Quadriceps femoris; extends the knee and stabilizes the patella during squatting and lunging.",
    exercises: [
      "Barbell Back Squat",
      "Leg Press",
      "Bulgarian Split Squat",
      "Leg Extension",
    ],
  },
  {
    id: "hamstrings",
    name: "Hamstrings",
    region: "Lower Body",
    description:
      "Biceps femoris, semitendinosus, and semimembranosus; drives hip extension and knee flexion.",
    exercises: [
      "Romanian Deadlift",
      "Lying Leg Curl",
      "Seated Leg Curl",
      "Good Mornings",
    ],
  },
  {
    id: "glutes",
    name: "Glutes",
    region: "Lower Body",
    description:
      "Gluteus maximus, medius, and minimus; primary hip extensors and pelvic stabilizers.",
    exercises: [
      "Barbell Hip Thrust",
      "Romanian Deadlift",
      "Walking Lunges",
      "Cable Kickbacks",
    ],
  },
  {
    id: "calves",
    name: "Calves",
    region: "Lower Body",
    description:
      "Gastrocnemius and soleus; plantarflexes the ankle and absorbs impact during locomotion.",
    exercises: [
      "Standing Calf Raise",
      "Seated Calf Raise",
      "Single-Leg Calf Raise",
      "Donkey Calf Raise",
    ],
  },
];
