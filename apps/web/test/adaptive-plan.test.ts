import test from "node:test";
import assert from "node:assert/strict";
import { adaptWorkout, type AdaptiveCandidate } from "../src/workout/adaptive-plan.js";

function exercise(id: string, equipment: AdaptiveCandidate["equipment"], role: AdaptiveCandidate["role"], sets = 3, equipmentLabel = ""): AdaptiveCandidate {
  return { exercise: { id, name: id, color: "violet", muscle: "" }, equipment, role, equipmentLabel, target: { sets, repMin: 8, repMax: 12 }, restSeconds: 120 };
}
const bench = exercise("Banco", "barbell", { role: "basic", pattern: "hpush" }, 4);
const dumbbells = exercise("Inclinado con mancuernas", "dumbbell", { role: "secondary", pattern: "hpush" });
const side = exercise("Elevaciones laterales", "dumbbell", { role: "accessory", focus: "side-delts" });
const barCurl = exercise("Curl con barra", "barbell", { role: "accessory", focus: "biceps" });
const dumbbellCurl = exercise("Curl con mancuerna", "dumbbell", { role: "accessory", focus: "biceps" }, 4);

test("equipo restringido: sustituye por el mismo patrón o foco y no modifica la plantilla", () => {
  const plan = adaptWorkout([bench, barCurl, side], [side, dumbbellCurl, dumbbells], "dumbbells", null);
  assert.deepEqual(plan.rows.map(({ exercise: item }) => item.id), [dumbbells.exercise.id, dumbbellCurl.exercise.id, side.exercise.id]);
  assert.equal(plan.rows[1]?.exercise.targetSets, 3);
  assert.equal(plan.rows[1]?.exercise.progressionSets, 4);
  assert.deepEqual(plan.omitted, []);
  assert.equal(bench.target.sets, 4);
  assert.equal(bench.exercise.targetSets, undefined);
});

test("sin variante compatible no inventa un sustituto ni reutiliza un ejercicio ya planeado", () => {
  const plan = adaptWorkout([bench, dumbbells, barCurl], [dumbbells, side], "dumbbells", null);
  assert.deepEqual(plan.rows.map(({ exercise: item }) => item.id), [dumbbells.exercise.id]);
  assert.deepEqual(plan.omitted.map(({ reason }) => reason), ["equipment", "equipment"]);
  const empty = adaptWorkout([bench], [side], "dumbbells", null);
  assert.equal(empty.fits, false);
});

test("las restricciones de máquinas usan además el nombre y el equipo real", () => {
  const sissy = exercise("Sentadilla sissy en máquina", "bodyweight", { role: "secondary", pattern: "knee" }, 3, "Banco de sentadilla sissy");
  const assist = exercise("Dominadas asistidas", "bodyweight", { role: "secondary", pattern: "vpull" });
  const normal = exercise("Dominadas", "bodyweight", { role: "basic", pattern: "vpull" }, 3, "Barra de dominadas");
  const plan = adaptWorkout([sissy, assist], [normal, sissy], "no-machines", null);
  assert.deepEqual(plan.rows.map(({ exercise: item }) => item.id), ["Dominadas"]);
  assert.deepEqual(plan.omitted.map(({ exercise: item }) => item.id), [sissy.exercise.id]);
});

test("el tiempo recorta accesorios primero y no baja la exigencia para recomendar progresión", () => {
  const plan = adaptWorkout([bench, side], [], "all", 15);
  assert.equal(plan.fits, true);
  assert.ok(plan.minutes <= 15);
  assert.equal(plan.rows[0]?.exercise.id, bench.exercise.id);
  assert.equal(plan.rows[0]?.exercise.progressionSets, 4);
  assert.ok((plan.rows[0]?.exercise.targetSets ?? 0) < 4);
  assert.equal(plan.rows[0]?.candidate.restSeconds, 120);
  assert.deepEqual(plan.omitted.map(({ reason }) => reason), ["time"]);
  assert.equal(adaptWorkout([bench], [], "all", 1).fits, false);
});
