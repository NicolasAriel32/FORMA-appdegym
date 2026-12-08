// Sobrecarga progresiva de FORMA: "doble progresión" con semáforo de esfuerzo.
//
// Cada ejercicio de una rutina tiene un rango de repeticiones (por ejemplo 8 a 10).
// 1. Con el mismo peso se suman repeticiones hasta llegar al tope del rango en todas las series.
// 2. Cuando se llega al tope sin ir al límite, se sube al siguiente peso que EXISTE en el gimnasio
//    (la próxima mancuerna, un disco de cada lado o una placa más) y se vuelve al piso del rango.
// Todo se calcula desde las series guardadas: nada de esto se almacena aparte.

/** Cómo se sintió una serie. Es una versión simple del RIR (repeticiones en reserva). */
export type Effort = "easy" | "ok" | "hard";

/** Cómo se carga el ejercicio: define cuál es el siguiente peso posible. */
export type EquipmentKind = "barbell" | "plates" | "dumbbell" | "machine" | "bodyweight";

export type GymEquipment = {
  /** Pesos de cada mancuerna disponible, en kg. */
  dumbbellsKg: number[];
  /** Discos disponibles para barra y máquinas de discos, en kg. */
  platesKg: number[];
  /** Peso de cada placa de las máquinas y poleas de pila, en kg. */
  machinePlateKg: number;
};

export type RepTarget = { sets: number; repMin: number; repMax: number };

/**
 * En qué se mide cada serie. Casi todo va en repeticiones; los acarreos (caminata de granjero)
 * van en metros. El número se guarda en el mismo campo `repetitions` de la serie: la unidad la
 * define el ejercicio, así la base de datos y la sincronización no cambian.
 */
export type SetUnit = "reps" | "meters";
/** Los metros suben y bajan de a 5. */
export const METERS_STEP = 5;
/** Tope del rango objetivo según la unidad. */
export function maxAmountFor(unit: SetUnit): number {
  return unit === "meters" ? 200 : 50;
}
/** "30 m" o "12 repeticiones". */
export function amountText(unit: SetUnit, value: number): string {
  if (unit === "meters") return `${value} m`;
  return `${value} ${value === 1 ? "repetición" : "repeticiones"}`;
}

export type PastSet = { loadKg: number; repetitions: number; effort?: Effort | undefined };
/** Las series de UN ejercicio en una sesión terminada. */
export type ExerciseSessionLog = { finishedAt: string; sets: PastSet[] };

export type SuggestionKind = "first" | "increase" | "add_reps" | "consolidate" | "decrease" | "deload";

export type Suggestion = {
  kind: SuggestionKind;
  /** Peso sugerido para hoy; null cuando todavía no hay historial. */
  loadKg: number | null;
  /** Repeticiones a buscar en cada serie. */
  reps: number;
  /** Frase corta para la tarjeta: "Subí a 65 kg". */
  title: string;
  /** Por qué: la regla explicada en una o dos frases. */
  reason: string;
  /** "60 kg × 10, 10, 9": lo que hiciste la vez pasada con el peso principal. */
  previous: string | null;
  /** La última sesión de este ejercicio, para mostrar "la vez pasada". */
  last: ExerciseSessionLog | null;
};

export const defaultRepTarget: RepTarget = { sets: 3, repMin: 8, repMax: 12 };

const EPSILON = 0.01;

/**
 * Descanso entre series según cómo salió la serie que terminaste.
 * Cuanto más cerca del fallo, más tarda en recuperarse el músculo y el sistema nervioso.
 */
export type RestByEffort = Record<Effort, number>;
export const defaultRestByEffort: RestByEffort = { easy: 120, ok: 210, hard: 300 };
export const REST_MIN_SECONDS = 30;
export const REST_MAX_SECONDS = 600;

function clampRest(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value / 15) * 15;
  return Math.min(REST_MAX_SECONDS, Math.max(REST_MIN_SECONDS, rounded));
}

/** Acepta lo que venga guardado en el teléfono y siempre devuelve tiempos válidos (de a 15 s). */
export function sanitizeRestByEffort(value: unknown): RestByEffort {
  const source = typeof value === "object" && value !== null ? value as Partial<Record<Effort, unknown>> : {};
  return {
    easy: clampRest(source.easy, defaultRestByEffort.easy),
    ok: clampRest(source.ok, defaultRestByEffort.ok),
    hard: clampRest(source.hard, defaultRestByEffort.hard),
  };
}

