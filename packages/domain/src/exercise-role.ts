// Clasificación de ejercicios según el material del profesor de educación física:
// básicos (poliarticulares, cargas altas, mucha demanda nerviosa), secundarios (se desprenden de
// los básicos y comparten su patrón de movimiento) y accesorios (mayormente monoarticulares,
// aíslan un músculo). En una sesión van en ese orden.

export type ExerciseRole = "basic" | "secondary" | "accessory";
/** Los seis patrones de los básicos. */
export type MovementPattern = "knee" | "hip" | "hpush" | "vpush" | "hpull" | "vpull";
/** Músculo que aísla un accesorio. */
export type AccessoryFocus = "quads" | "hamstrings" | "glutes" | "chest" | "side-delts" | "rear-delts" | "biceps" | "triceps" | "grip";

export type RoleInfo =
  | { role: "basic" | "secondary"; pattern: MovementPattern }
  /** pattern: el patrón del que es complemento directo (extensión de cuádriceps → rodilla dominante), si lo hay. */
  | { role: "accessory"; focus: AccessoryFocus; pattern?: MovementPattern | undefined };

export const roleOrder: Record<ExerciseRole, number> = { basic: 0, secondary: 1, accessory: 2 };
export const roleLabel: Record<ExerciseRole, string> = { basic: "Básico", secondary: "Secundario", accessory: "Accesorio" };
export const roleHint: Record<ExerciseRole, string> = {
  basic: "Mueve varias articulaciones con cargas altas. Pide técnica y mucha energía: va primero.",
  secondary: "Variante de un básico con el mismo patrón y menos carga. Va después de los básicos.",
  accessory: "Aísla un músculo con cargas más bajas. Complementa al final de la sesión.",
};
export const patternLabel: Record<MovementPattern, string> = {
  knee: "Rodilla dominante",
  hip: "Cadera dominante",
  hpush: "Empuje horizontal",
  vpush: "Empuje vertical",
  hpull: "Tracción horizontal",
  vpull: "Tracción vertical",
};
export const focusLabel: Record<AccessoryFocus, string> = {
  quads: "Cuádriceps",
  hamstrings: "Isquiosurales",
  glutes: "Glúteos",
  chest: "Pectoral",
  "side-delts": "Deltoides",
  "rear-delts": "Deltoides posterior",
  biceps: "Bíceps",
  triceps: "Tríceps",
  grip: "Agarre y trapecio",
};

/** "Básico · Rodilla dominante" o "Accesorio · Bíceps". */
export function describeRole(info: RoleInfo): string {
  return `${roleLabel[info.role]} · ${info.role === "accessory" ? focusLabel[info.focus] : patternLabel[info.pattern]}`;
}

/** Orden recomendado: básicos, secundarios y accesorios. Respeta el orden original dentro de cada grupo. */
export function sortByRole<T>(items: ReadonlyArray<T>, roleOf: (item: T) => RoleInfo | undefined): T[] {
  const rank = (item: T) => { const info = roleOf(item); return info === undefined ? roleOrder.accessory : roleOrder[info.role]; };
  return items.map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map(({ item }) => item);
}

export function isRoleOrdered<T>(items: ReadonlyArray<T>, roleOf: (item: T) => RoleInfo | undefined): boolean {
  const sorted = sortByRole(items, roleOf);
  return sorted.every((item, index) => item === items[index]);
}

/**
 * Reemplazos para cuando la máquina está ocupada o algo molesta.
 * Básicos y secundarios: mismo patrón de movimiento. Accesorios: mismo músculo primero,
 * después los secundarios de su patrón. Nunca el mismo ejercicio.
 */
export function alternativesFor<T>(current: RoleInfo, currentId: string, candidates: ReadonlyArray<T>, idOf: (item: T) => string, roleOf: (item: T) => RoleInfo | undefined): T[] {
  const scored = candidates.flatMap((item, index) => {
    if (idOf(item) === currentId) return [];
    const info = roleOf(item);
    if (info === undefined) return [];
    let score: number | null = null;
    if (current.role === "accessory") {
      if (info.role === "accessory" && info.focus === current.focus) score = 0;
      else if (current.pattern !== undefined && info.role === "secondary" && info.pattern === current.pattern) score = 1;
    } else if (info.role !== "accessory" && info.pattern === current.pattern) {
      score = info.role === current.role ? 0 : 1;
    }
    return score === null ? [] : [{ item, index, score }];
  });
  return scored.sort((left, right) => left.score - right.score || left.index - right.index).map(({ item }) => item);
}
