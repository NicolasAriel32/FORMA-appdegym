import type { CatalogFood, FoodSuggestion } from "./photo-analysis.js";

export const normalizeFood = (name: string): string => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const aliases: Record<string, string> = {
  fresa: "frutilla", fresas: "frutilla", frutillas: "frutilla",
  platano: "banana", platanos: "banana", bananas: "banana", banano: "banana",
  frijol: "poroto", frijoles: "poroto", porotos: "poroto", huevo: "huevo", huevos: "huevo",
  panqueques: "panqueque",
};

export const localFoodKey = (name: string): string => normalizeFood(name).split(" ").map((word) => Object.hasOwn(aliases, word) ? aliases[word] : word).join(" ");

const groupSuggestions: Record<string, string[]> = {
  arroz: ["white_rice", "brown_rice"],
  "arroz blanco": ["white_rice"],
  poroto: ["black_beans", "white_beans", "kidney_beans"],
  "poroto negros": ["black_beans", "canned_black_beans"],
  "poroto negro": ["black_beans", "canned_black_beans"],
  pollo: ["chicken_breast_roasted"],
  "pechuga de pollo": ["chicken_breast_roasted"],
  carne: ["sirloin_steak", "chicken_breast_roasted"],
  "carne vacuna": ["sirloin_steak"],
  bife: ["sirloin_steak"],
  huevo: ["fried_egg", "hard_boiled_egg"],
  mayonesa: ["mayonnaise"],
};

const regionalLabels: Record<string, string> = {
  frutilla: "Frutilla", banana: "Banana", poroto: "Porotos", "poroto negro": "Porotos negros", "poroto negros": "Porotos negros", panqueque: "Panqueque",
};

export function distinctSuggestions(foods: FoodSuggestion[]): FoodSuggestion[] {
  const byName = new Map<string, FoodSuggestion>();
  for (const food of foods) {
    const key = localFoodKey(food.name);
    if (!key) continue;
    const old = byName.get(key);
    const name = Object.hasOwn(regionalLabels, key) ? regionalLabels[key]! : food.name.trim();
    if (!old) byName.set(key, { name, uncertain: food.uncertain });
    else if (food.uncertain && !old.uncertain) byName.set(key, { ...old, uncertain: true });
  }
  return [...byName.values()];
}

export function catalogSuggestions(name: string, catalog: CatalogFood[]): CatalogFood[] {
  const key = localFoodKey(name);
  if (!key) return [];
  const exact = catalog.filter((candidate) => localFoodKey(candidate.name) === key);
  if (exact.length) return exact;
  const known = Object.hasOwn(groupSuggestions, key) ? groupSuggestions[key] : undefined;
  return known?.flatMap((id) => {
    const food = catalog.find((entry) => entry.id === id);
    return food ? [food] : [];
  }) ?? [];
}

export function searchFoods(query: string, catalog: CatalogFood[]): CatalogFood[] {
  const tokens = localFoodKey(query).split(" ").filter(Boolean);
  if (tokens.join("").length < 2) return [];
  const matches = catalog.filter((food) => {
    const key = localFoodKey(food.name);
    return tokens.every((token) => key.includes(token));
  });
  return [...new Map([...catalogSuggestions(query, catalog), ...matches].map((food) => [food.id, food])).values()].slice(0, 8);
}

export function gramsFor(value: string): number | null {
  const text = value.trim().replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text);
  return number >= 1 && number <= 1500 ? number : null;
}

export type Portion = { label: string; grams: number };
export function catalogPortions(food: CatalogFood): Portion[] {
  const filtered = food.measures.filter(({ label, grams }) => grams >= 1 && grams <= 1500
    && /^(?:1 (?:taza|unidad|cucharada|cucharadita|rodaja|porción|huevo|muslo|pata|pieza|presa)\b|½ )/i.test(label)
    && !/extra (?:chica|grande)|estándar|\brinde\b/.test(label));
  const selected = [...filtered].sort((a,b) => portionPriority(a.label) - portionPriority(b.label)).slice(0, 4);
  const half = selected.find(({ label }) => /^1 (?:taza|cucharada)\b/i.test(label));
  const withHalf = half ? [{ label: half.label.replace(/^1 /, "½ "), grams: Math.round(half.grams * 50) / 100 }, ...selected] : selected;
  return [...new Map(withHalf.map((portion) => [portion.label, portion])).values()];
}

function portionPriority(label: string): number {
  if (/^1 unidad mediana/.test(label)) return 0;
  if (/^1 unidad/.test(label)) return 1;
  return 2;
}
