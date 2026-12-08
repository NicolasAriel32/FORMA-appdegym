// Primera vez en FORMA: 3 respuestas (objetivo, experiencia y días) arman el plan inicial.
// También guarda en el teléfono las sesiones terminadas sin cuenta, para que Inicio y
// Progreso muestren datos reales en lugar de números de ejemplo.
import type { WorkoutSession } from "../../../packages/domain/src/workout.js";
import { setVolumeKg } from "./training.js";

export type Goal = "strength" | "muscle" | "fat" | "health";
export type Experience = "beginner" | "intermediate" | "advanced";
export type TrainingProfile = { goal: Goal; experience: Experience; days: number; planIds: string[] };
export type StoredProfile = TrainingProfile | { skipped: true };
export type StarterPlan = { name: string; description: string; exerciseIds: string[] };

export const profileKey = "forma.profile.v1";
export const historyKey = "forma.history.v1";

export const goalOptions: ReadonlyArray<{ value: Goal; label: string; detail: string; short: string }> = [
  { value: "muscle", label: "Ganar músculo", detail: "Más tamaño y forma", short: "Hipertrofia" },
  { value: "strength", label: "Ganar fuerza", detail: "Levantar más peso", short: "Fuerza" },
  { value: "fat", label: "Bajar grasa", detail: "Entrenar y mantener el músculo", short: "Definición" },
  { value: "health", label: "Sentirme mejor", detail: "Salud y constancia", short: "Salud" },
];
export const experienceOptions: ReadonlyArray<{ value: Experience; label: string; detail: string }> = [
  { value: "beginner", label: "Estoy empezando", detail: "Menos de 6 meses entrenando" },
  { value: "intermediate", label: "Ya entreno", detail: "Entre 6 meses y 2 años" },
  { value: "advanced", label: "Tengo experiencia", detail: "Más de 2 años con básicos" },
];
export const dayOptions: ReadonlyArray<number> = [2, 3, 4, 5];

const prescription: Record<Goal, string> = {
  strength: "3 a 5 series de 4 a 6 repeticiones, con 2 a 3 minutos de descanso.",
  muscle: "3 o 4 series de 8 a 12 repeticiones, con 1 a 2 minutos de descanso.",
  fat: "3 series de 10 a 15 repeticiones, con descansos cortos de 45 a 90 segundos.",
  health: "2 o 3 series de 10 a 12 repeticiones, sin llegar al fallo.",
};

/** Plan inicial: de 2 a 3 días, cuerpo completo; de 4 o más, tren inferior y tren superior alternados. */
export function buildStarterPlans(goal: Goal, experience: Experience, days: number): StarterPlan[] {
  const short = goalOptions.find((option) => option.value === goal)!.short;
  const description = prescription[goal];
  const beginner = experience === "beginner";
  if (days <= 3) {
    return [{
      name: `Cuerpo completo · ${short}`,
      description,
      exerciseIds: beginner
        ? ["demo-legpress", "demo-pulldown", "demo-incline", "demo-cablerow", "demo-legcurl", "demo-lateral"]
        : ["demo-squat", "demo-bench", "demo-row", "demo-rdl", "demo-ohp", "demo-dbcurl"],
    }];
  }
  return [
    {
      name: `Tren inferior · ${short}`,
      description,
      exerciseIds: beginner
        ? ["demo-legpress", "demo-dblsquat", "demo-legext", "demo-legcurl", "demo-hipthrust"]
        : ["demo-squat", "demo-rdl", "demo-legpress", "demo-legcurl", "demo-hipthrust"],
    },
    {
      name: `Tren superior · ${short}`,
      description,
      exerciseIds: beginner
        ? ["demo-incline", "demo-pulldown", "demo-cablerow", "demo-pecdeck", "demo-lateral", "demo-pushdown"]
        : ["demo-bench", "demo-row", "demo-ohp", experience === "advanced" ? "demo-pullup" : "demo-pulldown", "demo-lateral", "demo-skull"],
    },
  ];
}

/** Duración aproximada: unos 8 minutos por ejercicio con 3 series y descansos. */
export function estimateMinutes(exerciseCount: number): number {
  return Math.max(15, Math.round((exerciseCount * 8) / 5) * 5);
}

export function readProfile(storage: Pick<Storage, "getItem"> = localStorage): StoredProfile | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(profileKey) ?? "null");
    if (value === null || typeof value !== "object") return null;
    if ((value as { skipped?: unknown }).skipped === true) return { skipped: true };
    const profile = value as Partial<TrainingProfile>;
    if (!goalOptions.some((option) => option.value === profile.goal)) return null;
    if (!experienceOptions.some((option) => option.value === profile.experience)) return null;
    if (typeof profile.days !== "number" || !dayOptions.includes(profile.days)) return null;
    return { goal: profile.goal!, experience: profile.experience!, days: profile.days, planIds: Array.isArray(profile.planIds) ? profile.planIds.filter((id): id is string => typeof id === "string") : [] };
  } catch {
    return null;
  }
}

/** Sesión terminada sin cuenta. Lleva el nombre del plan para saber cuál toca después. */
export type DeviceSession = WorkoutSession & { planName: string };

export function readHistory(storage: Pick<Storage, "getItem"> = localStorage): DeviceSession[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(historyKey) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is DeviceSession =>
      item !== null && typeof item === "object" && typeof item.finishedAt === "string" &&
      typeof item.planName === "string" && Array.isArray(item.sets));
  } catch {
    return [];
  }
}

/** El plan que sigue al último que se entrenó; si no hay historial, el primero. */
export function nextPlanIndex(planNames: string[], history: ReadonlyArray<{ planName: string; finishedAt: string | null }>): number {
  if (planNames.length === 0) return -1;
  const last = [...history].filter((item) => item.finishedAt !== null)
    .sort((left, right) => Date.parse(left.finishedAt!) - Date.parse(right.finishedAt!))
    .reverse().find((item) => planNames.includes(item.planName));
  return last === undefined ? 0 : (planNames.indexOf(last.planName) + 1) % planNames.length;
}

/** Lunes 00:00 de la semana de `now`, en hora local. */
export function startOfWeek(now: Date): number {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start.getTime();
}

export type WeekSummary = { sessions: number; volumeKg: number; total: number; last: { finishedAt: string; sets: number; planName: string | null } | null };

export function summarizeWeek(sessions: ReadonlyArray<WorkoutSession & { planName?: string }>, now: Date = new Date()): WeekSummary {
  const finished = sessions.filter((session) => session.finishedAt !== null && (session.status === "finished_local" || session.status === "finished_confirmed"));
  const weekStart = startOfWeek(now);
  const thisWeek = finished.filter((session) => Date.parse(session.finishedAt!) >= weekStart);
  const last = [...finished].sort((left, right) => Date.parse(right.finishedAt!) - Date.parse(left.finishedAt!))[0];
  return {
    sessions: thisWeek.length,
    volumeKg: thisWeek.reduce((total, session) => total + session.sets.reduce((sum, set) => sum + setVolumeKg(set), 0), 0),
    total: finished.length,
    last: last === undefined ? null : { finishedAt: last.finishedAt!, sets: last.sets.length, planName: last.planName ?? null },
  };
}

/** "hoy", "ayer" o "hace N días". */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const day = 24 * 60 * 60 * 1000;
  const startToday = new Date(now); startToday.setHours(0, 0, 0, 0);
  const startThen = new Date(iso); startThen.setHours(0, 0, 0, 0);
  const days = Math.round((startToday.getTime() - startThen.getTime()) / day);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  return `hace ${days} días`;
}
