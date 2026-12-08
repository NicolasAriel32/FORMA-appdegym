import assert from "node:assert/strict";
import test from "node:test";
import { defaultRestByEffort, estimateOneRepMax, formatRest, restSecondsFor, restTableFor, sanitizeRestByEffort, exerciseTimeline, nearestLoadAtOrBelow, recordSessions, stepLoad, suggestNext, tipAfterSet, type ExerciseSessionLog, type GymEquipment, type RepTarget } from "../src/overload.js";
import { computeProgression, XP_PER_RECORD } from "../src/progression.js";

// El gimnasio de referencia: mancuernas y discos reales.
const gym: GymEquipment = {
  dumbbellsKg: [2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 36, 40],
  platesKg: [2.5, 5, 10, 15, 20],
  machinePlateKg: 3.5,
};
const range: RepTarget = { sets: 3, repMin: 8, repMax: 10 };
const log = (day: number, loadKg: number, reps: number[], effort?: "easy" | "ok" | "hard"): ExerciseSessionLog => ({
  finishedAt: new Date(Date.UTC(2026, 10, day)).toISOString(),
  sets: reps.map((repetitions) => ({ loadKg, repetitions, effort })),
});

test("los saltos respetan el equipo del gimnasio", () => {
  assert.equal(stepLoad("barbell", 60, 1, gym), 65, "barra: un disco de 2,5 de cada lado");
  assert.equal(stepLoad("barbell", 60, -1, gym), 55);
  assert.equal(stepLoad("plates", 100, 1, gym), 105);
  assert.equal(stepLoad("machine", 45.5, 1, gym), 49, "pila: una placa de 3,5");
  assert.equal(stepLoad("dumbbell", 25, 1, gym), 27.5);
  assert.equal(stepLoad("dumbbell", 30, 1, gym), 36, "después de 30 viene la de 36");
  assert.equal(stepLoad("dumbbell", 36, -1, gym), 30);
  assert.equal(stepLoad("dumbbell", 26, 1, gym), 27.5, "un peso que no existe sube a la próxima real");
  assert.equal(stepLoad("dumbbell", 40, 1, gym), 40, "no hay mancuerna más pesada");
  assert.equal(stepLoad("dumbbell", 45, 1, gym), 45, "el + nunca baja el peso");
  assert.equal(stepLoad("bodyweight", 0, 1, gym), 2.5, "lastre: el disco más chico");
  assert.equal(nearestLoadAtOrBelow("dumbbell", 32.4, gym), 30);
  assert.equal(nearestLoadAtOrBelow("barbell", 90, gym), 90);
  assert.equal(nearestLoadAtOrBelow("barbell", 89, gym), 85);
});

test("sin historial pide elegir un peso dentro del rango", () => {
  const suggestion = suggestNext([], range, "barbell", gym);
  assert.equal(suggestion.kind, "first");
  assert.equal(suggestion.loadKg, null);
  assert.match(suggestion.reason, /8–10/);
});

test("si no llegó al tope en todas, mismo peso y una repetición más", () => {
  const suggestion = suggestNext([log(1, 60, [10, 10, 9], "ok")], range, "barbell", gym);
  assert.equal(suggestion.kind, "add_reps");
  assert.equal(suggestion.loadKg, 60);
  assert.equal(suggestion.reps, 10);
  assert.equal(suggestion.previous, "60 kg × 10, 10, 9");
  assert.match(suggestion.reason, /subimos a 65 kg/);
});

test("al llegar al tope en todas sin ir al límite, sube al siguiente peso real", () => {
  const barbell = suggestNext([log(1, 60, [10, 10, 10], "ok")], range, "barbell", gym);
  assert.equal(barbell.kind, "increase");
  assert.equal(barbell.loadKg, 65);
  assert.equal(barbell.reps, 8);
  assert.match(barbell.reason, /un disco de 2,5 kg de cada lado/);

  const dumbbell = suggestNext([log(1, 30, [10, 11, 10], "easy")], range, "dumbbell", gym);
  assert.equal(dumbbell.loadKg, 36);
  assert.match(dumbbell.title, /36 kg por mancuerna/);
});

