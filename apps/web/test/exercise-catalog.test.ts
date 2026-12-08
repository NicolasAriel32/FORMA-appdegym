import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { demoExercises, demonstrationFor, demonstrationRules } from "../src/exerciseCatalog.js";

const mediaRoot = resolve(process.cwd(), "apps/web/public/media/exercises");
const repetitionSource = readFileSync(resolve(process.cwd(), "apps/web/src/ExerciseRepetition.tsx"), "utf8");

// Ejercicios ya cargados que esperan sus 3 poses: sacalos de acá cuando se sume la animación.
const pendingAnimation = new Set(["demo-farmer"]);

test("cada ejercicio demo tiene una animación asociada", () => {
  for (const exercise of demoExercises) {
    if (pendingAnimation.has(exercise.id)) continue;
    assert.ok(demonstrationFor(exercise), `${exercise.name} no tiene animación`);
  }
});

test("la caminata de granjero está en el catálogo, sin animación todavía, y cae en Espalda", async () => {
  const { muscleGroupFor } = await import("../src/exerciseCatalog.js");
  const farmer = demoExercises.find((exercise) => exercise.id === "demo-farmer");
  assert.ok(farmer);
  assert.equal(farmer.name, "Caminata de granjero");
  assert.equal(demonstrationFor(farmer), undefined, "sin animación: la app muestra la tarjeta de color");
  assert.equal(muscleGroupFor(farmer), "Espalda");
  assert.ok(farmer.education.instructions.includes("metros"));
  for (const exercise of demoExercises) {
    if (pendingAnimation.has(exercise.id)) assert.equal(demonstrationFor(exercise), undefined, `${exercise.name} ya tiene animación: sacalo de pendingAnimation`);
  }
});

test("los ids de ejercicios demo y las animaciones no se repiten", () => {
  assert.equal(new Set(demoExercises.map((exercise) => exercise.id)).size, demoExercises.length);
  assert.equal(new Set(demonstrationRules.map((rule) => rule.key)).size, demonstrationRules.length);
});

test("los nombres que vienen del catálogo real se asocian a la animación correcta", () => {
  const byName = (name: string) => demonstrationFor({ id: "api-123", name });
  assert.equal(byName("Sentadilla trasera con barra"), "squat");
  assert.equal(byName("Peso muerto rumano"), "deadlift");
  assert.equal(byName("Peso muerto"), "conventional");
  assert.equal(byName("Press banca plano"), "bench");
  assert.equal(byName("Press inclinado con mancuernas"), "incline");
  assert.equal(byName("Curl con barra"), "bbcurl");
  assert.equal(byName("Curl martillo"), "hammer");
  assert.equal(byName("Jalón al pecho"), "pulldown");
  assert.equal(byName("Remo con barra"), "row");
  assert.equal(byName("Remo sentado en polea"), "cablerow");
  assert.equal(byName("Apertura en máquina"), "pecdeck");
  assert.equal(byName("Aperturas en pec deck"), "pecdeck");
  assert.equal(byName("Contractora"), "pecdeck");
  assert.equal(byName("Aperturas con mancuernas"), undefined);
  assert.equal(byName("Sentadilla sissy"), "sissy");
  assert.equal(byName("Sissy squat en máquina"), "sissy");
  assert.equal(byName("Sentadillas doble con mancuerna"), "dblsquat");
  assert.equal(byName("Sentadilla doble"), "dblsquat");
  assert.equal(byName("Sentadilla búlgara"), "bulgarian");
  assert.equal(byName("Búlgaras con mancuernas"), "bulgarian");
  assert.equal(byName("Bulgarian split squat"), "bulgarian");
  assert.equal(byName("Sentadilla bulgara con banco y step"), "bulgarian");
  assert.equal(byName("Split squat"), "lunge");
  assert.equal(byName("Sentadilla goblet"), undefined);
  assert.equal(byName("Sentadilla trasera con barra"), "squat");
  assert.equal(byName("Ejercicio inventado"), undefined);
});

test("cada animación usada en la app tiene video, portada y metadatos", () => {
  const folders = [...repetitionSource.matchAll(/folder: "\/media\/exercises\/([a-z0-9-]+)"/g)].map((match) => match[1]!);
  assert.ok(folders.length >= demonstrationRules.length, "faltan carpetas de media en ExerciseRepetition");
  for (const folder of folders) {
    for (const file of ["repetition-pilot.mp4", "poster.webp", "metadata.json"]) {
      assert.ok(existsSync(resolve(mediaRoot, folder, file)), `${folder}/${file} no existe`);
    }
    const metadata = JSON.parse(readFileSync(resolve(mediaRoot, folder, "metadata.json"), "utf8")) as { status?: string; targetMuscles?: unknown[] };
    assert.ok(Array.isArray(metadata.targetMuscles) && metadata.targetMuscles.length > 0, `${folder} sin músculos principales`);
  }
  assert.ok(readdirSync(mediaRoot).length > 0);
});

test("every exercise photo exists and the service worker can save it offline", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const { resolve: resolvePath } = await import("node:path");
  const { exercisePhotoFor } = await import("../src/ExerciseRepetition.js");
  const { demonstrationRules: rules } = await import("../src/exerciseCatalog.js");
  const worker = readFileSync(resolvePath(process.cwd(), "apps/web/public/sw.js"), "utf8");
  const photos = rules.map((rule) => exercisePhotoFor(rule.key)).filter((path): path is string => path !== undefined);
  assert.ok(photos.length >= 22);
  for (const path of photos) {
    assert.ok(existsSync(resolvePath(process.cwd(), `apps/web/public${path}`)), path);
    assert.ok(worker.includes(`"${path}"`), `sw.js no guarda ${path}`);
  }
  assert.equal((worker.match(/photo\.webp"/g) ?? []).length, photos.length);
});
