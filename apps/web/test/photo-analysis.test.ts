import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { catalogPortions, catalogSuggestions, distinctSuggestions, gramsFor, searchFoods } from "../src/nutrition/portion-review.js";
import { analyzeFoodPhoto, macrosFor, mealForHour, PhotoAnalysisError, sumMacros, type CatalogFood } from "../src/nutrition/photo-analysis.js";

const catalog = JSON.parse(readFileSync(resolve(process.cwd(), "apps/web/public/nutrition/catalog.json"), "utf8")) as CatalogFood[];

test("el catálogo local tiene entradas únicas y no lo necesita el modelo", () => {
  assert.equal(new Set(catalog.map(({ id }) => id)).size, catalog.length);
  assert.ok(catalog.length >= 150);
});

test("los macros salen del catálogo y escalan con los gramos", () => {
  const chicken = catalog.find((food) => food.id === "chicken_breast")!;
  const macros = macrosFor(chicken.per100g, 200);
  assert.equal(macros.protein, Math.round(chicken.per100g.protein! * 2 * 10) / 10);
  assert.equal(macros.kcal, Math.round(chicken.per100g.kcal! * 2));
  assert.deepEqual(sumMacros([macros, macrosFor(chicken.per100g, 0)]), macros);
});

test("normaliza regionalismos, preserva duda y conserva propuestas que requieren revisión", () => {
  const reviewed = distinctSuggestions([
    { name: "Fresas", uncertain: false }, { name: "Frutilla", uncertain: true },
    { name: "Plátano", uncertain: false }, { name: "Frijoles", uncertain: false },
    { name: "Panqueques", uncertain: false },
  ]);
  assert.deepEqual(reviewed, [
    { name: "Frutilla", uncertain: true }, { name: "Banana", uncertain: false },
    { name: "Porotos", uncertain: false }, { name: "Panqueque", uncertain: false },
  ]);
  assert.deepEqual(catalogSuggestions("Fresas", catalog).map(({ id }) => id), ["strawberry"]);
  assert.deepEqual(catalogSuggestions("Panqueques", catalog), []);
  assert.deepEqual(catalogSuggestions("pescado", catalog), []);
  assert.ok(catalogSuggestions("Carne", catalog).length > 1);
  assert.ok(searchFoods("frijoles negros", catalog).some(({ id }) => id === "black_beans"));
});

test("porciones comunes salen del catálogo con mitad opcional; nunca se elige por defecto", () => {
  const rice = catalog.find(({ id }) => id === "white_rice")!;
  const egg = catalog.find(({ id }) => id === "fried_egg")!;
  assert.deepEqual(catalogPortions(rice), [{ label: "½ taza", grams: 79 }, { label: "1 taza", grams: 158 }]);
  assert.deepEqual(catalogPortions(egg), [{ label: "1 unidad grande", grams: 46 }]);
  for (const bad of ["", "0", "NaN", "1500,1", "1e2", "⅓", "20..2"]) assert.equal(gramsFor(bad), null);
  assert.equal(gramsFor("13,8"), 13.8);
  assert.equal(gramsFor("1500"), 1500);
});

test("la comida por defecto depende de la hora", () => {
  assert.equal(mealForHour(8), "Desayuno");
  assert.equal(mealForHour(13), "Almuerzo");
  assert.equal(mealForHour(17), "Merienda");
  assert.equal(mealForHour(22), "Cena");
});

test("manda la foto con la sesión y traduce los errores del Worker", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const ok = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ foods: [{name: "mate", uncertain: true }], restantes: 4 })); }) as unknown as typeof fetch;
  const result = await analyzeFoodPhoto({ url: "https://ia.example/", token: "abc", photo: new Blob(["x"], { type: "image/jpeg" }), fetcher: ok });
  assert.deepEqual(result, { foods: [{ name: "mate", uncertain: true }], restantes: 4 });
  assert.equal(seen!.url, "https://ia.example/analizar");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Bearer abc");

  const badWorker = (async () => Response.json({ foods: [{ name: "mate", uncertain: "no" }], restantes: 8 })) as typeof fetch;
  await assert.rejects(analyzeFoodPhoto({ url: "https://ia.example", token: "abc", photo: new Blob(["x"]), fetcher: badWorker }),
    (error: unknown) => error instanceof PhotoAnalysisError && error.code === "respuesta_invalida");
  const quota = (async () => new Response(JSON.stringify({ error: "cupo_personal" }), { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(analyzeFoodPhoto({ url: "https://ia.example", token: "abc", photo: new Blob(["x"]), fetcher: quota }), (error: unknown) => error instanceof PhotoAnalysisError && error.code === "cupo_personal" && /fotos de hoy/.test(error.message));
  const offline = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
  await assert.rejects(analyzeFoodPhoto({ url: "https://ia.example", token: "abc", photo: new Blob(["x"]), fetcher: offline }), (error: unknown) => error instanceof PhotoAnalysisError && error.code === "red");
});