test("tope alcanzado pero al límite: consolidar antes de subir", () => {
  const history = [log(1, 60, [10, 10, 10], "ok"), { finishedAt: new Date(Date.UTC(2026, 10, 3)).toISOString(), sets: [{ loadKg: 60, repetitions: 10, effort: "ok" as const }, { loadKg: 60, repetitions: 10, effort: "ok" as const }, { loadKg: 60, repetitions: 10, effort: "hard" as const }] }];
  const suggestion = suggestNext(history, range, "barbell", gym);
  assert.equal(suggestion.kind, "consolidate");
  assert.equal(suggestion.loadKg, 60);
});

test("menos series que las planificadas no cuentan como tope: pide completarlas", () => {
  const suggestion = suggestNext([log(1, 60, [10, 10], "ok")], range, "barbell", gym);
  assert.equal(suggestion.kind, "consolidate");
  assert.equal(suggestion.loadKg, 60);
  assert.match(suggestion.title, /Completá las 3 series/);
  assert.equal(suggestNext([log(1, 0, [8, 7])], { sets: 4, repMin: 4, repMax: 6 }, "bodyweight", gym).reps, 6, "nunca pide menos de lo que ya hizo");
});

test("si se pasó del tope, el texto lo dice", () => {
  assert.match(suggestNext([log(1, 10, [15, 15, 15], "ok")], { sets: 3, repMin: 8, repMax: 12 }, "dumbbell", gym).reason, /12 o más/);
});

test("por debajo del rango en la mayoría de las series, baja un escalón", () => {
  const suggestion = suggestNext([log(1, 25, [7, 6, 8], "hard")], range, "dumbbell", gym);
  assert.equal(suggestion.kind, "decrease");
  assert.equal(suggestion.loadKg, 22.5);
});

test("tres sesiones iguales sin progreso proponen una descarga del 10%", () => {
  const history = [log(1, 100, [9, 9, 8]), log(4, 100, [9, 8, 8]), log(8, 100, [9, 9, 8])];
  const suggestion = suggestNext(history, range, "barbell", gym);
  assert.equal(suggestion.kind, "deload");
  assert.equal(suggestion.loadKg, 90);
});

test("usa la última sesión aunque el historial venga desordenado", () => {
  const suggestion = suggestNext([log(9, 65, [8, 8, 8]), log(1, 60, [10, 10, 10])], range, "barbell", gym);
  assert.equal(suggestion.loadKg, 65);
  assert.equal(suggestion.kind, "add_reps");
});

test("las series de aproximación con menos peso no frenan la progresión", () => {
  const sets = [{ loadKg: 40, repetitions: 12 }, { loadKg: 60, repetitions: 10 }, { loadKg: 60, repetitions: 10 }, { loadKg: 60, repetitions: 10 }];
  const suggestion = suggestNext([{ finishedAt: "2026-11-01T10:00:00.000Z", sets }], range, "barbell", gym);
  assert.equal(suggestion.loadKg, 65);
});

test("peso corporal: al llegar al tope sugiere lastre", () => {
  const suggestion = suggestNext([log(1, 0, [10, 10, 10], "easy")], range, "bodyweight", gym);
  assert.equal(suggestion.kind, "increase");
  assert.equal(suggestion.loadKg, 2.5);
  assert.match(suggestion.title, /lastre/);
});

test("consejo inmediato después de cada serie", () => {
  assert.equal(tipAfterSet({ loadKg: 60, repetitions: 12, effort: "easy" }, range, "barbell", gym)?.tone, "up");
  assert.equal(tipAfterSet({ loadKg: 60, repetitions: 6, effort: "hard" }, range, "barbell", gym)?.tone, "down");
  assert.equal(tipAfterSet({ loadKg: 60, repetitions: 9, effort: "ok" }, range, "barbell", gym)?.tone, "good");
});

test("1RM de Epley y récords por ejercicio", () => {
  assert.equal(estimateOneRepMax(100, 1), 100);
  assert.equal(estimateOneRepMax(60, 10), 80);
  assert.equal(estimateOneRepMax(60, 15), null);
  const history = [log(1, 60, [10, 10, 10]), log(4, 65, [8, 8, 8]), log(8, 60, [9, 9, 9]), log(12, 70, [8, 8, 8])];
  const timeline = exerciseTimeline(history);
  assert.equal(timeline.unit, "kg");
  assert.deepEqual(timeline.points.map((point) => point.topLoadKg), [60, 65, 60, 70]);
  assert.equal(recordSessions(history).length, 2, "65×8 y 70×8 superan lo anterior; la primera sesión no cuenta");
});

