// Ranking de pesos pesados: 1RM estimado por ejercicio básico, tablas por sexo.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Demonstration } from "../ExerciseRepetition.js";

export type LiftCode = "squat" | "bench" | "deadlift" | "ohp";
export type AthleteSex = "M" | "F";
export type Lift = { code: LiftCode; name: string; demonstration: Demonstration };

export const LIFTS: readonly Lift[] = [
  { code: "squat", name: "Sentadilla con barra", demonstration: "squat" },
  { code: "bench", name: "Press banca plano", demonstration: "bench" },
  { code: "deadlift", name: "Peso muerto", demonstration: "conventional" },
  { code: "ohp", name: "Press militar", demonstration: "ohp" },
];

export const MAX_RANKED_REPS = 12;
export const MAX_RANKED_LOAD_KG = 600;

export function liftForDemonstration(demonstration: Demonstration | undefined): LiftCode | undefined {
  return LIFTS.find((lift) => lift.demonstration === demonstration)?.code;
}

/** Fórmula de Epley, igual que public.estimate_1rm en la base. Una repetición vale el peso levantado. */
export function estimate1rm(loadKg: number, repetitions: number): number {
  const raw = repetitions === 1 ? loadKg : loadKg * (1 + repetitions / 30);
  return Math.round(raw * 10) / 10;
}

export function isRankable(loadKg: number, repetitions: number): boolean {
  return Number.isFinite(loadKg) && loadKg > 0 && loadKg <= MAX_RANKED_LOAD_KG && Number.isInteger(repetitions) && repetitions >= 1 && repetitions <= MAX_RANKED_REPS;
}

export type PendingMark = { lift: LiftCode; loadKg: number; repetitions: number; recordedAt: string };

/** La mejor serie de cada básico entre las series de un entrenamiento. */
export function bestMarks(sets: ReadonlyArray<{ lift: LiftCode | undefined; loadKg: number; repetitions: number }>, recordedAt: string): PendingMark[] {
  const best = new Map<LiftCode, PendingMark>();
  for (const set of sets) {
    if (set.lift === undefined || !isRankable(set.loadKg, set.repetitions)) continue;
    const current = best.get(set.lift);
    if (current === undefined || estimate1rm(set.loadKg, set.repetitions) > estimate1rm(current.loadKg, current.repetitions)) {
      best.set(set.lift, { lift: set.lift, loadKg: set.loadKg, repetitions: set.repetitions, recordedAt });
    }
  }
  return LIFTS.flatMap((lift) => best.get(lift.code) ?? []);
}

export type LeaderboardRow = { position: number; displayName: string; loadKg: number; repetitions: number; estimated1rm: number; recordedAt: string; isMe: boolean;
  /** Identificador público para reportar; null si la base todavía no tiene moderación. */
  ref: string | null };
export type Athlete = { displayName: string; sex: AthleteSex | null; enabled: boolean;
  /** Peso corporal para la fuerza relativa. Solo lo ve su dueño; undefined si la base todavía no lo soporta. */
  bodyWeightKg?: number | null | undefined };

export const MIN_BODY_WEIGHT_KG = 30;
export const MAX_BODY_WEIGHT_KG = 300;

/** Fuerza relativa: 1RM dividido el peso corporal, con dos decimales (150 kg / 75 kg = 2). */
export function relativeStrength(oneRepMax: number, bodyWeightKg: number): number | null {
  if (!(oneRepMax > 0) || !(bodyWeightKg >= MIN_BODY_WEIGHT_KG && bodyWeightKg <= MAX_BODY_WEIGHT_KG)) return null;
  return Math.round((oneRepMax / bodyWeightKg) * 100) / 100;
}

export type RelativeRow = { position: number; displayName: string; ratio: number; estimated1rm: number; isMe: boolean; ref: string | null };

/** Tabla de fuerza relativa. Devuelve null si la base todavía no tiene la función (migración 0013 sin aplicar). */
export async function fetchRelativeLeaderboard(client: SupabaseClient, lift: LiftCode, sex: AthleteSex): Promise<RelativeRow[] | null> {
  const { data, error } = await client.rpc("get_leaderboard_relative", { p_exercise: lift, p_sex: sex, p_limit: 100 });
  if (error) {
    if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) return null;
    throw new Error("No se pudo cargar el ranking.");
  }
  return (data as Array<Record<string, unknown>>).map((row) => ({
    position: Number(row.rank_position),
    displayName: String(row.display_name),
    ratio: Number(row.relative_strength),
    estimated1rm: Number(row.estimated_1rm),
    isMe: row.is_me === true,
    ref: typeof row.public_ref === "string" ? row.public_ref : null,
  }));
}

/** Guarda (o borra con null) tu peso corporal para la tabla de fuerza relativa. */
export async function saveBodyWeight(client: SupabaseClient, kg: number | null): Promise<void> {
  if (kg !== null && !(kg >= MIN_BODY_WEIGHT_KG && kg <= MAX_BODY_WEIGHT_KG)) throw new Error(`Poné un peso entre ${MIN_BODY_WEIGHT_KG} y ${MAX_BODY_WEIGHT_KG} kg.`);
  const { error } = await client.rpc("set_leaderboard_body_weight", { p_kg: kg === null ? null : Math.round(kg * 10) / 10 });
  if (error) throw new Error("No se pudo guardar tu peso.");
}

