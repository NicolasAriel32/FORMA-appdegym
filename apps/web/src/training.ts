// Datos de entrenamiento del teléfono que alimentan la sobrecarga progresiva:
// el equipo del gimnasio, cómo se carga cada ejercicio y el rango de repeticiones de cada plan.
import type { EquipmentKind, ExerciseSessionLog, GymEquipment, RepTarget, SetUnit } from "../../../packages/domain/src/overload.js";
import { maxAmountFor, normalizeWeights } from "../../../packages/domain/src/overload.js";
import type { WorkoutSession } from "../../../packages/domain/src/workout.js";
import type { Goal } from "./firstPlan.js";

export const gymKey = "forma.gym.v1";

/** El gimnasio de Nicolás: mancuernas y discos que hay de verdad. Se puede cambiar desde Perfil. */
export const defaultGym: GymEquipment = {
  dumbbellsKg: [2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 36, 40],
  platesKg: [2.5, 5, 10, 15, 20],
  machinePlateKg: 3.5,
};

export function readGym(storage: Pick<Storage, "getItem"> = localStorage): GymEquipment {
  try {
    const value = JSON.parse(storage.getItem(gymKey) ?? "null") as Partial<GymEquipment> | null;
    if (value === null || typeof value !== "object") return defaultGym;
    const dumbbellsKg = Array.isArray(value.dumbbellsKg) ? normalizeWeights(value.dumbbellsKg.filter((item): item is number => typeof item === "number")) : [];
    const platesKg = Array.isArray(value.platesKg) ? normalizeWeights(value.platesKg.filter((item): item is number => typeof item === "number")) : [];
    const machinePlateKg = typeof value.machinePlateKg === "number" && value.machinePlateKg > 0 && value.machinePlateKg <= 50 ? value.machinePlateKg : defaultGym.machinePlateKg;
    return {
      dumbbellsKg: dumbbellsKg.length > 0 ? dumbbellsKg : defaultGym.dumbbellsKg,
      platesKg: platesKg.length > 0 ? platesKg : defaultGym.platesKg,
      machinePlateKg,
    };
  } catch {
    return defaultGym;
  }
}

export function saveGym(gym: GymEquipment, storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(gymKey, JSON.stringify(gym));
}

/** "2,5 / 5 / 7,5" → [2.5, 5, 7.5]. Acepta coma decimal, barras, espacios o punto y coma. */
export function parseWeightList(text: string): number[] {
  // "2,5" es decimal; "2,5, 5" o "2,5 / 5" separan pesos.
  const tokens = text.toLocaleLowerCase("es").replace(/kg/g, " ").split(/[/;|\n]|,\s+|\s+/u)
    .map((token) => token.trim().replace(/,$/u, "").replace(",", "."))
    .filter((token) => token.length > 0);
  return normalizeWeights(tokens.map(Number));
}

export function formatWeightList(values: ReadonlyArray<number>): string {
  return values.map((value) => value.toLocaleString("es-AR", { maximumFractionDigits: 2 })).join(" / ");
}

const equipmentById: Record<string, EquipmentKind> = {
  "demo-squat": "barbell", "demo-bench": "barbell", "demo-row": "barbell", "demo-rdl": "barbell", "demo-deadlift": "barbell",
  "demo-ohp": "barbell", "demo-hipthrust": "barbell", "demo-bbcurl": "barbell", "demo-skull": "barbell",
  "demo-legpress": "plates",
  "demo-hammer": "dumbbell", "demo-dbcurl": "dumbbell", "demo-lateral": "dumbbell", "demo-incline": "dumbbell",
  "demo-dbrow": "dumbbell", "demo-lunge": "dumbbell", "demo-bulgarian": "dumbbell", "demo-dblsquat": "dumbbell",
  "demo-farmer": "dumbbell",
  "demo-facepull": "machine", "demo-cablerow": "machine", "demo-legcurl": "machine", "demo-legext": "machine",
  "demo-pushdown": "machine", "demo-pecdeck": "machine", "demo-pulldown": "machine",
  "demo-pullup": "bodyweight", "demo-sissy": "bodyweight",
};

/** Cómo se carga un ejercicio. Para el catálogo online se deduce del equipo y del nombre. */
export function equipmentFor(exercise: { id: string; name?: string; equipment?: string }): EquipmentKind {
  const known = equipmentById[exercise.id];
  if (known !== undefined) return known;
  const text = `${exercise.equipment ?? ""} ${exercise.name ?? ""}`.toLocaleLowerCase("es");
  if (/mancuerna/.test(text)) return "dumbbell";
  if (/dominada|fondos|peso corporal|sissy|flexiones/.test(text)) return "bodyweight";
  if (/prensa|hack/.test(text)) return "plates";
  if (/polea|m[aá]quina|jal[oó]n|pec ?deck|contractora/.test(text)) return "machine";
  return "barbell";
}

