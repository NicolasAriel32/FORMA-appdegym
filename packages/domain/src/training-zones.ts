// Zonas de trabajo por % del RM (material del profesor de educación física, ISFD 18) y series efectivas.
// El % se estima con la misma fórmula de Epley que usa el resto de FORMA: %RM ≈ 1 / (1 + reps / 30).
import type { Effort } from "./overload.js";

export type ZoneNumber = 1 | 2 | 3 | 4;
export type TrainingZone = { zone: ZoneNumber; minPct: number; maxPct: number; title: string; detail: string };

export const trainingZones: Record<ZoneNumber, TrainingZone> = {
  1: { zone: 1, minPct: 90, maxPct: 100, title: "Fuerza máxima", detail: "Cargas casi máximas, de 1 a 4 repeticiones. Pide técnica perfecta y aporta poco al tamaño del músculo." },
  2: { zone: 2, minPct: 75, maxPct: 90, title: "Fuerza e hipertrofia", detail: "Cargas pesadas, de 4 a 10 repeticiones. Desarrolla muy bien la fuerza y también la masa muscular." },
  3: { zone: 3, minPct: 50, maxPct: 75, title: "Hipertrofia y resistencia", detail: "Cargas medias, de 10 a 20 repeticiones o más. Mucha hipertrofia; ideal para acondicionar y aprender la técnica." },
  4: { zone: 4, minPct: 0, maxPct: 50, title: "Resistencia", detail: "Cargas livianas, más de 25 repeticiones. Útil en ejercicios de aislamiento y para enseñar movimientos complejos." },
};

/** % aproximado del RM con el que se llega a esas repeticiones al fallo (Epley). */
export function percentForReps(repetitions: number): number {
  const reps = Math.max(1, repetitions);
  return reps === 1 ? 100 : Math.round(100 / (1 + reps / 30));
}

export function zoneForPercent(percent: number): ZoneNumber {
  if (percent >= 90) return 1;
  if (percent >= 75) return 2;
  if (percent >= 50) return 3;
  return 4;
}

/**
 * Zona según las repeticiones. Epley subestima la caída del % en series muy largas
 * (25 repeticiones ≈ 55 %), así que desde 25 se usa directamente la zona 4 del material.
 */
export function zoneForReps(repetitions: number): ZoneNumber {
  return repetitions >= 25 ? 4 : zoneForPercent(percentForReps(repetitions));
}

export type RangeZone = { zones: ZoneNumber[]; minPct: number; maxPct: number; label: string };

/** "Zona 2–3 · ≈ 71–79 % del RM" para un rango de repeticiones como 8–12. */
export function zoneForRange(repMin: number, repMax: number): RangeZone {
  const maxPct = percentForReps(Math.min(repMin, repMax));
  const minPct = percentForReps(Math.max(repMin, repMax));
  const zones = [...new Set([zoneForReps(Math.min(repMin, repMax)), zoneForReps(Math.max(repMin, repMax))])].sort() as ZoneNumber[];
  const name = zones.length === 1 ? `Zona ${zones[0]}` : `Zona ${zones[0]}–${zones[zones.length - 1]}`;
  const pct = minPct === maxPct ? `${minPct} %` : `${minPct}–${maxPct} %`;
  return { zones, minPct, maxPct, label: `${name} · ≈ ${pct} del RM` };
}

/** Qué % de tu RM estimado es una carga: "60 kg ≈ 75 %". */
export function percentOfMax(loadKg: number, oneRepMax: number | null): number | null {
  if (oneRepMax === null || oneRepMax <= 0 || loadKg <= 0) return null;
  return Math.round((loadKg / oneRepMax) * 100);
}

/**
 * Serie efectiva: al fallo o cerca, con 1 o 2 repeticiones en reserva como máximo.
 * En FORMA son las marcadas "Justo" o "Al límite". "Sobraban" no llega al umbral.
 */
export function isEffectiveSet(set: { effort?: Effort | undefined }): boolean {
  return set.effort === "ok" || set.effort === "hard";
}

/** Lunes 00:00 (hora del teléfono) de la semana de esa fecha. */
export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (start.getDay() + 6) % 7; // lunes = 0
  start.setDate(start.getDate() - day);
  return start;
}

export type GroupCount = { group: string; effective: number; easy: number; unmarked: number };
type CountableSession = { finishedAt: string | null; sets: ReadonlyArray<{ exerciseId: string; effort?: Effort | undefined }> };

/** Series efectivas por grupo muscular desde el lunes. Los grupos sin series no aparecen. */
export function effectiveSetsThisWeek(sessions: ReadonlyArray<CountableSession>, groupOf: (exerciseId: string) => string | undefined, now: Date = new Date()): GroupCount[] {
  const from = startOfWeek(now).getTime();
  const counts = new Map<string, GroupCount>();
  for (const session of sessions) {
    if (session.finishedAt === null) continue;
    const at = Date.parse(session.finishedAt);
    if (!Number.isFinite(at) || at < from || at > now.getTime()) continue;
    for (const set of session.sets) {
      const group = groupOf(set.exerciseId) ?? "Otros";
      const count = counts.get(group) ?? { group, effective: 0, easy: 0, unmarked: 0 };
      if (isEffectiveSet(set)) count.effective += 1;
      else if (set.effort === "easy") count.easy += 1;
      else count.unmarked += 1;
      counts.set(group, count);
    }
  }
  return [...counts.values()].sort((left, right) => right.effective - left.effective || left.group.localeCompare(right.group));
}
