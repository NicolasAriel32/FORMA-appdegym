// Arma los archivos que salen del catálogo de alimentos:
//   apps/nutrition-ai-worker/src/catalog.mjs   IDs y nombres que ve el modelo
//   apps/nutrition-ai-worker/worker.js         Worker en un solo archivo, listo para pegar en Cloudflare
//   apps/web/public/nutrition/catalog.json     valores por 100 g que usa la app para calcular macros
// Uso: npm run worker:nutrition:build   (es idempotente)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const write = (path, text) => { mkdirSync(new URL(".", new URL(path, root)), { recursive: true }); writeFileSync(new URL(path, root), text); };

const catalog = JSON.parse(read("database/nutrition/catalog-draft.json"));
const forModel = catalog.map((food) => ({ id: food.id, name: food.name }));
write("apps/nutrition-ai-worker/src/catalog.mjs", `// Generado por tools/nutrition/build-worker.mjs desde database/nutrition/catalog-draft.json. No editar a mano.\nexport const CATALOG = ${JSON.stringify(forModel)};\n`);

const forApp = catalog.map((food) => ({ id: food.id, name: food.name, per100g: food.per100g, measures: food.measures.map((measure) => ({ label: measure.label, grams: measure.grams })) }));
write("apps/web/public/nutrition/catalog.json", JSON.stringify(forApp));

const strip = (code) => code.replace(/^import .*$/gm, "").replace(/^export (?!default)/gm, "");
const bundle = [
  "// FORMA · Worker de reconocimiento de comida por foto (un solo archivo).",
  "// Generado por tools/nutrition/build-worker.mjs. Para cambiarlo, editá apps/nutrition-ai-worker/src y volvé a correr npm run worker:nutrition:build.",
  strip(read("packages/domain/src/nutrition-engine.mjs")),
  strip(read("apps/nutrition-ai-worker/src/catalog.mjs")),
  strip(read("apps/nutrition-ai-worker/src/worker.mjs")),
].join("\n");
write("apps/nutrition-ai-worker/worker.js", bundle);
console.log(`Catálogo: ${catalog.length} alimentos · worker.js: ${(bundle.length / 1024).toFixed(1)} KB`);