export const equipmentLabel: Record<EquipmentKind, string> = {
  barbell: "Barra y discos",
  plates: "Máquina de discos",
  dumbbell: "Mancuernas",
  machine: "Máquina o polea",
  bodyweight: "Peso corporal",
};

/**
 * En qué se mide cada serie. Los acarreos (caminata de granjero) van en metros; el resto, en
 * repeticiones. Los metros se guardan en el mismo campo `repetitions` de la serie.
 */
export function setUnitFor(exercise: { id: string; name?: string | undefined }): SetUnit {
  if (exercise.id === "demo-farmer") return "meters";
  return /granjero|farmer'?s? (?:walk|carry)/i.test(exercise.name ?? "") ? "meters" : "reps";
}

/** "reps" o "m" para las etiquetas cortas. */
export function unitShort(unit: SetUnit): string {
  return unit === "meters" ? "m" : "reps";
}

/** Rango por defecto de los acarreos: 3 tramos de 20 a 40 metros. */
export const distanceTarget: RepTarget = { sets: 3, repMin: 20, repMax: 40 };

/** Kilos movidos en una serie para el volumen. Las series en metros no suman: kg × metros no son kilos levantados. */
export function setVolumeKg(set: { exerciseId?: string | undefined; loadKg: number; repetitions: number }): number {
  if (set.exerciseId !== undefined && setUnitFor({ id: set.exerciseId }) === "meters") return 0;
  return set.loadKg * set.repetitions;
}

/** Básicos multiarticulares: los únicos que van a rangos bajos cuando el objetivo es fuerza. */
const compoundIds = new Set(["demo-squat", "demo-bench", "demo-row", "demo-rdl", "demo-deadlift", "demo-ohp", "demo-hipthrust", "demo-legpress", "demo-pullup", "demo-pulldown", "demo-incline", "demo-dbrow", "demo-cablerow", "demo-lunge", "demo-bulgarian", "demo-dblsquat"]);

/**
 * Rango por defecto según el objetivo elegido en las 3 preguntas iniciales.
 * Con objetivo fuerza, los ejercicios de aislamiento (vuelos, curls, poleas) quedan en 8–12:
 * a 4–6 repeticiones son incómodos y riesgosos para articulaciones chicas.
 */
export function defaultTargetFor(goal: Goal | null, exerciseId?: string): RepTarget {
  if (exerciseId !== undefined && setUnitFor({ id: exerciseId }) === "meters") return { ...distanceTarget };
  if (goal === "strength") return exerciseId === undefined || compoundIds.has(exerciseId) ? { sets: 4, repMin: 4, repMax: 6 } : { sets: 3, repMin: 8, repMax: 12 };
  if (goal === "fat") return { sets: 3, repMin: 10, repMax: 15 };
  if (goal === "health") return { sets: 3, repMin: 10, repMax: 12 };
  return { sets: 3, repMin: 8, repMax: 12 };
}

export function sanitizeTarget(value: unknown, fallback: RepTarget, unit: SetUnit = "reps"): RepTarget {
  const top = maxAmountFor(unit);
  if (value === null || typeof value !== "object") return fallback;
  const raw = value as Partial<RepTarget>;
  const sets = Number.isInteger(raw.sets) && raw.sets! >= 1 && raw.sets! <= 10 ? raw.sets! : fallback.sets;
  const repMin = Number.isInteger(raw.repMin) && raw.repMin! >= 1 && raw.repMin! <= top ? raw.repMin! : fallback.repMin;
  const repMax = Number.isInteger(raw.repMax) && raw.repMax! >= repMin && raw.repMax! <= top ? raw.repMax! : Math.max(repMin, fallback.repMax);
  return { sets, repMin, repMax };
}

/** Las series de un ejercicio en cada sesión terminada, listas para el motor de progresión. */
export function exerciseLogs(sessions: ReadonlyArray<WorkoutSession>, exerciseId: string): ExerciseSessionLog[] {
  return sessions
    .filter((session) => session.finishedAt !== null && (session.status === "finished_local" || session.status === "finished_confirmed"))
    .map((session) => ({
      finishedAt: session.finishedAt!,
      sets: session.sets.filter((set) => set.exerciseId === exerciseId).map((set) => ({ loadKg: set.loadKg, repetitions: set.repetitions, effort: set.effort })),
    }))
    .filter((entry) => entry.sets.length > 0);
}

/** Ejercicios que tienen al menos una sesión registrada, del más reciente al más viejo. */
export function trainedExerciseIds(sessions: ReadonlyArray<WorkoutSession>): string[] {
  const latest = new Map<string, number>();
  for (const session of sessions) {
    if (session.finishedAt === null || (session.status !== "finished_local" && session.status !== "finished_confirmed")) continue;
    const time = Date.parse(session.finishedAt);
    for (const set of session.sets) latest.set(set.exerciseId, Math.max(latest.get(set.exerciseId) ?? 0, time));
  }
  return [...latest.entries()].sort((left, right) => right[1] - left[1]).map(([id]) => id);
}
