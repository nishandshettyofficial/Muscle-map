import { AnatomicalGroup, MuscleSubdivision } from "@/types/muscle";

/**
 * Machine-readable anatomical manifest mapped to verified mesh names
 * in public/models/ecorche.meshopt.glb (BodyParts3D + Z-Anatomy, CC BY-SA 4.0).
 * Every subdivision maps to exact named left/right meshes with zero overlap.
 */
export const ANATOMY_MANIFEST: AnatomicalGroup[] = [
  {
    id: "chest",
    name: "Chest",
    region: "Upper Body",
    subdivisions: [
      {
        id: "pec_major_clavicular",
        name: "Pectoralis Major (Clavicular / Upper)",
        groupId: "chest",
        layer: "superficial",
        description:
          "Upper clavicular fibers of the pectoralis major. Drives shoulder flexion and upper-chest horizontal adduction.",
        meshPatterns: ["Clavicular part of left pectoralis major", "Clavicular part of right pectoralis major"],
        fma: "FMA34691",
      },
      {
        id: "pec_major_sternocostal",
        name: "Pectoralis Major (Sternocostal / Mid)",
        groupId: "chest",
        layer: "superficial",
        description:
          "Primary middle fibers of the pectoralis major responsible for horizontal pressing and arm adduction.",
        meshPatterns: ["Sternocostal part of left pectoralis major", "Sternocostal part of right pectoralis major"],
        fma: "FMA79980",
      },
      {
        id: "pec_major_abdominal",
        name: "Pectoralis Major (Abdominal / Lower)",
        groupId: "chest",
        layer: "superficial",
        description:
          "Lower costal fibers of the pectoralis major. Active during decline pressing and dips.",
        meshPatterns: ["Abdominal part of left pectoralis major", "Abdominal part of right pectoralis major"],
        fma: "FMA45875",
      },
      {
        id: "pec_minor",
        name: "Pectoralis Minor (Deep)",
        groupId: "chest",
        layer: "deep",
        description:
          "Deep anterior chest stabilizer that protracts and depresses the scapula. Located beneath pectoralis major.",
        meshPatterns: ["Left pectoralis minor", "Right pectoralis minor"],
        fma: "FMA13376",
      },
    ],
  },
  {
    id: "shoulders",
    name: "Shoulders",
    region: "Upper Body",
    subdivisions: [
      {
        id: "deltoid_anterior",
        name: "Anterior Deltoid",
        groupId: "shoulders",
        layer: "superficial",
        description:
          "Clavicular head of the deltoid. Powers shoulder flexion and assists in overhead and horizontal pressing.",
        meshPatterns: ["Clavicular part of left deltoid", "Clavicular part of right deltoid"],
        fma: "FMA34681",
      },
      {
        id: "deltoid_lateral",
        name: "Lateral Deltoid",
        groupId: "shoulders",
        layer: "superficial",
        description:
          "Acromial head of the deltoid. Primary mover for shoulder abduction and visual shoulder width.",
        meshPatterns: ["Acromial part of left deltoid", "Acromial part of right deltoid"],
        fma: "FMA34683",
      },
      {
        id: "deltoid_posterior",
        name: "Posterior Deltoid",
        groupId: "shoulders",
        layer: "superficial",
        description:
          "Spinal head of the deltoid. Drives horizontal abduction, external rotation, and shoulder extension.",
        meshPatterns: ["Spinal part of left deltoid", "Spinal part of right deltoid"],
        fma: "FMA34685",
      },
    ],
  },
  {
    id: "biceps",
    name: "Biceps",
    region: "Upper Body",
    subdivisions: [
      {
        id: "biceps_long_head",
        name: "Biceps Brachii (Long Head)",
        groupId: "biceps",
        layer: "superficial",
        description:
          "Outer head contributing to biceps peak. Assists shoulder flexion and flexes/supinates the forearm.",
        meshPatterns: ["Long head of left biceps brachii", "Long head of right biceps brachii"],
        fma: "FMA37687",
      },
      {
        id: "biceps_short_head",
        name: "Biceps Brachii (Short Head)",
        groupId: "biceps",
        layer: "superficial",
        description:
          "Inner head contributing to biceps width and thickness. Primary elbow flexor and supinator.",
        meshPatterns: ["Short head of left biceps brachii", "Short head of right biceps brachii"],
        fma: "FMA37685",
      },
      {
        id: "brachialis",
        name: "Brachialis",
        groupId: "biceps",
        layer: "superficial",
        description:
          "Pure elbow flexor lying beneath the distal biceps. Adds upper-arm thickness across all grip orientations.",
        meshPatterns: ["Left brachialis", "Right brachialis"],
        fma: "FMA37669",
      },
    ],
  },
  {
    id: "triceps",
    name: "Triceps",
    region: "Upper Body",
    subdivisions: [
      {
        id: "triceps_long_head",
        name: "Triceps Brachii (Long Head)",
        groupId: "triceps",
        layer: "superficial",
        description:
          "Largest head of the triceps. Crosses both the shoulder and elbow joints; maximally stretched overhead.",
        meshPatterns: ["Long head of left triceps brachii", "Long head of right triceps brachii"],
        fma: "FMA37700",
      },
      {
        id: "triceps_lateral_head",
        name: "Triceps Brachii (Lateral Head)",
        groupId: "triceps",
        layer: "superficial",
        description:
          "Outer horseshoe head driving elbow extension and lockout strength in pressing movements.",
        meshPatterns: ["Lateral head of left triceps brachii", "Lateral head of right triceps brachii"],
        fma: "FMA37698",
      },
      {
        id: "triceps_medial_head",
        name: "Triceps Brachii (Medial Head)",
        groupId: "triceps",
        layer: "superficial",
        description:
          "Deep/lower head active across all angles of elbow extension.",
        meshPatterns: ["Medial head of left triceps brachii", "Medial head of right triceps brachii"],
        fma: "FMA37696",
      },
    ],
  },
  {
    id: "forearms",
    name: "Forearms",
    region: "Upper Body",
    subdivisions: [
      {
        id: "brachioradialis",
        name: "Brachioradialis",
        groupId: "forearms",
        layer: "superficial",
        description:
          "Major elbow flexor in neutral/pronated grips; forms the prominent outer contour of the upper forearm.",
        meshPatterns: ["Left brachioradialis", "Right brachioradialis"],
        fma: "FMA38487",
      },
      {
        id: "forearm_flexors",
        name: "Forearm Flexor Group",
        groupId: "forearms",
        layer: "superficial",
        description:
          "Anterior forearm compartment (flexor carpi ulnaris/radialis, digitorum, palmaris longus) controlling wrist flexion and grip.",
        meshPatterns: [
          "Humeral head of left flexor carpi ulnaris",
          "Humeral head of right flexor carpi ulnaris",
          "Left flexor carpi radialis",
          "Right flexor carpi radialis",
          "Left palmaris longus",
          "Right palmaris longus",
          "Left flexor digitorum superficialis",
          "Right flexor digitorum superficialis",
        ],
      },
      {
        id: "forearm_extensors",
        name: "Forearm Extensor Group",
        groupId: "forearms",
        layer: "superficial",
        description:
          "Posterior forearm compartment (extensor carpi radialis longus/brevis, ulnaris, digitorum) extending the wrist and fingers.",
        meshPatterns: [
          "Left extensor carpi radialis longus",
          "Right extensor carpi radialis longus",
          "Left extensor carpi radialis brevis",
          "Right extensor carpi radialis brevis",
          "Left extensor carpi ulnaris",
          "Right extensor carpi ulnaris",
          "Left extensor digitorum",
          "Right extensor digitorum",
        ],
      },
    ],
  },
  {
    id: "back",
    name: "Back",
    region: "Upper Body",
    subdivisions: [
      {
        id: "trapezius_upper",
        name: "Upper Trapezius (Descending)",
        groupId: "back",
        layer: "superficial",
        description:
          "Elevates and upwardly rotates the scapula. Primary target for shrugs and heavy carries.",
        meshPatterns: ["Descending part of left trapezius", "Descending part of right trapezius"],
        fma: "FMA33587",
      },
      {
        id: "trapezius_middle",
        name: "Middle Trapezius (Transverse)",
        groupId: "back",
        layer: "superficial",
        description:
          "Retracts the scapulae together during horizontal rows and rear-delt pulls.",
        meshPatterns: ["Transverse part of left trapezius", "Transverse part of right trapezius"],
        fma: "FMA33585",
      },
      {
        id: "trapezius_lower",
        name: "Lower Trapezius (Ascending)",
        groupId: "back",
        layer: "superficial",
        description:
          "Depresses and stabilizes the scapula during overhead and pulling mechanics.",
        meshPatterns: ["Ascending part of left trapezius", "Ascending part of right trapezius"],
        fma: "FMA33583",
      },
      {
        id: "latissimus_dorsi",
        name: "Latissimus Dorsi",
        groupId: "back",
        layer: "superficial",
        description:
          "Broad V-taper muscle driving shoulder adduction and extension in pull-ups, pulldowns, and rows.",
        meshPatterns: ["Left latissimus dorsi", "Right latissimus dorsi"],
      },
      {
        id: "rhomboids",
        name: "Rhomboid Major & Minor (Deep)",
        groupId: "back",
        layer: "deep",
        description:
          "Deep scapular retractors lying beneath the middle trapezius.",
        meshPatterns: [
          "Left rhomboid major",
          "Right rhomboid major",
          "Left rhomboid minor",
          "Right rhomboid minor",
        ],
        fma: "FMA13382",
      },
      {
        id: "teres_major_minor",
        name: "Teres Major & Minor",
        groupId: "back",
        layer: "superficial",
        description:
          "Upper-outer back muscles assisting shoulder extension, adduction (major), and external rotation (minor).",
        meshPatterns: [
          "Left teres major",
          "Right teres major",
          "Left teres minor",
          "Right teres minor",
        ],
        fma: "FMA32552",
      },
      {
        id: "erector_spinae",
        name: "Erector Spinae",
        groupId: "back",
        layer: "superficial",
        description:
          "Paraspinal columns (iliocostalis, longissimus, spinalis) extending and stabilizing the vertebral column.",
        meshPatterns: [
          "Left iliocostalis lumborum",
          "Right iliocostalis lumborum",
          "Left iliocostalis thoracis",
          "Right iliocostalis thoracis",
          "Left longissimus thoracis",
          "Right longissimus thoracis",
          "Left spinalis thoracis",
          "Right spinalis thoracis",
        ],
      },
    ],
  },
  {
    id: "core",
    name: "Core",
    region: "Core",
    subdivisions: [
      {
        id: "rectus_abdominis",
        name: "Rectus Abdominis",
        groupId: "core",
        layer: "superficial",
        description:
          "Paired anterior abdominal wall muscle responsible for trunk flexion and anti-extension bracing.",
        meshPatterns: ["Left rectus abdominis", "Right rectus abdominis"],
      },
      {
        id: "external_oblique",
        name: "External Obliques",
        groupId: "core",
        layer: "superficial",
        description:
          "Superficial lateral core muscles driving trunk rotation, lateral flexion, and bracing.",
        meshPatterns: ["Left external oblique", "Right external oblique"],
        fma: "FMA13337",
      },
      {
        id: "internal_oblique",
        name: "Internal Obliques (Deep)",
        groupId: "core",
        layer: "deep",
        description:
          "Deep rotational core stabilizers sitting beneath the external obliques.",
        meshPatterns: ["Left internal oblique", "Right internal oblique"],
      },
      {
        id: "transversus_abdominis",
        name: "Transversus Abdominis (Deep)",
        groupId: "core",
        layer: "deep",
        description:
          "Deepest abdominal wall stabilizer providing intra-abdominal pressure during heavy lifts.",
        meshPatterns: ["Left transversus abdominis", "Right transversus abdominis"],
      },
    ],
  },
  {
    id: "quads",
    name: "Quadriceps",
    region: "Lower Body",
    subdivisions: [
      {
        id: "rectus_femoris",
        name: "Rectus Femoris",
        groupId: "quads",
        layer: "superficial",
        description:
          "Central biarticular quad head crossing both the hip and knee joints.",
        meshPatterns: ["Left rectus femoris", "Right rectus femoris"],
        fma: "FMA38929",
      },
      {
        id: "vastus_lateralis",
        name: "Vastus Lateralis",
        groupId: "quads",
        layer: "superficial",
        description:
          "Largest outer quad head creating the lateral thigh sweep and powering knee extension.",
        meshPatterns: ["Left vastus lateralis", "Right vastus lateralis"],
        fma: "FMA38931",
      },
      {
        id: "vastus_medialis",
        name: "Vastus Medialis",
        groupId: "quads",
        layer: "superficial",
        description:
          "Inner teardrop quad head stabilizing the patella and completing knee extension.",
        meshPatterns: ["Left vastus medialis", "Right vastus medialis"],
        fma: "FMA38933",
      },
      {
        id: "vastus_intermedius",
        name: "Vastus Intermedius (Deep)",
        groupId: "quads",
        layer: "deep",
        description:
          "Deep central quad head lying directly beneath the rectus femoris.",
        meshPatterns: ["Left vastus intermedius", "Right vastus intermedius"],
        fma: "FMA38935",
      },
    ],
  },
  {
    id: "hamstrings",
    name: "Hamstrings",
    region: "Lower Body",
    subdivisions: [
      {
        id: "biceps_femoris",
        name: "Biceps Femoris",
        groupId: "hamstrings",
        layer: "superficial",
        description:
          "Outer hamstring (long & short heads) driving knee flexion and hip extension (long head).",
        meshPatterns: [
          "Long head of left biceps femoris",
          "Long head of right biceps femoris",
          "Short head of left biceps femoris",
          "Short head of right biceps femoris",
        ],
        fma: "FMA45889",
      },
      {
        id: "semitendinosus",
        name: "Semitendinosus",
        groupId: "hamstrings",
        layer: "superficial",
        description:
          "Superficial medial hamstring spanning the posterior thigh.",
        meshPatterns: ["Left semitendinosus", "Right semitendinosus"],
        fma: "FMA22359",
      },
      {
        id: "semimembranosus",
        name: "Semimembranosus",
        groupId: "hamstrings",
        layer: "superficial",
        description:
          "Broad medial posterior thigh muscle assisting hip extension and knee flexion.",
        meshPatterns: ["Left semimembranosus", "Right semimembranosus"],
        fma: "FMA22449",
      },
    ],
  },
  {
    id: "glutes",
    name: "Glutes",
    region: "Lower Body",
    subdivisions: [
      {
        id: "gluteus_maximus",
        name: "Gluteus Maximus",
        groupId: "glutes",
        layer: "superficial",
        description:
          "Largest gluteal muscle; primary hip extensor in squats, hip thrusts, and deadlifts.",
        meshPatterns: ["Left gluteus maximus", "Right gluteus maximus"],
        fma: "FMA22329",
      },
      {
        id: "gluteus_medius",
        name: "Gluteus Medius",
        groupId: "glutes",
        layer: "superficial",
        description:
          "Upper-outer hip abductor and frontal-plane pelvic stabilizer.",
        meshPatterns: ["Left gluteus medius", "Right gluteus medius"],
        fma: "FMA22331",
      },
      {
        id: "gluteus_minimus",
        name: "Gluteus Minimus (Deep)",
        groupId: "glutes",
        layer: "deep",
        description:
          "Deep hip abductor and internal rotator beneath the gluteus medius.",
        meshPatterns: ["Left gluteus minimus", "Right gluteus minimus"],
        fma: "FMA22333",
      },
    ],
  },
  {
    id: "calves",
    name: "Calves",
    region: "Lower Body",
    subdivisions: [
      {
        id: "gastrocnemius_medial",
        name: "Gastrocnemius (Medial Head)",
        groupId: "calves",
        layer: "superficial",
        description:
          "Inner superficial calf head; maximally loaded during straight-knee plantarflexion.",
        meshPatterns: ["Medial head of left gastrocnemius", "Medial head of right gastrocnemius"],
        fma: "FMA45958",
      },
      {
        id: "gastrocnemius_lateral",
        name: "Gastrocnemius (Lateral Head)",
        groupId: "calves",
        layer: "superficial",
        description:
          "Outer superficial calf head complementing ankle plantarflexion.",
        meshPatterns: ["Lateral head of left gastrocnemius", "Lateral head of right gastrocnemius"],
        fma: "FMA45961",
      },
      {
        id: "soleus",
        name: "Soleus",
        groupId: "calves",
        layer: "superficial",
        description:
          "Deep single-joint calf muscle dominant in bent-knee seated calf raises.",
        meshPatterns: ["Left soleus", "Right soleus"],
        fma: "FMA22559",
      },
    ],
  },
  {
    id: "lower_leg",
    name: "Lower Leg (Anterior)",
    region: "Lower Body",
    subdivisions: [
      {
        id: "tibialis_anterior",
        name: "Tibialis Anterior",
        groupId: "lower_leg",
        layer: "superficial",
        description:
          "Anterior shin muscle responsible for ankle dorsiflexion and gait deceleration.",
        meshPatterns: ["Left tibialis anterior", "Right tibialis anterior"],
        fma: "FMA22545",
      },
    ],
  },
  {
    id: "adductors",
    name: "Adductors (Inner Thigh)",
    region: "Lower Body",
    subdivisions: [
      {
        id: "adductor_group",
        name: "Adductor Group (Longus, Magnus, Brevis)",
        groupId: "adductors",
        layer: "superficial",
        description:
          "Medial thigh muscles driving hip adduction and stabilizing squat depth.",
        meshPatterns: [
          "Left adductor longus",
          "Right adductor longus",
          "Left adductor magnus",
          "Right adductor magnus",
          "Left adductor brevis",
          "Right adductor brevis",
        ],
        fma: "FMA22457",
      },
    ],
  },
];

export const ALL_SUBDIVISIONS: MuscleSubdivision[] = ANATOMY_MANIFEST.flatMap(
  (g) => g.subdivisions
);

export function findSubdivisionById(id: string | null): MuscleSubdivision | null {
  if (!id) return null;
  return ALL_SUBDIVISIONS.find((s) => s.id === id) ?? null;
}

export function findSubdivisionByMeshName(
  meshName: string
): MuscleSubdivision | null {
  if (!meshName) return null;
  const lower = meshName.toLowerCase();
  for (const sub of ALL_SUBDIVISIONS) {
    if (sub.meshPatterns.some((p) => lower === p.toLowerCase())) {
      return sub;
    }
  }
  return null;
}
