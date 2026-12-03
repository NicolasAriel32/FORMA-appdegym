import assert from "node:assert/strict";
import test from "node:test";
import { defaultGym, defaultTargetFor, equipmentFor, exerciseLogs, gymKey, parseWeightList, readGym, sanitizeTarget, trainedExerciseIds } from "../src/training.js";
import type { WorkoutSession } from "../../../packages/domain/src/workout.js";

const memory = (value: string | null) => ({ getItem: (key: string) => (key === gymKey ? value : null) });

test("lee la lista de pesos tal como la escribe una persona", () => {
  assert.deepEqual(parseWeightList("2,5kg/5/7,5/10/12,5"), [2.5, 5, 7.5, 10, 12.5]);
  assert.deepEqual(parseWeightList("2,5, 5, 10 15 20"), [2.5, 5, 10, 15, 20]);
  assert.deepEqual(parseWeightList("40 / 36 / 30 / 30"), [30, 36, 40]);
  assert.deepEqual(parseWeightList("hola / -3 / 0"), []);
});

test("el equipo guardado se valida y vuelve al de fábrica si está roto", () => {
  assert.deepEqual(readGym(memory(null)), defaultGym);
  assert.deepEqual(readGym(memory("{roto")), defaultGym);
  assert.deepEqual(readGym(memory(JSON.stringify({ dumbbellsKg: [10, 5], platesKg: [], machinePlateKg: 5 }))), { dumbbellsKg: [5, 10], platesKg: defaultGym.platesKg, machinePlateKg: 5 });
});

test("cada ejercicio sabe cómo se carga", () => {
  assert.equal(equipmentFor({ id: "demo-bench" }), "barbell");
  assert.equal(equipmentFor({ id: "demo-incline" }), "dumbbell");
  assert.equal(equipmentFor({ id: "demo-pushdown" }), "machine");
  assert.equal(equipmentFor({ id: "demo-legpress" }), "plates");
  assert.equal(equipmentFor({ id: "demo-pullup" }), "bodyweight");
  assert.equal(equipmentFor({ id: "x", name: "Remo", equipment: "Polea baja" }), "machine");
  assert.equal(equipmentFor({ id: "x", name: "Press con mancuernas" }), "dumbbell");
});

test("con objetivo fuerza, solo los básicos van a 4–6", () => {
  assert.deepEqual(defaultTargetFor("strength", "demo-squat"), { sets: 4, repMin: 4, repMax: 6 });
  assert.deepEqual(defaultTargetFor("strength", "demo-lateral"), { sets: 3, repMin: 8, repMax: 12 });
  assert.deepEqual(defaultTargetFor("fat", "demo-squat"), { sets: 3, repMin: 10, repMax: 15 });
});

test("rango de repeticiones inválido vuelve al de respaldo", () => {
  const fallback = { sets: 3, repMin: 8, repMax: 12 };
  assert.deepEqual(sanitizeTarget({ sets: 4, repMin: 6, repMax: 8 }, fallback), { sets: 4, repMin: 6, repMax: 8 });
  assert.deepEqual(sanitizeTarget({ sets: 0, repMin: 10, repMax: 5 }, fallback), { sets: 3, repMin: 10, repMax: 12 });
  assert.deepEqual(sanitizeTarget("x", fallback), fallback);
});

test("arma el historial por ejercicio solo con sesiones terminadas", () => {
  const session = (id: string, status: WorkoutSession["status"], finishedAt: string | null, exerciseId: string) => ({
    id, ownerId: "device", status, createdAt: "2026-11-01T10:00:00.000Z", startedAt: null, finishedAt,
    sets: [{ id: `${id}-1`, exerciseId, loadKg: 60, repetitions: 10, createdAt: "2026-11-01T10:00:00.000Z", effort: "ok" as const }],
  }) as unknown as WorkoutSession;
  const sessions = [
    session("a", "finished_local", "2026-11-01T10:00:00.000Z", "demo-bench"),
    session("b", "in_progress", null, "demo-bench"),
    session("c", "finished_local", "2026-11-03T10:00:00.000Z", "demo-squat"),
  ];
  assert.deepEqual(exerciseLogs(sessions, "demo-bench"), [{ finishedAt: "2026-11-01T10:00:00.000Z", sets: [{ loadKg: 60, repetitions: 10, effort: "ok" }] }]);
  assert.deepEqual(trainedExerciseIds(sessions), ["demo-squat", "demo-bench"]);
});
