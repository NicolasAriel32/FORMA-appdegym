import assert from "node:assert/strict";
import { test } from "node:test";
import { nutritionStorageKey, readNutritionWeight } from "../src/platform/nutrition-storage.js";

test("el ranking lee únicamente la clave de Nutrición de la cuenta activa", () => {
  const entries = new Map([
    [nutritionStorageKey("cuenta-a"), '{"profile":{"weightKg":72.5}}'],
    [nutritionStorageKey("cuenta-b"), '{"profile":{"weightKg":83}}'],
    [nutritionStorageKey(null), '{"profile":{"weightKg":64}}'],
  ]);
  const keys: string[] = [];
  const storage = { getItem(key: string) { keys.push(key); return entries.get(key) ?? null; } };

  assert.equal(readNutritionWeight("cuenta-b", storage), 83);
  assert.equal(readNutritionWeight("cuenta-a", storage), 72.5);
  entries.delete(nutritionStorageKey("cuenta-b"));
  assert.equal(readNutritionWeight("cuenta-b", storage), null);
  assert.equal(readNutritionWeight(null, storage), null);
  assert.equal(readNutritionWeight("demo", storage), null);
  assert.deepEqual(keys, [nutritionStorageKey("cuenta-b"), nutritionStorageKey("cuenta-a"), nutritionStorageKey("cuenta-b")]);
});

test("datos de Nutrición inválidos o inaccesibles no sugieren ningún peso", () => {
  for (const raw of ['{"profile":', '{}', '{"profile":null}', '{"profile":{"weightKg":"72"}}', '{"profile":{"weightKg":301}}']) {
    assert.equal(readNutritionWeight("cuenta-a", { getItem: () => raw }), null);
  }
  assert.equal(readNutritionWeight("cuenta-a", { getItem() { throw new Error("storage unavailable"); } }), null);
});