/** Los accesorios aíslan un músculo y cansan menos el sistema nervioso: descansan un 30 % menos. */
export const ACCESSORY_REST_FACTOR = 0.7;

/** Segundos de descanso después de una serie marcada con ese esfuerzo. */
export function restSecondsFor(effort: Effort, rest: RestByEffort = defaultRestByEffort, accessory = false): number {
  const base = clampRest(rest[effort], defaultRestByEffort[effort]);
  return accessory ? clampRest(base * ACCESSORY_REST_FACTOR, base) : base;
}

/** Los tres tiempos que tocan para un ejercicio (accesorio o no). */
export function restTableFor(rest: RestByEffort, accessory: boolean): RestByEffort {
  return { easy: restSecondsFor("easy", rest, accessory), ok: restSecondsFor("ok", rest, accessory), hard: restSecondsFor("hard", rest, accessory) };
}

/** "3:30" para mostrar en botones y tarjetas. */
export function formatRest(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatKg(value: number): string {
  return value.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

/** Normaliza una lista de pesos: positivos, sin repetidos y de menor a mayor. */
export function normalizeWeights(values: ReadonlyArray<number>): number[] {
  return [...new Set(values.filter((value) => Number.isFinite(value) && value > 0).map((value) => Math.round(value * 100) / 100))]
    .sort((left, right) => left - right);
}

/** El menor salto posible con ese equipo, para explicar la sugerencia. */
export function smallestJumpKg(kind: EquipmentKind, gym: GymEquipment): number {
  const plate = normalizeWeights(gym.platesKg)[0] ?? 2.5;
  if (kind === "barbell" || kind === "plates") return plate * 2;
  if (kind === "machine") return gym.machinePlateKg > 0 ? gym.machinePlateKg : 5;
  if (kind === "bodyweight") return plate;
  const dumbbells = normalizeWeights(gym.dumbbellsKg);
  return dumbbells.length > 1 ? dumbbells[1]! - dumbbells[0]! : 2.5;
}

/**
 * El siguiente peso que existe en el gimnasio, hacia arriba (+1) o hacia abajo (-1).
 * Barra y máquinas de discos suben de a un disco chico por lado; las mancuernas saltan a la
 * próxima de la lista; las máquinas de pila suben una placa; el peso corporal suma lastre.
 */
export function stepLoad(kind: EquipmentKind, currentKg: number, direction: 1 | -1, gym: GymEquipment): number {
  const current = Number.isFinite(currentKg) && currentKg > 0 ? currentKg : 0;
  if (kind === "dumbbell") {
    const dumbbells = normalizeWeights(gym.dumbbellsKg);
    if (dumbbells.length === 0) return round(Math.max(0, current + direction * 2.5));
    if (direction === 1) return dumbbells.find((weight) => weight > current + EPSILON) ?? current;
    return [...dumbbells].reverse().find((weight) => weight < current - EPSILON) ?? 0;
  }
  const jump = smallestJumpKg(kind, gym);
  return round(Math.max(0, current + direction * jump));
}

/** Peso disponible más cercano a `targetKg` sin pasarse (para descargas). */
export function nearestLoadAtOrBelow(kind: EquipmentKind, targetKg: number, gym: GymEquipment): number {
  if (kind === "dumbbell") {
    const dumbbells = normalizeWeights(gym.dumbbellsKg);
    return [...dumbbells].reverse().find((weight) => weight <= targetKg + EPSILON) ?? dumbbells[0] ?? 0;
  }
  const jump = smallestJumpKg(kind, gym);
  return round(Math.max(0, Math.floor((targetKg + EPSILON) / jump) * jump));
}

/**
 * 1RM estimado con la fórmula de Epley. El ranking usa series de 1 a 12 repeticiones;
 * el progreso personal acepta hasta 20 para que los rangos altos (12–15) también tengan curva.
 */
export const PERSONAL_MAX_REPS = 20;
export function estimateOneRepMax(loadKg: number, repetitions: number, maxReps = 12): number | null {
  if (!Number.isFinite(loadKg) || loadKg <= 0 || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > maxReps) return null;
  const raw = repetitions === 1 ? loadKg : loadKg * (1 + repetitions / 30);
  return Math.round(raw * 10) / 10;
}

/** Mejor 1RM estimado de un grupo de series. */
export function bestOneRepMax(sets: ReadonlyArray<PastSet>, maxReps = 12): number | null {
  return sets.reduce<number | null>((best, set) => {
    const value = estimateOneRepMax(set.loadKg, set.repetitions, maxReps);
    return value !== null && (best === null || value > best) ? value : best;
  }, null);
}

/** Qué sugerir para hoy, con la regla explicada. `history` puede venir en cualquier orden. */
export function suggestNext(history: ReadonlyArray<ExerciseSessionLog>, target: RepTarget, kind: EquipmentKind, gym: GymEquipment, unit: SetUnit = "reps"): Suggestion {
  const { repMin, repMax } = sanitizeTarget(target);
  const meters = unit === "meters";
  const amount = (value: number) => amountText(unit, value);
  const more = meters ? "metros" : "repeticiones";
  const ordered = [...history].filter((entry) => entry.sets.length > 0)
    .sort((left, right) => Date.parse(left.finishedAt) - Date.parse(right.finishedAt));
  const last = ordered.at(-1) ?? null;
  if (last === null) {
    return {
      kind: "first", loadKg: null, reps: repMin, last: null, previous: null,
      title: meters ? `Buscá un peso para caminar ${repMin} a ${repMax} m` : `Buscá un peso para ${repMin} a ${repMax} repeticiones`,
      reason: meters
        ? `Es la primera vez con este ejercicio. Elegí un peso con el que camines ${repMin}–${repMax} m con la postura firme y sin que se te abran las manos. Desde la próxima, FORMA te dice cuándo subir.`
        : `Es la primera vez con este ejercicio. Elegí un peso con el que llegues a ${repMin}–${repMax} repeticiones y te queden 1 o 2 en reserva. Desde la próxima, FORMA te dice cuándo subir.`,
    };
  }

  const working = workingSets(last.sets);
  const load = working[0]!.loadKg;
  const reps = working.map((set) => set.repetitions);
  const previous = `${loadLabel(kind, load)} × ${reps.join(", ")}${meters ? " m" : ""}`;
  const anyHard = working.some((set) => set.effort === "hard");
  const allEasy = working.every((set) => set.effort === "easy");
  const plannedSets = sanitizeTarget(target).sets;
  const allAtTop = reps.every((value) => value >= repMax);
  const reachedTop = working.length >= plannedSets && allAtTop;
  const atLeast = `${repMax}${meters ? " m" : ""}${reps.some((value) => value > repMax) ? " o más" : ""}`;
  const belowRange = reps.filter((value) => value < repMin).length * 2 > reps.length;

  if (reachedTop && !anyHard) {
    const next = stepLoad(kind, load, 1, gym);
    if (next <= load + EPSILON) {
      return { kind: "consolidate", loadKg: load, reps: repMax, last, title: `Mantené ${loadLabel(kind, load)} y sumá ${more}`, previous, reason: `Ya usás el peso más alto disponible: seguí sumando ${more} o una serie más.` };
    }
    const bodyweight = kind === "bodyweight" && load === 0;
    return {
      kind: "increase", loadKg: next, reps: repMin, last,
      title: bodyweight ? `Sumá lastre: ${formatKg(next)} kg` : `Subí a ${loadLabel(kind, next)}`,
      previous, reason: `Llegaste a ${atLeast} en todas las series${allEasy ? meters ? " y te sobraba resto" : " y te sobraban repeticiones" : ""}: toca subir ${jumpLabel(kind, load, next)} y volver a ${amount(repMin)}.`,
    };
  }

  if (reachedTop && anyHard) {
    return {
      kind: "consolidate", loadKg: load, reps: repMax, last,
      title: `Repetí ${loadLabel(kind, load)} × ${repMax}${meters ? " m" : ""}`,
      previous, reason: `Llegaste a ${atLeast} en todas, pero alguna serie fue al límite. Repetilo una vez más: cuando salga sin ir al límite, subimos a ${loadLabel(kind, stepLoad(kind, load, 1, gym))}.`,
    };
  }

  if (allAtTop && working.length < plannedSets) {
    return {
      kind: "consolidate", loadKg: load, reps: repMax, last,
      title: `Completá las ${plannedSets} series con ${loadLabel(kind, load)}`,
      previous, reason: `Llegaste a ${atLeast}${meters ? "" : " repeticiones"}, pero en ${working.length} de ${plannedSets} series. Hacé las ${plannedSets} series con este peso y, cuando todas lleguen a ${meters ? amount(repMax) : repMax}, subimos.`,
    };
  }

  if (belowRange && load > 0) {
    const lower = stepLoad(kind, load, -1, gym);
    return {
      kind: "decrease", loadKg: lower, reps: repMin, last,
      title: `Bajá a ${loadLabel(kind, lower)}`,
      previous, reason: `Quedaste por debajo de ${amount(repMin)} en la mayoría de las series. Con ${loadLabel(kind, lower)} vas a trabajar dentro del rango y en poco tiempo volvés a subir.`,
    };
  }

  if (isStalled(ordered, kind)) {
    const lighter = nearestLoadAtOrBelow(kind, load * 0.9, gym);
    if (lighter < load - EPSILON) {
      return {
        kind: "deload", loadKg: lighter, reps: repMax, last,
        title: `Descarga: ${loadLabel(kind, lighter)} × ${repMax}${meters ? " m" : ""}`,
        previous, reason: `Llevás 3 sesiones con ${loadLabel(kind, load)} sin sumar ${more}. Bajá cerca de un 10% una sesión, hacé las series cómodas y volvé a subir: así se destraba el estancamiento.`,
      };
    }
  }

  // En metros se suma de a 5 y se redondea al múltiplo de 5 siguiente (28 m → 30 m).
  const lowest = Math.min(...reps);
  const raised = meters ? Math.ceil((lowest + 1) / METERS_STEP) * METERS_STEP : lowest + 1;
  const goal = Math.min(repMax, Math.max(repMin, raised));
  const next = stepLoad(kind, load, 1, gym);
  const missing = reps.filter((value) => value < repMax).length;
  return {
    kind: "add_reps", loadKg: load, reps: goal, last,
    title: `Mismo peso, buscá ${amount(goal)}`,
    previous, reason: `Mantené ${loadLabel(kind, load)} y sumá ${meters ? `${METERS_STEP} m` : "1 repetición"} en ${missing === reps.length ? "cada serie" : "las series que no llegaron"}. Cuando hagas ${meters ? amount(repMax) : repMax} en todas, subimos${next > load + EPSILON ? ` a ${loadLabel(kind, next)}` : ""}.`,
  };
}

export type SetTip = { tone: "up" | "down" | "good"; text: string };

/** Consejo inmediato después de una serie, para la siguiente del mismo ejercicio. */
export function tipAfterSet(set: PastSet, target: RepTarget, kind: EquipmentKind, gym: GymEquipment, unit: SetUnit = "reps"): SetTip | null {
  const { repMin, repMax } = sanitizeTarget(target);
  const suffix = unit === "meters" ? " m" : "";
  if (set.repetitions > repMax && set.effort === "easy") {
    const next = stepLoad(kind, set.loadKg, 1, gym);
    if (next > set.loadKg + EPSILON) return { tone: "up", text: `Te sobró: podés pasar a ${loadLabel(kind, next)} en la próxima serie.` };
  }
  if (set.repetitions < repMin && set.effort === "hard" && set.loadKg > 0) {
    return { tone: "down", text: `Quedaste debajo de ${repMin}${suffix}: bajá a ${loadLabel(kind, stepLoad(kind, set.loadKg, -1, gym))} en la próxima serie.` };
  }
  if (set.repetitions >= repMin && set.repetitions <= repMax && set.effort !== "hard") {
    return { tone: "good", text: `Dentro del rango (${repMin}–${repMax}${suffix}). Mantené el peso.` };
  }
  return null;
}

export type ExercisePoint = {
  finishedAt: string; topLoadKg: number; topReps: number; oneRepMax: number | null; sets: PastSet[];
  /** Lo que se grafica y define récords: 1RM estimado en kg, repeticiones si el ejercicio es sin peso, o la carga más alta si se mide en metros. */
  value: number;
};
/** kg: 1RM estimado. reps: repeticiones sin peso. carry: kilos de la serie más pesada de un acarreo. */
export type ProgressUnit = "kg" | "reps" | "carry";

/**
 * Una entrada por sesión, de la más vieja a la más nueva, para la curva de progreso.
 * Si el ejercicio nunca llevó peso (dominadas sin lastre) se mide en repeticiones; si no, en
 * 1RM estimado, y se dejan afuera las sesiones sin una serie medible para no mezclar unidades.
 */
export function exerciseTimeline(history: ReadonlyArray<ExerciseSessionLog>, setUnit: SetUnit = "reps"): { unit: ProgressUnit; points: ExercisePoint[] } {
  const raw = [...history].filter((entry) => entry.sets.length > 0)
    .sort((left, right) => Date.parse(left.finishedAt) - Date.parse(right.finishedAt))
    .map((entry) => {
      const top = workingSets(entry.sets);
      const topReps = Math.max(...top.map((set) => set.repetitions));
      return { finishedAt: entry.finishedAt, topLoadKg: top[0]!.loadKg, topReps, oneRepMax: setUnit === "meters" ? null : bestOneRepMax(entry.sets, PERSONAL_MAX_REPS), sets: entry.sets };
    });
  // En metros no hay 1RM: se sigue la carga de la serie más pesada.
  if (setUnit === "meters") return { unit: "carry", points: raw.filter((point) => point.topLoadKg > 0).map((point) => ({ ...point, value: point.topLoadKg })) };
  if (raw.length > 0 && raw.every((point) => point.topLoadKg === 0)) {
    return { unit: "reps", points: raw.map((point) => ({ ...point, value: point.topReps })) };
  }
  return { unit: "kg", points: raw.flatMap((point) => point.oneRepMax === null ? [] : [{ ...point, value: point.oneRepMax }]) };
}

/** Sesiones que superaron todas las anteriores del mismo ejercicio (la primera no cuenta). */
export function recordSessions(history: ReadonlyArray<ExerciseSessionLog>, setUnit: SetUnit = "reps"): ExercisePoint[] {
  let best: number | null = null;
  const records: ExercisePoint[] = [];
  for (const point of exerciseTimeline(history, setUnit).points) {
    if (best !== null && point.value > best + EPSILON) records.push(point);
    if (best === null || point.value > best) best = point.value;
  }
  return records;
}

function sanitizeTarget(target: RepTarget): RepTarget {
  const repMin = Math.max(1, Math.round(target.repMin) || defaultRepTarget.repMin);
  const repMax = Math.max(repMin, Math.round(target.repMax) || repMin);
  const sets = Math.max(1, Math.round(target.sets) || defaultRepTarget.sets);
  return { sets, repMin, repMax };
}

/** Las series hechas con el peso más alto: las que definen la progresión. */
function workingSets(sets: ReadonlyArray<PastSet>): PastSet[] {
  const top = Math.max(...sets.map((set) => set.loadKg));
  return sets.filter((set) => set.loadKg >= top - EPSILON);
}

/** Tres sesiones seguidas con el mismo peso y sin sumar repeticiones. */
function isStalled(ordered: ReadonlyArray<ExerciseSessionLog>, kind: EquipmentKind): boolean {
  if (kind === "bodyweight" || ordered.length < 3) return false;
  const lastThree = ordered.slice(-3).map((entry) => workingSets(entry.sets));
  const load = lastThree[0]![0]!.loadKg;
  if (!lastThree.every((sets) => Math.abs(sets[0]!.loadKg - load) <= EPSILON)) return false;
  const totals = lastThree.map((sets) => sets.reduce((total, set) => total + set.repetitions, 0));
  return totals[1]! <= totals[0]! && totals[2]! <= totals[0]!;
}

function loadLabel(kind: EquipmentKind, loadKg: number): string {
  if (kind === "bodyweight" && loadKg === 0) return "peso corporal";
  if (kind === "dumbbell") return `${formatKg(loadKg)} kg por mancuerna`;
  return `${formatKg(loadKg)} kg`;
}

function jumpLabel(kind: EquipmentKind, from: number, to: number): string {
  const jump = round(to - from);
  if (kind === "barbell" || kind === "plates") return `un disco de ${formatKg(jump / 2)} kg de cada lado`;
  if (kind === "machine") return "una placa";
  if (kind === "dumbbell") return `a la mancuerna de ${formatKg(to)} kg`;
  return `${formatKg(jump)} kg`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
