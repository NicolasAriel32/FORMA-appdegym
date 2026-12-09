// Análisis de comida por foto: llamada al Worker y cálculo de macros con el catálogo.
// La IA solo devuelve qué alimentos ve y cuántos gramos estima; los números salen del catálogo.

export type Per100g = { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null };
export type CatalogFood = { id: string; name: string; per100g: Per100g; measures: Array<{ label: string; grams: number }> };
export type VisionItem = { food_id: string; grams: number; min: number; max: number };
export type PhotoAnalysis = {
  status: "ok" | "no_food" | "blurry" | "uncertain";
  items: VisionItem[];
  questions: Array<{ kind: string; text: string }>;
  unknown_foods: string[];
  restantes: number | null;
};
export type DetectedFood = { id: string; name: string; grams: number; min: number; max: number; per100g: Per100g };
export type Macros = { kcal: number; protein: number; carbs: number; fats: number };

export class PhotoAnalysisError extends Error {
  constructor(readonly code: string) {
    super(photoErrorMessage(code));
    this.name = "PhotoAnalysisError";
  }
}

const messages: Record<string, string> = {
  sin_sesion: "Tu sesión venció. Volvé a entrar con tu cuenta desde el perfil.",
  cupo_personal: "Ya usaste las fotos de hoy. Mañana se renueva el cupo; mientras tanto podés cargar a mano.",
  cupo_global: "Hoy se usaron todas las fotos disponibles en FORMA. Probá mañana o cargá a mano.",
  tamano_foto: "La foto es muy chica para reconocer la comida. Sacala de nuevo con el plato completo.",
  tamano_archivo: "La foto pesa demasiado. Probá con otra.",
  formato: "No pudimos leer esa foto. Probá con otra.",
  licencia_meta: "El análisis por foto no está disponible todavía. Podés cargar a mano.",
  falta_configurar_supabase: "El análisis por foto no está disponible ahora. Podés cargar a mano.",
  falta_configurar_worker: "El análisis por foto no está disponible ahora. Podés cargar a mano.",
  apagado: "El análisis por foto está apagado por ahora.",
  origen_no_permitido: "El análisis por foto no está disponible en esta versión.",
  cupo_servicio: "Se agotó el cupo gratuito del servicio por hoy. Cargá a mano o probá más tarde.",
  respuesta_invalida: "La IA no pudo interpretar bien la foto. Probá con otra más clara o cargá a mano.",
  ia_no_disponible: "La IA no respondió. Probá de nuevo en un rato.",
  red: "No hay conexión con el servicio. Revisá internet y probá de nuevo.",
};

export function photoErrorMessage(code: string): string {
  return messages[code] ?? "No se pudo analizar la foto. Probá de nuevo.";
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Macros de una porción. Un valor faltante en el catálogo cuenta como 0. */
export function macrosFor(per100g: Per100g, grams: number): Macros {
  const part = (value: number | null) => (value ?? 0) * grams / 100;
  return { kcal: Math.round(part(per100g.kcal)), protein: round1(part(per100g.protein)), carbs: round1(part(per100g.carbs)), fats: round1(part(per100g.fat)) };
}

export function sumMacros(items: Macros[]): Macros {
  return items.reduce((total, item) => ({ kcal: total.kcal + item.kcal, protein: round1(total.protein + item.protein), carbs: round1(total.carbs + item.carbs), fats: round1(total.fats + item.fats) }), { kcal: 0, protein: 0, carbs: 0, fats: 0 });
}

/** Une la respuesta de la IA con el catálogo. Ignora IDs que la app no conoce. */
export function toDetectedFoods(result: Pick<PhotoAnalysis, "items">, catalog: CatalogFood[]): DetectedFood[] {
  return result.items.flatMap((item) => {
    const food = catalog.find((candidate) => candidate.id === item.food_id);
    return food ? [{ id: food.id, name: food.name, grams: Math.round(item.grams), min: item.min, max: item.max, per100g: food.per100g }] : [];
  });
}

/** Momento del día según la hora, para elegir la comida por defecto. */
export function mealForHour(hour: number): string {
  if (hour < 11) return "Desayuno";
  if (hour < 15) return "Almuerzo";
  if (hour < 19) return "Merienda";
  return "Cena";
}

let catalogPromise: Promise<CatalogFood[]> | null = null;
export function loadFoodCatalog(fetcher: typeof fetch = fetch): Promise<CatalogFood[]> {
  catalogPromise ??= fetcher("/nutrition/catalog.json").then(async (response) => {
    if (!response.ok) throw new Error("catalog");
    return await response.json() as CatalogFood[];
  }).catch((error: unknown) => { catalogPromise = null; throw error; });
  return catalogPromise;
}

export async function analyzeFoodPhoto({ url, token, photo, signal, fetcher = fetch }: { url: string; token: string; photo: Blob; signal?: AbortSignal; fetcher?: typeof fetch }): Promise<PhotoAnalysis> {
  const request = new AbortController();
  const cancel = () => request.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 35000);
  let response: Response;
  let body: (PhotoAnalysis & { error?: string }) | null;
  try {
    response = await fetcher(`${url.replace(/\/$/, "")}/analizar`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" }, body: photo, signal: request.signal });
    body = await response.json().catch(() => null) as (PhotoAnalysis & { error?: string }) | null;
  } catch {
    throw new PhotoAnalysisError("red");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
  if (!response.ok || body === null || !(["ok", "uncertain", "blurry", "no_food"] as unknown[]).includes(body.status) || !Array.isArray(body.items) || !Array.isArray(body.questions) || !Array.isArray(body.unknown_foods)) throw new PhotoAnalysisError(body?.error ?? "desconocido");
  return body;
}
