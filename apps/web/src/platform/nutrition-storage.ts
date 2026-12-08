import { MAX_BODY_WEIGHT_KG, MIN_BODY_WEIGHT_KG } from "./leaderboard.js";

export function nutritionStorageKey(ownerId: string | null): string {
  return `forma.nutrition.v1.${ownerId ?? "demo"}`;
}

/** El ranking solo puede sugerir el peso del perfil de Nutrición del usuario verificado. */
export function readNutritionWeight(ownerId: string | null, storage?: Pick<Storage, "getItem">): number | null {
  if (!ownerId || ownerId === "demo") return null;
  try {
    const raw = (storage ?? globalThis.localStorage).getItem(nutritionStorageKey(ownerId));
    if (raw === null) return null;
    const data = JSON.parse(raw) as { profile?: { weightKg?: unknown } } | null;
    const weight = data?.profile?.weightKg;
    return typeof weight === "number" && weight >= MIN_BODY_WEIGHT_KG && weight <= MAX_BODY_WEIGHT_KG ? weight : null;
  } catch {
    return null;
  }
}
