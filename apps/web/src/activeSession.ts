// Sesión en curso guardada en el teléfono: si el navegador cierra la pestaña en el gimnasio
// (pasa al cambiar a otra app), al volver se retoma con las series ya hechas.
import type { Effort } from "../../../packages/domain/src/overload.js";

export const activeSessionKey = "forma.active-session.v1";

export type StoredExercise = { id: string; name: string; muscle: string; color: string; targetSets?: number; progressionSets?: number; repMin?: number; repMax?: number };
export type StoredSet = { id: string; loadKg: number; repetitions: number; effort?: Effort | undefined };
export type StoredActiveSession = {
  name: string;
  startedAt: string;
  exerciseIndex: number;
  exercises: StoredExercise[];
  setsByExercise: Record<string, StoredSet[]>;
};

const efforts = new Set(["easy", "ok", "hard"]);

function isExercise(value: unknown): value is StoredExercise {
  if (value === null || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const optionalInt = (key: string) => item[key] === undefined || (Number.isInteger(item[key]) && (item[key] as number) > 0);
  return typeof item.id === "string" && typeof item.name === "string" && typeof item.muscle === "string" && typeof item.color === "string"
    && optionalInt("targetSets") && optionalInt("progressionSets") && optionalInt("repMin") && optionalInt("repMax");
}

function toSet(value: unknown): StoredSet | null {
  if (value === null || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || typeof item.loadKg !== "number" || !Number.isFinite(item.loadKg) || item.loadKg < 0) return null;
  if (typeof item.repetitions !== "number" || !Number.isInteger(item.repetitions) || item.repetitions <= 0) return null;
  const set: StoredSet = { id: item.id, loadKg: item.loadKg, repetitions: item.repetitions };
  if (typeof item.effort === "string" && efforts.has(item.effort)) set.effort = item.effort as Effort;
  return set;
}

/** Lee la sesión guardada; si está rota o no tiene ejercicios, devuelve null. */
export function readActiveSession(storage?: Pick<Storage, "getItem">): StoredActiveSession | null {
  try {
    const value: unknown = JSON.parse((storage ?? globalThis.localStorage).getItem(activeSessionKey) ?? "null");
    if (value === null || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    if (typeof raw.name !== "string" || typeof raw.startedAt !== "string" || !Number.isFinite(Date.parse(raw.startedAt))) return null;
    if (!Array.isArray(raw.exercises) || raw.exercises.length === 0 || !raw.exercises.every(isExercise)) return null;
    const exercises = raw.exercises as StoredExercise[];
    const setsByExercise: Record<string, StoredSet[]> = {};
    if (raw.setsByExercise !== null && typeof raw.setsByExercise === "object") {
      for (const [exerciseId, sets] of Object.entries(raw.setsByExercise as Record<string, unknown>)) {
        if (!Array.isArray(sets)) continue;
        const valid = sets.map(toSet).filter((set): set is StoredSet => set !== null);
        if (valid.length > 0) setsByExercise[exerciseId] = valid;
      }
    }
    const index = Number.isInteger(raw.exerciseIndex) ? Math.min(Math.max(raw.exerciseIndex as number, 0), exercises.length - 1) : 0;
    return { name: raw.name, startedAt: raw.startedAt, exerciseIndex: index, exercises, setsByExercise };
  } catch {
    return null;
  }
}

export function saveActiveSession(session: StoredActiveSession, storage?: Pick<Storage, "setItem">): boolean {
  try { (storage ?? globalThis.localStorage).setItem(activeSessionKey, JSON.stringify(session)); return true; }
  catch { return false; }
}

export function clearActiveSession(storage?: Pick<Storage, "removeItem">): void {
  try { (storage ?? globalThis.localStorage).removeItem(activeSessionKey); } catch { /* idem */ }
}

export function countSets(session: Pick<StoredActiveSession, "setsByExercise">): number {
  return Object.values(session.setsByExercise).reduce((total, sets) => total + sets.length, 0);
}
