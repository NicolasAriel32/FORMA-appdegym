// Regenera el catálogo nutricional en borrador:
//   1. traduce al español las medidas caseras (el original queda en label_en),
//   2. suma los alimentos de catalog-additions.json,
//   3. recalcula el control 4/4/9 y el informe de calidad.
// Uso: node tools/nutrition/build-catalog.mjs
// Es idempotente: se puede correr varias veces sin duplicar nada.
import { readFileSync, writeFileSync } from "node:fs";
import { translateMeasureLabel } from "./measure-labels.mjs";

const dir = new URL("../../database/nutrition/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const catalog = read("catalog-draft.json");
const additions = read("catalog-additions.json");
const oldReport = read("catalog-quality-report.json");

const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fiber"];
const ATWATER_LIMIT = 0.15;

function atwaterError(n) {
  if (NUTRIENTS.some((k) => n[k] === null || n[k] === undefined) || !n.kcal) return null;
  return Math.round((Math.abs(4 * n.protein + 4 * n.carbs + 9 * n.fat - n.kcal) / n.kcal) * 10000) / 10000;
}

const byId = new Map(catalog.map((food) => [food.id, food]));
for (const food of additions.foods) byId.set(food.id, structuredClone(food));
for (const [id, name] of Object.entries(additions.renames ?? {})) {
  const food = byId.get(id);
  if (!food) throw new Error("rename_unknown_id:" + id);
  food.name = name;
}

const foods = [...byId.values()];
const errors = [];
for (const food of foods) {
  if (!/^[a-z0-9_]+$/.test(food.id)) errors.push(food.id + ": id inválido");
  for (const key of NUTRIENTS) {
    const v = food.per100g[key];
    const max = key === "kcal" ? 1000 : 100;
    if (v !== null && !(typeof v === "number" && v >= 0 && v <= max)) errors.push(food.id + ": " + key + " fuera de rango");
  }
  food.measures = food.measures.map((m) => {
    if (!(typeof m.grams === "number" && m.grams > 0)) errors.push(food.id + ": medida sin gramos");
    const en = m.label_en ?? m.label;
    return { label: translateMeasureLabel(en, food.id), label_en: en, grams: m.grams };
  });
  const delta = atwaterError(food.per100g);
  const missing = NUTRIENTS.some((k) => food.per100g[k] === null);
  food.review = {
    ...food.review,
    atwater_relative_error: delta,
    flag: missing ? "missing_nutrient" : delta !== null && delta > ATWATER_LIMIT ? "atwater_review" : "provisional",
  };
}
if (errors.length) throw new Error("Catálogo inválido:\n" + errors.join("\n"));

const counts = { rows: foods.length, unique: new Set(foods.map((f) => f.id)).size, withMeasures: foods.filter((f) => f.measures.length).length, flags: {}, needsFdcCheck: foods.filter((f) => f.review.needs_fdc_check).length };
for (const f of foods) counts.flags[f.review.flag] = (counts.flags[f.review.flag] ?? 0) + 1;
const report = {
  counts,
  flagged: foods.filter((f) => f.review.flag !== "provisional").map((f) => ({ id: f.id, flag: f.review.flag, delta: f.review.atwater_relative_error })),
  needs_fdc_check: foods.filter((f) => f.review.needs_fdc_check).map((f) => f.id),
  pending_foods: additions.pending,
  source_blobs: oldReport.source_blobs,
};

writeFileSync(new URL("catalog-draft.json", dir), JSON.stringify(foods, null, 2) + "\n");
writeFileSync(new URL("catalog-quality-report.json", dir), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(counts));
