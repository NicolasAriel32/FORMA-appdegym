import assert from "node:assert/strict";
import test from "node:test";
import { alternativesFor, describeRole, isRoleOrdered, sortByRole, type RoleInfo } from "../src/exercise-role.js";

const roles: Record<string, RoleInfo> = {
  squat: { role: "basic", pattern: "knee" },
  bulgarian: { role: "secondary", pattern: "knee" },
  legpress: { role: "secondary", pattern: "knee" },
  legext: { role: "accessory", focus: "quads", pattern: "knee" },
  sissy: { role: "secondary", pattern: "knee" },
  bench: { role: "basic", pattern: "hpush" },
  dbcurl: { role: "accessory", focus: "biceps" },
  hammer: { role: "accessory", focus: "biceps" },
};
const roleOf = (id: string) => roles[id];
const same = (id: string) => id;

test("describe el tipo y el patrón", () => {
  assert.equal(describeRole(roles.squat!), "Básico · Rodilla dominante");
  assert.equal(describeRole(roles.dbcurl!), "Accesorio · Bíceps");
});

test("ordena básicos, secundarios y accesorios sin mezclar el orden propio de cada grupo", () => {
  const plan = ["legext", "bulgarian", "squat", "legpress", "bench"];
  assert.deepEqual(sortByRole(plan, roleOf), ["squat", "bench", "bulgarian", "legpress", "legext"]);
  assert.equal(isRoleOrdered(plan, roleOf), false);
  assert.equal(isRoleOrdered(["squat", "bench", "legpress", "legext"], roleOf), true);
  assert.deepEqual(sortByRole(["unknown", "squat"], roleOf), ["squat", "unknown"], "lo que no se conoce va al final");
});

test("un básico se reemplaza por ejercicios de su mismo patrón", () => {
  const all = Object.keys(roles);
  assert.deepEqual(alternativesFor(roles.squat!, "squat", all, same, roleOf), ["bulgarian", "legpress", "sissy"]);
  assert.deepEqual(alternativesFor(roles.legpress!, "legpress", all, same, roleOf), ["bulgarian", "sissy", "squat"], "primero los del mismo tipo");
});

test("un accesorio se reemplaza por otro del mismo músculo y después por secundarios de su patrón", () => {
  const all = Object.keys(roles);
  assert.deepEqual(alternativesFor(roles.dbcurl!, "dbcurl", all, same, roleOf), ["hammer"]);
  assert.deepEqual(alternativesFor(roles.legext!, "legext", all, same, roleOf), ["bulgarian", "legpress", "sissy"]);
});
