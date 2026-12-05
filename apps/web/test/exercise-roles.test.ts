import assert from "node:assert/strict";
import test from "node:test";
import { demoExercises } from "../src/exerciseCatalog.js";
import { roleFor, roleLabelFor } from "../src/exerciseRoles.js";
import { alternativesFor } from "../../../packages/domain/src/exercise-role.js";

test("todos los ejercicios del catálogo tienen tipo", () => {
  for (const exercise of demoExercises) assert.ok(roleFor(exercise), `${exercise.name} sin tipo`);
});

test("los seis básicos del material están clasificados como básicos", () => {
  for (const name of ["Sentadilla con barra", "Press banca plano", "Peso muerto convencional", "Press militar con barra", "Dominadas"]) {
    assert.equal(roleFor({ id: "", name })?.role, "basic", name);
  }
  assert.equal(roleLabelFor({ id: "", name: "Peso muerto rumano" }), "Secundario · Cadera dominante");
  assert.equal(roleLabelFor({ id: "x", name: "Curl martillo" }), "Accesorio · Bíceps");
});

test("si la prensa está ocupada, ofrece ejercicios de rodilla dominante", () => {
  const legpress = demoExercises.find((exercise) => exercise.id === "demo-legpress")!;
  const names = alternativesFor(roleFor(legpress)!, legpress.id, demoExercises, (exercise) => exercise.id, roleFor).map((exercise) => exercise.name);
  assert.ok(names.includes("Sentadilla búlgara con mancuernas"));
  assert.ok(names.includes("Sentadilla con barra"));
  assert.ok(!names.includes("Prensa 45°"));
  assert.ok(!names.some((name) => /curl|press banca/i.test(name)));
});
