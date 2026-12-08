import { isEffectiveSet, startOfWeek } from "../../../../packages/domain/src/training-zones.js";
import type { Effort } from "../../../../packages/domain/src/overload.js";
import { muscleGroupFor } from "../exerciseCatalog.js";

export const mapZones = ["Pecho", "Espalda", "Hombros", "Brazos", "Core", "Piernas"] as const;
export type MapZone = (typeof mapZones)[number];
export type MapSide = "Frente" | "Atrás";
export const zonesBySide: Record<MapSide, readonly MapZone[]> = {
  Frente: ["Pecho", "Hombros", "Brazos", "Core", "Piernas"],
  Atrás: ["Espalda", "Hombros", "Brazos", "Piernas"],
};

export type MapExercise = { name: string; zone: MapZone | undefined };
type MapSet = { exerciseId: string; repetitions: number; effort?: Effort | undefined };
export type MapSession = { status: string; finishedAt: string | null; sets: readonly MapSet[] };
type Tally = { effective: number; easy: number; unmarked: number };
export type ExerciseTally = Tally & { id: string; name: string };
export type ZoneTally = Tally & { exercises: ExerciseTally[] };
type WeekTally = {
  zones: Record<MapZone, ZoneTally>;
  registered: number;
  assessed: number;
  unclassified: number;
};

const FINISHED = new Set(["finished_local", "finished_confirmed"]);
const DAY_MS = 86_400_000;
const tally = (): Tally => ({ effective: 0, easy: 0, unmarked: 0 });

export function mapZoneFor(exercise: { id: string; name: string; muscle?: string }): MapZone | undefined {
  const group = muscleGroupFor(exercise);
  if (group) return group;
  if (/abdominal|crunch|plancha|dead bug|hollow/i.test(exercise.name)
    || /abdominal|recto del abdomen|transverso del abdomen|obl[ií]cuo|core/i.test(exercise.muscle ?? "")) return "Core";
  return undefined;
}

function shiftDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function zoneTable(): Record<MapZone, ZoneTally> {
  return { Pecho: { ...tally(), exercises: [] }, Espalda: { ...tally(), exercises: [] },
    Hombros: { ...tally(), exercises: [] }, Brazos: { ...tally(), exercises: [] },
    Core: { ...tally(), exercises: [] }, Piernas: { ...tally(), exercises: [] } };
}

function isCounted(set: MapSet): boolean { return Number.isSafeInteger(set.repetitions) && set.repetitions > 0; }
function sessionAt(session: MapSession): number {
  return FINISHED.has(session.status) && session.finishedAt ? Date.parse(session.finishedAt) : Number.NaN;
}
function calendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

export function oldestMuscleWeek(sessions: readonly MapSession[], now: Date): number {
  let oldest = now.getTime();
  for (const session of sessions) {
    const at = sessionAt(session);
    if (Number.isFinite(at) && at < oldest && session.sets.some(isCounted)) oldest = at;
  }
  return Math.max(0, Math.round((calendarDay(startOfWeek(now)) - calendarDay(startOfWeek(new Date(oldest)))) / 7));
}

function readWeek(sessions: readonly MapSession[], exercises: ReadonlyMap<string, MapExercise>, from: Date, until: Date, inclusive: boolean): WeekTally {
  const zones = zoneTable();
  const breakdown = new Map<string, ExerciseTally>();
  let registered = 0, assessed = 0, unclassified = 0;
  for (const session of sessions) {
    const at = sessionAt(session);
    if (!Number.isFinite(at) || at < from.getTime() || (inclusive ? at > until.getTime() : at >= until.getTime())) continue;
    for (const set of session.sets) {
      if (!isCounted(set)) continue;
      registered++;
      const field: keyof Tally = isEffectiveSet(set) ? "effective" : set.effort === "easy" ? "easy" : "unmarked";
      const exercise = exercises.get(set.exerciseId);
      if (!exercise?.zone) { unclassified++; continue; }
      if (field !== "unmarked") assessed++;
      const zone = zones[exercise.zone];
      zone[field]++;
      let entry = breakdown.get(set.exerciseId);
      if (!entry) {
        entry = { id: set.exerciseId, name: exercise.name, ...tally() };
        breakdown.set(set.exerciseId, entry);
        zone.exercises.push(entry);
      }
      entry[field]++;
    }
  }
  for (const zone of mapZones) zones[zone].exercises.sort((a, b) => b.effective - a.effective || a.name.localeCompare(b.name, "es"));
  return { zones, registered, assessed, unclassified };
}

/** Semanas de lunes a domingo, comparando la semana en curso con el mismo tramo de la anterior. */
export function readMuscleWeek(sessions: readonly MapSession[], exercises: ReadonlyMap<string, MapExercise>, now: Date, offset: number) {
  const from = shiftDays(startOfWeek(now), -7 * offset);
  const next = shiftDays(from, 7);
  const current = offset === 0;
  const requested = readWeek(sessions, exercises, from, current ? now : next, current);
  const previous = readWeek(sessions, exercises, shiftDays(from, -7), current ? shiftDays(now, -7) : from, current);
  return { from, through: shiftDays(from, 6), current, requested, previous };
}

export function compareMuscleZone(week: ReturnType<typeof readMuscleWeek>, zone: MapZone): number | null {
  const before = week.previous.zones[zone];
  const after = week.requested.zones[zone];
  const onlyUnmarked = (t: Tally) => t.unmarked > 0 && t.effective === 0 && t.easy === 0;
  return week.previous.assessed === 0 || onlyUnmarked(before) || onlyUnmarked(after)
    ? null : after.effective - before.effective;
}
