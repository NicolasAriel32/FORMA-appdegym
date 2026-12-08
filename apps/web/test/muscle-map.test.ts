import assert from "node:assert/strict";
import test from "node:test";
import type { Effort } from "../../../packages/domain/src/overload.js";
import { compareMuscleZone, mapZoneFor, oldestMuscleWeek, readMuscleWeek, type MapExercise } from "../src/workout/muscle-map.js";

const exercises = new Map<string, MapExercise>([
  ["row", { name: "Remo con barra", zone: "Espalda" }],
  ["pull", { name: "Jalón al pecho", zone: "Espalda" }],
  ["bench", { name: "Press de banca", zone: "Pecho" }],
]);
const now = new Date(2026, 11, 8, 13);
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const set = (exerciseId: string, effort?: Effort, repetitions = 10) => ({ exerciseId, effort, repetitions });
const session = (day: number, sets: ReturnType<typeof set>[], hour?: number, status = "finished_local") => ({ status, finishedAt: at(day, hour), sets });

test("cuenta esfuerzos reales, agrupa por ejercicio y no cuenta sesiones activas ni series inválidas", () => {
  const week = readMuscleWeek([
    session(7, [set("row", "ok"), set("row", "hard"), set("row", "easy"), set("unclassified", "hard")], 0),
    session(8, [set("row"), set("pull", "ok"), set("bench", "ok"), set("bench", "hard", 0)], 13, "finished_confirmed"),
    session(8, [set("row", "ok")], 14), session(8, [set("row", "ok")], 12, "in_progress"),
  ], exercises, now, 0);
  assert.equal(week.requested.zones.Espalda.effective, 3);
  assert.equal(week.requested.zones.Pecho.effective, 1);
  assert.equal(week.requested.unclassified, 1);
  assert.equal(week.requested.registered, 7);
  assert.deepEqual(week.requested.zones.Espalda.exercises[0], { id: "row", name: "Remo con barra", effective: 2, easy: 1, unmarked: 1 });
  assert.equal(compareMuscleZone(week, "Espalda"), null);
});

test("semana actual se compara con el mismo día y hora; una semana cerrada usa un período entero", () => {
  const samples = [
    session(8, [set("row", "ok"), set("row", "hard"), set("pull", "hard")]),
    session(1, [set("row", "ok")], 12),
    session(1, [set("row", "ok")], 15),
    session(5, [set("pull", "ok")]),
    session(-5, [set("row", "ok")]),
  ];
  assert.equal(compareMuscleZone(readMuscleWeek(samples, exercises, now, 0), "Espalda"), 2);
  assert.equal(compareMuscleZone(readMuscleWeek(samples, exercises, now, 1), "Espalda"), 2);
  assert.equal(oldestMuscleWeek(samples, now), 2);
});

test("sin esfuerzo no infiere una comparación ni una serie efectiva", () => {
  const week = readMuscleWeek([session(1, [set("row", "ok")]), session(8, [set("row")])], exercises, now, 0);
  assert.equal(week.requested.zones.Espalda.unmarked, 1);
  assert.equal(week.requested.zones.Espalda.effective, 0);
  assert.equal(compareMuscleZone(week, "Espalda"), null);
});

test("mapea un solo grupo a partir del catálogo y no inventa una zona", () => {
  assert.equal(mapZoneFor({ id: "demo-bench", name: "Press banca plano", muscle: "Pecho · Tríceps" }), "Pecho");
  assert.equal(mapZoneFor({ id: "other", name: "Remo Pendlay", muscle: "Dorsal" }), "Espalda");
  assert.equal(mapZoneFor({ id: "crunch", name: "Crunch en polea", muscle: "Abdominales" }), "Core");
  assert.equal(mapZoneFor({ id: "unknown", name: "Ejercicio personalizado" }), undefined);
});
