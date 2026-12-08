import assert from "node:assert/strict";
import test from "node:test";
import { changeSessionPlan } from "../src/workout/session-plan.js";
import type { StoredExercise } from "../src/activeSession.js";

const move = (id: string, targetSets = 3): StoredExercise => ({ id, name: id, muscle: "", color: "blue", targetSets, repMin: 8, repMax: 12 });
const [press, curl, remo] = ["press", "curl", "remo"].map((id) => move(id)) as [StoredExercise, StoredExercise, StoredExercise];
const plan = [press, curl];
const args = { exercises: plan, targetFor: (exercise: StoredExercise) => ({ sets: exercise.targetSets ?? 3, repMin: exercise.repMin ?? 8, repMax: exercise.repMax ?? 12 }), registered: () => 0 };

test("se reemplaza por cualquier ejercicio sin modificar la rutina original", () => {
  const result = changeSessionPlan({ ...args, mode: "replace", index: 0, selected: remo })!;
  assert.deepEqual(result.exercises, [remo, curl]);
  assert.equal(result.index, 0);
  assert.deepEqual(plan, [press, curl]);
});

test("reemplazar después de una serie conserva el ejercicio original y lleva lo que falta al nuevo", () => {
  const result = changeSessionPlan({ ...args, registered: (id) => id === press.id ? 1 : 0, mode: "replace", index: 0, selected: remo })!;
  assert.deepEqual(result.exercises.map(({ id, targetSets }) => [id, targetSets]), [["press", 1], ["remo", 2], ["curl", 3]]);
  assert.equal(result.index, 1);
  assert.equal(press.targetSets, 3);
});

test("si el reemplazo ya estaba en el plan, unifica sus objetivos sin duplicar series", () => {
  const result = changeSessionPlan({ ...args, registered: (id) => id === curl.id ? 2 : 0, mode: "replace", index: 1, selected: press })!;
  assert.deepEqual(result.exercises.map(({ id, targetSets }) => [id, targetSets]), [["curl", 2], ["press", 4]]);
  assert.equal(result.index, 1);
});

test("agregar permite abrir el ejercicio nuevo o reutilizar el que ya existe", () => {
  const added = changeSessionPlan({ ...args, mode: "add", index: 0, selected: remo })!;
  assert.deepEqual(added.exercises, [press, curl, remo]);
  assert.equal(added.index, 2);
  const reused = changeSessionPlan({ ...args, mode: "add", index: 0, selected: curl })!;
  assert.deepEqual(reused.exercises, plan);
  assert.equal(reused.index, 1);
  assert.equal(reused.existing, true);
});