test("los récords suman XP en la progresión", () => {
  const session = (day: number, loadKg: number) => ({ status: "finished_local", finishedAt: new Date(Date.UTC(2020, 0, day)).toISOString(), sets: [{ exerciseId: "bench", loadKg, repetitions: 8 }] });
  const withRecord = computeProgression([session(1, 60), session(5, 65)], Date.UTC(2020, 0, 6));
  const without = computeProgression([session(1, 65), session(5, 60)], Date.UTC(2020, 0, 6));
  assert.equal(withRecord.records, 1);
  assert.equal(without.records, 0);
  assert.equal(withRecord.xp - without.xp, XP_PER_RECORD);
});

test("rangos altos y ejercicios sin peso también tienen curva y récords", () => {
  const highReps = [log(1, 20, [15, 15, 14]), log(5, 20, [15, 15, 15]), log(9, 22.5, [13, 12, 12])];
  const timeline = exerciseTimeline(highReps);
  assert.equal(timeline.unit, "kg");
  assert.equal(timeline.points.length, 3, "series de 15 cuentan para el progreso personal");
  assert.equal(recordSessions(highReps).length, 1);

  const pullups = [log(1, 0, [6, 5, 5]), log(5, 0, [8, 7, 6]), log(9, 0, [7, 7, 7])];
  const reps = exerciseTimeline(pullups);
  assert.equal(reps.unit, "reps");
  assert.deepEqual(reps.points.map((point) => point.value), [6, 8, 7]);
  assert.equal(recordSessions(pullups).length, 1);
});

test("el descanso depende de cuánto quedó en reserva", () => {
  assert.equal(restSecondsFor("easy"), 120, "sobraban 3 o más: 2 minutos");
  assert.equal(restSecondsFor("ok"), 210, "quedaban 1 o 2: 3 minutos y medio");
  assert.equal(restSecondsFor("hard"), 300, "al límite: 5 minutos");
  assert.equal(restSecondsFor("ok", { easy: 90, ok: 180, hard: 360 }), 180, "respeta lo que ajustó la persona");
  assert.equal(formatRest(210), "3:30");
  assert.equal(formatRest(300), "5:00");
});

test("los tiempos de descanso guardados se sanean", () => {
  assert.deepEqual(sanitizeRestByEffort(null), defaultRestByEffort);
  assert.deepEqual(sanitizeRestByEffort({ easy: "x", ok: 5, hard: 99999 }), { easy: 120, ok: 30, hard: 600 });
  assert.deepEqual(sanitizeRestByEffort({ easy: 100, ok: 200, hard: 290 }), { easy: 105, ok: 195, hard: 285 });
});

test("los accesorios descansan un 30 % menos", () => {
  assert.deepEqual(restTableFor(defaultRestByEffort, true), { easy: 90, ok: 150, hard: 210 });
  assert.deepEqual(restTableFor(defaultRestByEffort, false), defaultRestByEffort);
  assert.equal(restSecondsFor("easy", { easy: 30, ok: 60, hard: 90 }, true), 30, "nunca menos de 30 s");
});

test("la sugerencia de la próxima serie devuelve un ajuste aplicable sin registrar la serie", () => {
  const target = { sets: 3, repMin: 8, repMax: 12 };
  const up = tipAfterSet({ loadKg: 15, repetitions: 13, effort: "easy" }, target, "dumbbell", gym);
  assert.deepEqual(up?.adjustment, { loadKg: stepLoad("dumbbell", 15, 1, gym), repetitions: 8 });
  const down = tipAfterSet({ loadKg: 60, repetitions: 6, effort: "hard" }, target, "barbell", gym);
  assert.deepEqual(down?.adjustment, { loadKg: stepLoad("barbell", 60, -1, gym), repetitions: 8 });
  assert.equal(tipAfterSet({ loadKg: 15, repetitions: 12, effort: "hard" }, target, "dumbbell", gym)?.adjustment, undefined);
});

test("no ofrece una mancuerna de cero kilos como si existiera", () => {
  const target = { sets: 3, repMin: 8, repMax: 12 };
  const tip = tipAfterSet({ loadKg: 5, repetitions: 6, effort: "hard" }, target, "dumbbell", { ...gym, dumbbellsKg: [5, 10] });
  assert.equal(tip?.adjustment, undefined);
});
