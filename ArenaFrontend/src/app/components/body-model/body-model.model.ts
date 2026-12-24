/**
 * Pure domain types and metric->influence mapping for the body model, kept
 * separate from body-model.component.ts (which holds the Three.js scene/
 * deformation code - heavily hand-tuned and unverifiable without a browser,
 * so it isn't split further here).
 */

/**
 * Normalized morph influences (each 0..1, except height which is a scale
 * factor around 1.0). These are the contract between the metric mapping and
 * both the procedural placeholder and the real GLB morph targets.
 */
export interface BodyInfluences {
  /** Overall body mass (driven by BMI). */
  mass: number;
  /** Body-fat softness. */
  bodyFat: number;
  /** Muscularity. */
  muscle: number;
  /** Uniform scale factor for stature. */
  height: number;
}

const REFERENCE_HEIGHT_CM = 170;

/** Clamp a value into [0, 1] after min–max normalization. */
export function normalize(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

export function bmiFrom(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const h = heightCm / 100;
  return weightKg / (h * h);
}

/** Maps raw member metrics to normalized body influences. Pure + testable. */
export function metricsToInfluences(
  weightKg: number | null | undefined,
  bodyFat: number | null | undefined,
  muscleMassKg: number | null | undefined,
  heightCm: number | null | undefined,
): BodyInfluences {
  const bmi = bmiFrom(weightKg, heightCm);
  const hM = heightCm && heightCm > 0 ? heightCm / 100 : null;

  // Overall size from BMI ~18.5 (lean) .. 35 (obese) -> 0..1. Because BMI is
  // weight / height², this is monotonic in weight at a given height: a heavier
  // member is always at least as large as a lighter one.
  const mass = bmi != null ? normalize(bmi, 18.5, 35) : 0.35;

  // Fat amount uses the FAT-MASS INDEX (fat kg / height m²), not raw body-fat %,
  // so it accounts for weight AND height — the same % on a heavier or shorter
  // member is more actual fat and reads fuller. Falls back to % when height is
  // unknown, or to a BMI estimate when there's no body-fat reading at all, so
  // older logs still animate. FMI ~2 (very lean) .. 13 (high) for either sex.
  let fat: number;
  if (bodyFat != null && weightKg && hM) {
    const fatMassKg = weightKg * (bodyFat / 100);
    fat = normalize(fatMassKg / (hM * hM), 2, 13);
  } else if (bodyFat != null) {
    fat = normalize(bodyFat, 8, 35);
  } else {
    fat = mass * 0.6;
  }

  // Muscularity uses the SKELETAL-MUSCLE INDEX (muscle kg / height m²) so a given
  // muscle mass reads stronger on a shorter frame and leaner on a taller one.
  // SMI ~5 (low) .. 13 (very muscular).
  let muscle: number;
  if (muscleMassKg != null && hM) {
    muscle = normalize(muscleMassKg / (hM * hM), 5, 13);
  } else if (muscleMassKg != null) {
    muscle = normalize(muscleMassKg, 25, 50);
  } else {
    muscle = 0.4;
  }

  // Stature: gentle scale so proportions stay believable.
  const heightScale = heightCm
    ? Math.min(1.08, Math.max(0.92, heightCm / REFERENCE_HEIGHT_CM))
    : 1;
  return { mass, bodyFat: fat, muscle, height: heightScale };
}

/** "Female" | "F" | "female" -> 'female', everything else -> 'male'. */
export function normalizeGender(gender: string | null | undefined): 'male' | 'female' {
  return (gender ?? '').trim().toLowerCase().startsWith('f') ? 'female' : 'male';
}

export const MORPH_NAMES: Record<keyof Omit<BodyInfluences, 'height'>, string> = {
  mass: 'bodyMass',
  bodyFat: 'bodyFat',
  muscle: 'muscle',
};

export type BodyShape =
  | 'hourglass' | 'pear' | 'apple' | 'rectangle' | 'invertedTriangle' | 'diamond' | 'trapezoid' | 'triangle';

/**
 * Per-region fat weights for each body shape (from the male/female body-type
 * chart). Each value scales how much that region inflates; `waist` may be
 * negative to cinch the waist. Regions are applied along surface normals, so
 * `belly`/`bust` grow forward, `glutesBack` grows backward, `hips`/`thighs`/
 * `shoulders` grow sideways.
 */
export interface ShapePreset {
  shoulders: number;
  bust: number;
  waist: number;
  belly: number;
  hips: number;
  thighs: number;
  glutesBack: number;
}

export const SHAPE_PRESETS: Record<BodyShape, ShapePreset> = {
  hourglass:        { shoulders: 0.10, bust: 0.32, waist: -0.28, belly: 0.03, hips: 0.42, thighs: 0.24, glutesBack: 0.36 },
  pear:             { shoulders: 0.0,  bust: 0.14, waist: 0.0,   belly: 0.05, hips: 0.5,  thighs: 0.34, glutesBack: 0.42 },
  apple:            { shoulders: 0.14, bust: 0.16, waist: 0.34,  belly: 0.58, hips: 0.2,  thighs: 0.07, glutesBack: 0.05 },
  rectangle:        { shoulders: 0.24, bust: 0.2,  waist: 0.24,  belly: 0.26, hips: 0.28, thighs: 0.2,  glutesBack: 0.15 },
  invertedTriangle: { shoulders: 0.55, bust: 0.34, waist: 0.06,  belly: 0.07, hips: 0.04, thighs: 0.04, glutesBack: 0.0 },
  diamond:          { shoulders: 0.1,  bust: 0.12, waist: 0.3,   belly: 0.42, hips: 0.44, thighs: 0.26, glutesBack: 0.2 },
  trapezoid:        { shoulders: 0.5,  bust: 0.3,  waist: 0.12,  belly: 0.12, hips: 0.12, thighs: 0.1,  glutesBack: 0.05 },
  triangle:         { shoulders: 0.07, bust: 0.12, waist: 0.24,  belly: 0.26, hips: 0.46, thighs: 0.28, glutesBack: 0.22 },
};

/** Shapes offered per gender (matching the body-type chart). First = default. */
export const SHAPES_BY_GENDER: Record<'male' | 'female', BodyShape[]> = {
  female: ['hourglass', 'pear', 'apple', 'rectangle', 'invertedTriangle', 'diamond'],
  male: ['trapezoid', 'invertedTriangle', 'rectangle', 'apple', 'triangle'],
};

export const BODY_SHAPE_STORAGE_KEY = 'arena.bodyShape';
