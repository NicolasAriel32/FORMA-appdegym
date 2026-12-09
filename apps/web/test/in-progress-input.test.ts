import assert from "node:assert/strict";
import test from "node:test";
import { clearWorkoutInput, readExerciseInput, readRunningRest, restRemaining, writeExerciseInput, writeRunningRest } from "../src/workout/in-progress-input.js";

function memory() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
}

test("an unconfirmed set survives remount even with a partial decimal, scoped to this workout and exercise", () => {
  const storage = memory();
  const entry = { extraRows: 2, draft: { load: "77,", reps: "7", after: "first", count: 1 } };
  writeExerciseInput("device:one", "press", entry, storage);
  assert.deepEqual(readExerciseInput("device:one", "press", "first", 1, storage), entry);
  assert.equal(readExerciseInput("device:two", "press", "first", 1, storage).draft, null);
  assert.equal(readExerciseInput("device:one", "curl", "first", 1, storage).draft, null);
  assert.deepEqual(readExerciseInput("device:one", "press", "second", 2, storage), { extraRows: 2, draft: null });
});

test("rest recovery uses its absolute timestamp and never resets to full time", () => {
  const storage = memory();
  const timer = { total: 210, deadline: 220000, effort: "ok" } as const;
  writeRunningRest("session", timer, storage);
  const restored = readRunningRest("session", storage);
  assert.deepEqual(restored, timer);
  assert.equal(restRemaining(restored!, 115000), 105);
  assert.equal(restRemaining(restored!, 230000), 0);
  assert.equal(readRunningRest("another", storage), null);
});

test("finishing or discarding removes only that workout's drafts and rest", () => {
  const storage = memory();
  const timer = { total: 120, deadline: 220000, effort: null };
  writeRunningRest("done", timer, storage);
  writeRunningRest("other", timer, storage);
  writeExerciseInput("done", "curl", { extraRows: 1, draft: { load: "9", reps: "", after: null, count: 0 } }, storage);
  clearWorkoutInput("done", ["curl"], storage);
  assert.equal(readRunningRest("done", storage), null);
  assert.equal(readExerciseInput("done", "curl", null, 0, storage).extraRows, 0);
  assert.deepEqual(readRunningRest("other", storage), timer);
});
