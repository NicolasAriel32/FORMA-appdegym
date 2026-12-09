// El modelo sugiere nombres visibles. La app nunca toma de la IA cantidades ni nutrientes.
export const FOOD_NAMES_PROMPT = 'Look at the food on the main plate only. Name up to five distinct visible foods in Spanish. Do not guess ingredients, serving size, cooking method or items off the plate. Use a generic food name if uncertain about the exact type. Output one JSON object only, no markdown, do not repeat names. Schema: {"foods":[{"name":"food name","uncertain":false}]}. Leave the list empty if there is no visible food.';

function foodNameKey(name) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function isOnlyKeys(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.hasOwn(value, key));
}

/** Workers AI puede entregar un objeto, JSON en texto, o un único bloque JSON. */
export function parseFoodNames(raw) {
  if (typeof raw === "string") {
    if (raw.length > 8192) throw new Error("respuesta_demasiado_larga");
    const text = raw.trim();
    const fenced = /^\x60\x60\x60(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60$/i.exec(text);
    raw = JSON.parse(fenced?.[1] ?? text);
  }
  if (!isOnlyKeys(raw, ["foods"]) || !Array.isArray(raw.foods) || raw.foods.length > 12) {
    throw new Error("lista_invalida");
  }
  const unique = new Map();
  for (const item of raw.foods) {
    if (!isOnlyKeys(item, ["name", "uncertain"]) || typeof item.name !== "string"
      || typeof item.uncertain !== "boolean" || /[\p{C}]/u.test(item.name)) {
      throw new Error("alimento_invalido");
    }
    const name = item.name.trim().replace(/\s+/g, " ").normalize("NFC");
    if (name.length < 2 || name.length > 64 || !/[\p{L}]/u.test(name)) throw new Error("nombre_invalido");
    const key = foodNameKey(name);
    const previous = unique.get(key);
    if (previous) previous.uncertain ||= item.uncertain;
    else unique.set(key, { name, uncertain: item.uncertain });
  }
  if (unique.size > 5) throw new Error("demasiados_alimentos");
  return [...unique.values()];
}
