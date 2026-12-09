import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { analyzeFoodPhoto, macrosFor, mealForHour, PhotoAnalysisError, sumMacros, toDetectedFoods, type CatalogFood } from "../src/nutrition/photo-analysis.js";

const catalog = JSON.parse(readFileSync(resolve(process.cwd(), "apps/web/public/nutrition/catalog.json"), "utf8")) as CatalogFood[];

test("la tabla de la app tiene los mismos alimentos que ve la IA", () => {
  const worker = readFileSync(resolve(process.cwd(), "apps/nutrition-ai-worker/src/catalog.mjs"), "utf8");
  const ids = JSON.parse(worker.slice(worker.indexOf("["), worker.lastIndexOf("]") + 1)) as Array<{ id: string }>;
  assert.deepEqual(catalog.map((food) => food.id), ids.map((food) => food.id));
  assert.ok(catalog.length >= 150);
});

test("los macros salen del catálogo y escalan con los gramos", () => {
  const chicken = catalog.find((food) => food.id === "chicken_breast")!;
  const macros = macrosFor(chicken.per100g, 200);
  assert.equal(macros.protein, Math.round(chicken.per100g.protein! * 2 * 10) / 10);
  assert.equal(macros.kcal, Math.round(chicken.per100g.kcal! * 2));
  assert.deepEqual(sumMacros([macros, macrosFor(chicken.per100g, 0)]), macros);
});

test("ignora alimentos que la app no conoce y redondea los gramos", () => {
  const foods = toDetectedFoods({ items: [{ food_id: "chicken_breast", grams: 149.6, min: 120, max: 180 }, { food_id: "inventado", grams: 10, min: 5, max: 20 }] }, catalog);
  assert.equal(foods.length, 1);
  assert.equal(foods[0]!.grams, 150);
});

test("la comida por defecto depende de la hora", () => {
  assert.equal(mealForHour(8), "Desayuno");
  assert.equal(mealForHour(13), "Almuerzo");
  assert.equal(mealForHour(17), "Merienda");
  assert.equal(mealForHour(22), "Cena");
});

test("manda la foto con la sesión y traduce los errores del Worker", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ status: "ok", items: [], questions: [], unknown_foods: ["mate"], restantes: 4 })); }) as unknown as typeof fetch;
  const result = await analyzeFoodPhoto({ url: "https://ia.example/", token: "abc", photo: new Blob(["x"], { type: "image/jpeg" }), fetcher: ok });
  assert.equal(result.restantes, 4);
  assert.equal(seen!.url, "https://ia.example/analizar");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Bearer abc");

  const quota = (async () => new Response(JSON.stringify({ error: "cupo_personal" }), { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(analyzeFoodPhoto({ url: "https://ia.example", token: "abc", photo: new Blob(["x"]), fetcher: quota }), (error: unknown) => error instanceof PhotoAnalysisError && error.code === "cupo_personal" && /fotos de hoy/.test(error.message));
  const offline = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
  await assert.rejects(analyzeFoodPhoto({ url: "https://ia.example", token: "abc", photo: new Blob(["x"]), fetcher: offline }), (error: unknown) => error instanceof PhotoAnalysisError && error.code === "red");
});
