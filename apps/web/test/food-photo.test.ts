import assert from "node:assert/strict";
import test from "node:test";
import { FoodPhotoError, planFoodPhotoSize } from "../src/platform/food-photo.js";

test("foto de celular grande: se achica a 1024 px del lado mayor manteniendo la proporción", () => {
  assert.deepEqual(planFoodPhotoSize({ width: 4032, height: 3024 }), { width: 1024, height: 768 });
  assert.deepEqual(planFoodPhotoSize({ width: 3024, height: 4032 }), { width: 768, height: 1024 });
});

test("foto mediana: no se agranda ni se toca", () => {
  assert.deepEqual(planFoodPhotoSize({ width: 800, height: 600 }), { width: 800, height: 600 });
  assert.deepEqual(planFoodPhotoSize({ width: 1024, height: 1024 }), { width: 1024, height: 1024 });
});

test("foto diminuta como las de la primera prueba (140 px): se rechaza", () => {
  for (const size of [{ width: 140, height: 140 }, { width: 144, height: 105 }, { width: 511, height: 300 }]) {
    assert.throws(() => planFoodPhotoSize(size), (error: unknown) => error instanceof FoodPhotoError && error.code === "too_small");
  }
});

test("dimensiones inválidas: se rechazan", () => {
  for (const size of [{ width: 0, height: 600 }, { width: Number.NaN, height: 600 }, { width: -5, height: 600 }]) {
    assert.throws(() => planFoodPhotoSize(size), FoodPhotoError);
  }
});
