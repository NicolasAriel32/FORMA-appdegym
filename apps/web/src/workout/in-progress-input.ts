import type { Effort } from "../../../../packages/domain/src/overload.js";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Draft = { load: string; reps: string; after: string | null; count: number };
type ExerciseInput = { extraRows: number; draft: Draft | null };
export type RunningRest = { deadline: number; total: number; effort: Effort | null };
const prefix = "forma.workout-input.v1";
const keyFor = (scope: string, part: string) => `${prefix}:${encodeURIComponent(scope)}:${part}`;

function read(scope: string | null, part: string, store?: Store): unknown {
  if (scope === null) return null;
  try { return JSON.parse((store ?? localStorage).getItem(keyFor(scope, part)) ?? "null") as unknown; }
  catch { return null; }
}

function write(scope: string | null, part: string, value: unknown, store?: Store): void {
  if (scope === null) return;
  try {
    const target = store ?? localStorage;
    const key = keyFor(scope, part);
    if (value === null) target.removeItem(key); else target.setItem(key, JSON.stringify(value));
  } catch { /* Las series confirmadas se guardan por su propio flujo. */ }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

export function readExerciseInput(scope: string | null, exercise: string, after: string | null, count: number, store?: Store): ExerciseInput {
  const row = record(read(scope, `exercise:${encodeURIComponent(exercise)}`, store));
  const draft = record(row?.draft);
  const extraRows = row?.extraRows;
  return {
    extraRows: typeof extraRows === "number" && Number.isInteger(extraRows) && Math.abs(extraRows) <= 100 ? extraRows : 0,
    draft: draft && draft.after === after && draft.count === count
      && typeof draft.load === "string" && typeof draft.reps === "string"
      ? { load: draft.load, reps: draft.reps, after, count } : null,
  };
}

export function writeExerciseInput(scope: string | null, exercise: string, value: ExerciseInput | null, store?: Store): void {
  write(scope, `exercise:${encodeURIComponent(exercise)}`, value, store);
}

export function readRunningRest(scope: string | null, store?: Store): RunningRest | null {
  const rest = record(read(scope, "rest", store));
  if (!rest || typeof rest.deadline !== "number" || !Number.isFinite(rest.deadline)
    || typeof rest.total !== "number" || !Number.isFinite(rest.total) || rest.total <= 0
    || (rest.effort !== null && rest.effort !== "easy" && rest.effort !== "ok" && rest.effort !== "hard")) return null;
  return { deadline: rest.deadline, total: rest.total, effort: rest.effort };
}

export function writeRunningRest(scope: string | null, rest: RunningRest | null, store?: Store): void {
  write(scope, "rest", rest, store);
}

export function restRemaining(rest: RunningRest, now = Date.now()): number {
  return Math.max(0, Math.ceil((rest.deadline - now) / 1000));
}

export function clearWorkoutInput(scope: string | null, exercises: Iterable<string>, store?: Store): void {
  writeRunningRest(scope, null, store);
  for (const id of exercises) writeExerciseInput(scope, id, null, store);
}
