import assert from "node:assert/strict";
import test from "node:test";
import { zoneForReps, effectiveSetsThisWeek, isEffectiveSet, percentForReps, percentOfMax, startOfWeek, zoneForPercent, zoneForRange } from "../src/training-zones.js";

test("el % del RM sale de las repeticiones (Epley)", () => {
  assert.equal(percentForReps(1), 100);
  assert.equal(percentForReps(5), 86);
  assert.equal(percentForReps(10), 75);
  assert.equal(percentForReps(30), 50);
});

test("cada % cae en su zona del material", () => {
  assert.equal(zoneForPercent(95), 1);
  assert.equal(zoneForPercent(80), 2);
  assert.equal(zoneForPercent(60), 3);
  assert.equal(zoneForPercent(40), 4);
});

test("los rangos de las rutinas se traducen a zonas", () => {
  assert.equal(zoneForRange(4, 6).label, "Zona 2 · ≈ 83–88 % del RM");
  assert.equal(zoneForRange(8, 12).label, "Zona 2–3 · ≈ 71–79 % del RM");
  assert.equal(zoneForRange(12, 15).label, "Zona 3 · ≈ 67–71 % del RM");
  assert.equal(zoneForRange(2, 3).label, "Zona 1 · ≈ 91–94 % del RM");
});

test("qué % del RM estimado es una carga", () => {
  assert.equal(percentOfMax(60, 80), 75);
  assert.equal(percentOfMax(60, null), null);
});

test("efectivas son las series con 1 o 2 en reserva o al límite", () => {
  assert.equal(isEffectiveSet({ effort: "ok" }), true);
  assert.equal(isEffectiveSet({ effort: "hard" }), true);
  assert.equal(isEffectiveSet({ effort: "easy" }), false);
  assert.equal(isEffectiveSet({}), false);
});

test("cuenta series efectivas por grupo desde el lunes", () => {
  const now = new Date(2026, 11, 5, 10); // sábado 5/12/2026
  assert.equal(startOfWeek(now).getDate(), 30, "lunes 30/11");
  const at = (day: number, month = 11) => new Date(2026, month, day, 18).toISOString();
  const groups: Record<string, string> = { squat: "Piernas", bench: "Pecho" };
  const result = effectiveSetsThisWeek([
    { finishedAt: at(1), sets: [{ exerciseId: "squat", effort: "hard" }, { exerciseId: "squat", effort: "ok" }, { exerciseId: "squat", effort: "easy" }, { exerciseId: "bench" }] },
    { finishedAt: at(3), sets: [{ exerciseId: "bench", effort: "ok" }, { exerciseId: "curl", effort: "ok" }] },
    { finishedAt: at(28, 10), sets: [{ exerciseId: "squat", effort: "hard" }] },
    { finishedAt: null, sets: [{ exerciseId: "squat", effort: "hard" }] },
  ], (id) => groups[id], now);
  assert.deepEqual(result, [
    { group: "Piernas", effective: 2, easy: 1, unmarked: 0 },
    { group: "Otros", effective: 1, easy: 0, unmarked: 0 },
    { group: "Pecho", effective: 1, easy: 0, unmarked: 1 },
  ]);
});

test("desde 25 repeticiones es zona 4, como en el material", () => {
  assert.equal(zoneForReps(20), 3);
  assert.equal(zoneForReps(25), 4);
  assert.equal(zoneForRange(15, 25).label.startsWith("Zona 3–4"), true);
});
