import assert from "node:assert/strict";
import test from "node:test";
import { BackupError, collectBackup, parseBackup, restoreBackup } from "../src/backup.js";

function storageWith(entries: Record<string, string>) {
  const values = new Map(Object.entries(entries));
  return {
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    values,
  };
}

const session = (id: string, day: number) => ({ id, finishedAt: `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`, sets: [] });

test("la copia lleva solo datos de FORMA y nada propio del teléfono ni de la cuenta", () => {
  const storage = storageWith({
    "forma.history.v1": JSON.stringify([session("a", 1)]),
    "forma.profile.v1": "{}",
    "forma.client-instance.u1": "abc",
    "forma.active-session.v1": "{}",
    "sb-tdujzupsvzxrrbnhmtoj-auth-token": "secreto",
  });
  const backup = collectBackup(storage, new Date("2026-12-03T10:00:00Z"));
  assert.deepEqual(Object.keys(backup.data).sort(), ["forma.history.v1", "forma.profile.v1"]);
  assert.equal(backup.exportedAt, "2026-12-03T10:00:00.000Z");
});

test("restaurar suma entrenamientos sin duplicar y no pisa los nuevos", () => {
  const phone = storageWith({ "forma.history.v1": JSON.stringify([session("a", 1), session("c", 20)]), "forma.gym.v1": "viejo" });
  const backup = parseBackup(JSON.stringify({ app: "FORMA", version: 1, exportedAt: "x", data: {
    "forma.history.v1": JSON.stringify([session("a", 1), session("b", 10)]),
    "forma.gym.v1": "de la copia",
    "sb-auth": "no",
  } }));
  const summary = restoreBackup(backup, phone);
  assert.equal(summary.sessions, 3);
  assert.deepEqual(JSON.parse(phone.getItem("forma.history.v1")!).map((item: { id: string }) => item.id), ["a", "b", "c"]);
  assert.equal(phone.getItem("forma.gym.v1"), "de la copia");
  assert.equal(phone.getItem("sb-auth"), null, "nunca escribe claves ajenas a FORMA");
});

test("rechaza archivos que no son copias de FORMA", () => {
  assert.throws(() => parseBackup("hola"), BackupError);
  assert.throws(() => parseBackup(JSON.stringify({ app: "Otra", version: 1, data: {} })), BackupError);
  assert.throws(() => parseBackup(JSON.stringify({ app: "FORMA", version: 2, data: { "forma.x": "1" } })), /versión más nueva/);
  assert.throws(() => parseBackup(JSON.stringify({ app: "FORMA", version: 1, data: { "otra.clave": "1" } })), /vacía/);
});