export async function fetchLeaderboard(client: SupabaseClient, lift: LiftCode, sex: AthleteSex): Promise<LeaderboardRow[]> {
  const { data, error } = await client.rpc("get_leaderboard", { p_exercise: lift, p_sex: sex, p_limit: 100 });
  if (error) throw new Error("No se pudo cargar el ranking.");
  return (data as Array<Record<string, unknown>>).map((row) => ({
    position: Number(row.rank_position),
    displayName: String(row.display_name),
    loadKg: Number(row.load_kg),
    repetitions: Number(row.repetitions),
    estimated1rm: Number(row.estimated_1rm),
    recordedAt: String(row.recorded_at),
    isMe: row.is_me === true,
    ref: typeof row.public_ref === "string" ? row.public_ref : null,
  }));
}

export type ReportReason = "name" | "mark";

/** Reporta un nombre ofensivo o una marca imposible. Con 3 reportes de personas distintas se oculta solo. */
export async function reportEntry(client: SupabaseClient, ref: string, reason: ReportReason): Promise<void> {
  const { error } = await client.rpc("report_leaderboard_entry", { p_ref: ref, p_reason: reason });
  if (error) throw new Error("No se pudo enviar el reporte. Probá de nuevo más tarde.");
}

export async function fetchMyAthlete(client: SupabaseClient): Promise<Athlete | null> {
  let { data, error } = await client.from("leaderboard_participants").select("display_name, sex, enabled, body_weight_kg").maybeSingle();
  // Base sin la columna de peso (migración 0013 sin aplicar): se lee lo de antes.
  if (error) ({ data, error } = await client.from("leaderboard_participants").select("display_name, sex, enabled").maybeSingle());
  if (error) throw new Error("No se pudo leer tu perfil del ranking.");
  if (data === null) return null;
  const row = data as { display_name: string; sex: string | null; enabled: boolean; body_weight_kg?: number | string | null };
  const weight = row.body_weight_kg === undefined ? undefined : row.body_weight_kg === null ? null : Number(row.body_weight_kg);
  return { displayName: row.display_name, sex: row.sex === "M" || row.sex === "F" ? row.sex : null, enabled: row.enabled, bodyWeightKg: weight };
}

export async function joinLeaderboard(client: SupabaseClient, displayName: string, sex: AthleteSex): Promise<void> {
  const { error } = await client.rpc("join_shared_leaderboard", { p_display_name: displayName.trim(), p_sex: sex });
  if (error) throw new Error("No se pudo sumarte al ranking.");
}

export async function leaveLeaderboard(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc("leave_shared_leaderboard");
  if (error) throw new Error("No se pudo salir del ranking.");
}

/** Devuelve true si la marca mejoró tu récord en ese ejercicio. */
export async function publishMark(client: SupabaseClient, mark: PendingMark): Promise<boolean> {
  const { data, error } = await client.rpc("publish_leaderboard_mark", { p_exercise: mark.lift, p_load_kg: mark.loadKg, p_repetitions: mark.repetitions, p_recorded_at: mark.recordedAt });
  if (error) throw new Error("No se pudo enviar la marca.");
  return data === true;
}

// Marcas que esperan conexión o cuenta. Se guardan en el teléfono hasta poder enviarlas.
const PENDING_KEY = "forma.pending-marks.v1";

export function readPendingMarks(storage: Pick<Storage, "getItem"> = localStorage): PendingMark[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(PENDING_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PendingMark =>
      item !== null && typeof item === "object" &&
      LIFTS.some((lift) => lift.code === item.lift) &&
      isRankable(item.loadKg, item.repetitions) && typeof item.recordedAt === "string");
  } catch {
    return [];
  }
}

export function queueMarks(marks: PendingMark[], storage: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  if (marks.length === 0) return;
  try {
    storage.setItem(PENDING_KEY, JSON.stringify([...readPendingMarks(storage), ...marks].slice(-40)));
  } catch { /* sin espacio: se pierde la cola, no el entrenamiento */ }
}

/** Envía las marcas pendientes. Las que fallan quedan para el próximo intento. */
export async function flushPendingMarks(client: SupabaseClient, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): Promise<{ sent: PendingMark[]; records: PendingMark[] }> {
  const pending = readPendingMarks(storage);
  const sent: PendingMark[] = [];
  const records: PendingMark[] = [];
  const failed: PendingMark[] = [];
  for (const mark of pending) {
    try {
      if (await publishMark(client, mark)) records.push(mark);
      sent.push(mark);
    } catch {
      failed.push(mark);
    }
  }
  try { storage.setItem(PENDING_KEY, JSON.stringify(failed)); } catch { /* reintenta la próxima vez */ }
  return { sent, records };
}

export function formatKg(value: number): string {
  return value.toLocaleString("es-AR", { maximumFractionDigits: 1 });
}
