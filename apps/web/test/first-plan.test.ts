import assert from "node:assert/strict";
import test from "node:test";
import { demoExercises } from "../src/exerciseCatalog.js";
import { buildStarterPlans, dayOptions, estimateMinutes, experienceOptions, goalOptions, nextPlanIndex, readProfile, relativeDay, summarizeWeek } from "../src/firstPlan.js";

const memory = (value: unknown) => ({ getItem: () => (value === undefined ? null : JSON.stringify(value)) });

test("cada combinación de respuestas arma un plan con ejercicios que existen y sin repetir", () => {
  for (const goal of goalOptions) for (const experience of experienceOptions) for (const days of dayOptions) {
    const plans = buildStarterPlans(goal.value, experience.value, days);
    assert.equal(plans.length, days <= 3 ? 1 : 2);
    for (const plan of plans) {
      assert.ok(plan.exerciseIds.length >= 5, plan.name);
      assert.equal(new Set(plan.exerciseIds).size, plan.exerciseIds.length, plan.name);
      for (const id of plan.exerciseIds) assert.ok(demoExercises.some((exercise) => exercise.id === id), `${plan.name}: ${id} no existe`);
      assert.ok(plan.name.endsWith(goal.short));
    }
  }
});

test("quien empieza recibe máquinas y no sentadilla con barra", () => {
  const ids = buildStarterPlans("muscle", "beginner", 4).flatMap((plan) => plan.exerciseIds);
  assert.ok(!ids.includes("demo-squat"));
  assert.ok(ids.includes("demo-legpress"));
});

test("el plan que toca hoy alterna según la última sesión", () => {
  const names = ["Tren inferior · Fuerza", "Tren superior · Fuerza"];
  assert.equal(nextPlanIndex(names, []), 0);
  assert.equal(nextPlanIndex(names, [{ planName: names[0]!, finishedAt: "2026-12-01T10:00:00Z" }]), 1);
  assert.equal(nextPlanIndex(names, [
    { planName: names[1]!, finishedAt: "2026-12-02T10:00:00Z" },
    { planName: names[0]!, finishedAt: "2026-12-01T10:00:00Z" },
  ]), 0);
  assert.equal(nextPlanIndex([], []), -1);
});

test("el resumen de la semana solo cuenta sesiones terminadas desde el lunes", () => {
  const now = new Date(2026, 11, 3, 12); // jueves 3 de diciembre
  const session = (day: number, status = "finished_local") => ({
    id: `s${day}`, ownerId: "device", status, createdAt: "", startedAt: null,
    finishedAt: new Date(2026, 11, day, 9).toISOString(), planName: `Plan ${day}`,
    sets: [{ id: "x", exerciseId: "demo-squat", loadKg: 100, repetitions: 5, createdAt: "" }],
  }) as never;
  const week = summarizeWeek([session(-1) /* 29 de noviembre: semana anterior */, session(1), session(2), session(2, "in_progress")], now);
  assert.equal(week.sessions, 2);
  assert.equal(week.volumeKg, 1000);
  assert.equal(week.last?.planName, "Plan 2");
  assert.equal(summarizeWeek([], now).total, 0);
});

test("el perfil guardado se valida antes de usarlo", () => {
  assert.equal(readProfile(memory(undefined)), null);
  assert.deepEqual(readProfile(memory({ skipped: true })), { skipped: true });
  assert.equal(readProfile(memory({ goal: "magia", experience: "beginner", days: 3 })), null);
  assert.deepEqual(readProfile(memory({ goal: "fat", experience: "advanced", days: 4, planIds: ["a", 2] })), { goal: "fat", experience: "advanced", days: 4, planIds: ["a"] });
});

test("textos de tiempo y duración", () => {
  const now = new Date(2026, 11, 3, 12);
  assert.equal(relativeDay(new Date(2026, 11, 3, 8).toISOString(), now), "hoy");
  assert.equal(relativeDay(new Date(2026, 11, 2, 23).toISOString(), now), "ayer");
  assert.equal(relativeDay(new Date(2026, 10, 29, 10).toISOString(), now), "hace 4 días");
  assert.equal(estimateMinutes(6), 50);
});
