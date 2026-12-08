import assert from "node:assert/strict";
import test from "node:test";
import { activeSessionKey, clearActiveSession, countSets, readActiveSession, saveActiveSession, type StoredActiveSession } from "../src/activeSession.js";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

const session: StoredActiveSession = {
  name: "Pecho y hombro",
  startedAt: "2026-12-03T10:00:00.000Z",
  exerciseIndex: 1,
  exercises: [
    { id: "demo-bench", name: "Press banca plano", muscle: "Pecho", color: "blue", targetSets: 3, repMin: 8, repMax: 10 },
    { id: "demo-incline", name: "Press inclinado", muscle: "Pecho alto", color: "blue" },
  ],
  setsByExercise: { "demo-bench": [{ id: "a", loadKg: 60, repetitions: 10, effort: "ok" }, { id: "b", loadKg: 60, repetitions: 9, effort: "hard" }] },
};

test("guarda y retoma la sesión en curso tal cual", () => {
  const storage = memoryStorage();
  saveActiveSession(session, storage);
  assert.deepEqual(readActiveSession(storage), session);
  assert.equal(countSets(session), 2);
  clearActiveSession(storage);
  assert.equal(readActiveSession(storage), null);
});

test("descarta datos rotos sin romper la app", () => {
  const storage = memoryStorage();
  storage.setItem(activeSessionKey, "{roto");
  assert.equal(readActiveSession(storage), null);
  storage.setItem(activeSessionKey, JSON.stringify({ ...session, exercises: [] }));
  assert.equal(readActiveSession(storage), null, "sin ejercicios no hay sesión para retomar");
});

test("limpia series inválidas y corrige un índice fuera de rango", () => {
  const storage = memoryStorage();
  storage.setItem(activeSessionKey, JSON.stringify({
    ...session,
    exerciseIndex: 9,
    setsByExercise: { "demo-bench": [{ id: "a", loadKg: 60, repetitions: 10, effort: "raro" }, { id: "x", loadKg: -5, repetitions: 3 }], "demo-incline": "nada" },
  }));
  const restored = readActiveSession(storage);
  assert.equal(restored?.exerciseIndex, 1);
  assert.deepEqual(restored?.setsByExercise, { "demo-bench": [{ id: "a", loadKg: 60, repetitions: 10 }] });
});

import { isIos, shouldShowInstall } from "../src/InstallCard.js";

test("el aviso de instalar se pospone una semana y reconoce iPhone", () => {
  const now = Date.UTC(2026, 11, 10);
  assert.equal(shouldShowInstall(null, now), true);
  assert.equal(shouldShowInstall(String(now - 2 * 24 * 60 * 60 * 1000), now), false);
  assert.equal(shouldShowInstall(String(now - 8 * 24 * 60 * 60 * 1000), now), true);
  assert.equal(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), true);
  assert.equal(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true, "iPad se presenta como Mac con pantalla táctil");
  assert.equal(isIos("Mozilla/5.0 (Linux; Android 14)", 5), false);
});

test("avisa si el navegador no puede guardar el borrador", () => {
  const storage = memoryStorage();
  assert.equal(saveActiveSession(session, storage), true);
  assert.equal(saveActiveSession({ ...session, exerciseIndex: 0 }, { setItem() { throw new Error("quota"); } }), false);
  assert.equal(readActiveSession(storage)?.exerciseIndex, 1);
});
