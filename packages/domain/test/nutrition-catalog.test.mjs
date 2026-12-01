import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const catalog = JSON.parse(readFileSync(new URL("../../../database/nutrition/catalog-draft.json", import.meta.url), "utf8"));
const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fiber"];

test("catálogo: IDs únicos y con formato válido", () => {
  const ids = catalog.map((food) => food.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9_]+$/);
});

test("catálogo: nutrientes en rango; un dato faltante queda null, nunca se inventa un 0", () => {
  for (const food of catalog) for (const key of NUTRIENTS) {
    const value = food.per100g[key];
    assert.ok(value === null || (typeof value === "number" && value >= 0 && value <= (key === "kcal" ? 1000 : 100)), food.id + "." + key);
  }
});

test("catálogo: todas las medidas caseras están en español y conservan el original de USDA", () => {
  const english = /\b(cup|cups|tbsp|tsp|tablespoon|oz|slice|slices|large|medium|small|piece|package|inch|dia|long|thick|whole|chopped|fillet)\b|"/;
  for (const food of catalog) for (const measure of food.measures) {
    assert.ok(!english.test(measure.label), food.id + ": " + measure.label);
    assert.equal(typeof measure.label_en, "string", food.id + ": falta label_en");
    assert.ok(measure.grams > 0, food.id + ": " + measure.label);
  }
});

test("catálogo: incluye los básicos argentinos agregados y quedan marcados para verificar en FDC", () => {
  for (const id of ["sunflower_oil", "dulce_de_leche", "bread_crumbs"]) {
    const food = catalog.find((f) => f.id === id);
    assert.ok(food, id);
    assert.equal(food.review.needs_fdc_check, true, id);
    const { protein, carbs, fat, kcal } = food.per100g;
    assert.ok(Math.abs(4 * protein + 4 * carbs + 9 * fat - kcal) / kcal < 0.15, id + " no pasa el control 4/4/9");
  }
});
