import type { ExerciseRole, RoleInfo } from "../../../../packages/domain/src/exercise-role.js";
import type { EquipmentKind, RepTarget } from "../../../../packages/domain/src/overload.js";
import type { StoredExercise } from "../activeSession.js";

export type AvailableEquipment = "all" | "no-machines" | "dumbbells";
export type AdaptiveCandidate = {
  exercise: StoredExercise;
  target: RepTarget;
  equipment: EquipmentKind;
  equipmentLabel: string;
  role: RoleInfo | undefined;
  restSeconds: number;
};

export type AdaptiveRow = {
  exercise: StoredExercise;
  original: AdaptiveCandidate;
  candidate: AdaptiveCandidate;
};
export type AdaptivePlan = {
  rows: AdaptiveRow[];
  omitted: { exercise: StoredExercise; reason: "equipment" | "time" }[];
  minutes: number;
  fits: boolean;
};

const minutesFor = (rows: readonly AdaptiveRow[]): number => rows.length === 0 ? 0 : Math.ceil(
  (5 * 60 + rows.reduce((sum, { exercise, candidate }) => {
    const sets = exercise.targetSets ?? candidate.target.sets;
    return sum + 90 + sets * 45 + Math.max(sets - 1, 0) * candidate.restSeconds;
  }, 0)) / 60,
);

function allows(candidate: AdaptiveCandidate, available: AvailableEquipment): boolean {
  if (available === "all") return true;
  const label = `${candidate.exercise.name} ${candidate.equipmentLabel}`;
  if (/(?:m[aá]quina|machine|polea|pulley|cable|asistid|banco de sentadilla sissy|smith|multipower|barra guiada)/i.test(label) ||
    candidate.equipment === "machine" || candidate.equipment === "plates") return false;
  if (available === "no-machines") return true;
  // En este modo no asumimos que la persona tiene barra de dominadas, paralelas ni discos.
  return candidate.equipment === "dumbbell" && !/(?:barra|paralelas|pesa rusa|kettlebell|bandas?|discos)/i.test(candidate.equipmentLabel);
}

function matches(a: RoleInfo | undefined, b: RoleInfo | undefined): boolean {
  if (!a || !b) return false;
  if (a.role === "accessory" || b.role === "accessory") {
    return a.role === "accessory" && b.role === "accessory" && a.focus === b.focus;
  }
  return a.pattern === b.pattern;
}

const priority: Record<ExerciseRole, number> = { accessory: 0, secondary: 1, basic: 2 };

/** Genera solo un borrador para hoy. No modifica la rutina, el catálogo ni el historial. */
export function adaptWorkout(
  planned: readonly AdaptiveCandidate[],
  catalog: readonly AdaptiveCandidate[],
  available: AvailableEquipment,
  maxMinutes: number | null,
): AdaptivePlan {
  const reserved = new Set(planned.filter((candidate) => allows(candidate, available)).map(({ exercise }) => exercise.id));
  const picked = new Set<string>();
  const rows: AdaptiveRow[] = [];
  const omitted: AdaptivePlan["omitted"] = [];
  for (const original of planned) {
    const candidate = allows(original, available) ? original : catalog
      .filter((option) => allows(option, available) && !reserved.has(option.exercise.id) && !picked.has(option.exercise.id)
        && matches(original.role, option.role))
      .sort((a, b) => Number(b.role?.role === original.role?.role) - Number(a.role?.role === original.role?.role))[0];
    if (!candidate || picked.has(candidate.exercise.id)) {
      omitted.push({ exercise: original.exercise, reason: "equipment" });
      continue;
    }
    picked.add(candidate.exercise.id);
    const same = candidate.exercise.id === original.exercise.id;
    const target = candidate.target;
    const volume = same ? target.sets : Math.min(target.sets, original.target.sets);
    rows.push({ original, candidate, exercise: {
      ...candidate.exercise, repMin: target.repMin, repMax: target.repMax, targetSets: volume,
      ...(volume < target.sets ? { progressionSets: target.sets } : {}),
    } });
  }
  if (maxMinutes !== null) {
    // Se recortan accesorios antes que básicos; jamás se retoca el descanso indicado para encajar.
    for (const level of [0, 1, 2]) {
      for (let index = rows.length - 1; index >= 0 && minutesFor(rows) > maxMinutes; index--) {
        const row = rows[index]!;
        if (priority[row.original.role?.role ?? "secondary"] !== level) continue;
        while ((row.exercise.targetSets ?? 1) > 1 && minutesFor(rows) > maxMinutes) {
          row.exercise = { ...row.exercise, targetSets: (row.exercise.targetSets ?? 1) - 1, progressionSets: row.candidate.target.sets };
        }
        if (minutesFor(rows) > maxMinutes && rows.length > 1) {
          omitted.push({ exercise: row.original.exercise, reason: "time" });
          rows.splice(index, 1);
        }
      }
    }
  }
  const minutes = minutesFor(rows);
  return { rows, omitted, minutes, fits: rows.length > 0 && (maxMinutes === null || minutes <= maxMinutes) };
}
