import assert from "node:assert/strict";
import test from "node:test";
import { bestMarks, estimate1rm, flushPendingMarks, isRankable, liftForDemonstration, queueMarks, readPendingMarks } from "../src/platform/leaderboard.js";
import type { SupabaseClient } from "@supabase/supabase-js";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

test("estimated 1RM matches the database formula", () => {
  assert.equal(estimate1rm(100, 1), 100);
  assert.equal(estimate1rm(100, 5), 116.7);
  assert.equal(estimate1rm(105, 5), 122.5);
  assert.equal(estimate1rm(120, 3), 132);
});

test("only sets of 1 to 12 reps with a real load can rank", () => {
  assert.equal(isRankable(100, 12), true);
  assert.equal(isRankable(100, 13), false);
  assert.equal(isRankable(0, 5), false);
  assert.equal(isRankable(700, 1), false);
  assert.equal(isRankable(80, 2.5), false);
});

test("the four basics map from their animations", () => {
  assert.equal(liftForDemonstration("bench"), "bench");
  assert.equal(liftForDemonstration("squat"), "squat");
  assert.equal(liftForDemonstration("conventional"), "deadlift");
  assert.equal(liftForDemonstration("ohp"), "ohp");
  assert.equal(liftForDemonstration("deadlift"), undefined, "el peso muerto rumano no entra al ranking");
  assert.equal(liftForDemonstration("lateral"), undefined);
});

test("a workout sends only the best set of each basic", () => {
  const marks = bestMarks([
    { lift: "bench", loadKg: 100, repetitions: 5 },
    { lift: "bench", loadKg: 110, repetitions: 1 },
    { lift: "bench", loadKg: 80, repetitions: 20 },
    { lift: "squat", loadKg: 140, repetitions: 3 },
    { lift: undefined, loadKg: 300, repetitions: 1 },
  ], "2026-11-27T10:00:00.000Z");
  assert.deepEqual(marks.map((mark) => [mark.lift, mark.loadKg, mark.repetitions]), [["squat", 140, 3], ["bench", 100, 5]]);
});

test("pending marks survive a failed send and clear after success", async () => {
  const storage = memoryStorage();
  queueMarks([{ lift: "bench", loadKg: 100, repetitions: 5, recordedAt: "2026-11-27T10:00:00.000Z" }], storage);
  const failing = { rpc: async () => ({ data: null, error: { message: "offline" } }) } as unknown as SupabaseClient;
  assert.deepEqual((await flushPendingMarks(failing, storage)).sent, []);
  assert.equal(readPendingMarks(storage).length, 1);
  const working = { rpc: async () => ({ data: true, error: null }) } as unknown as SupabaseClient;
  const result = await flushPendingMarks(working, storage);
  assert.equal(result.records.length, 1);
  assert.equal(readPendingMarks(storage).length, 0);
});

import { fetchLeaderboard, reportEntry } from "../src/platform/leaderboard.js";

test("el ranking trae el identificador público y reportar llama a la función segura", async () => {
  const calls: Array<{ name: string; args: unknown }> = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      if (name === "get_leaderboard") return { data: [{ rank_position: 1, display_name: "Nico", load_kg: 100, repetitions: 5, estimated_1rm: 116.7, recorded_at: "x", is_me: false, public_ref: "ref-1" }, { rank_position: 2, display_name: "Viejo", load_kg: 90, repetitions: 5, estimated_1rm: 105, recorded_at: "x", is_me: false }], error: null };
      return { data: null, error: null };
    },
  } as unknown as SupabaseClient;
  const rows = await fetchLeaderboard(client, "bench", "M");
  assert.deepEqual(rows.map((row) => row.ref), ["ref-1", null], "sin la migración, el ranking sigue andando sin reportes");
  await reportEntry(client, "ref-1", "name");
  assert.deepEqual(calls.at(-1), { name: "report_leaderboard_entry", args: { p_ref: "ref-1", p_reason: "name" } });
});

import { fetchMyAthlete, fetchRelativeLeaderboard, relativeStrength, saveBodyWeight } from "../src/platform/leaderboard.js";

test("la fuerza relativa es el 1RM dividido el peso corporal", () => {
  assert.equal(relativeStrength(150, 75), 2);
  assert.equal(relativeStrength(150, 85), 1.76);
  assert.equal(relativeStrength(170, 105), 1.62);
  assert.equal(relativeStrength(150, 0), null);
});

test("la tabla relativa trae el cociente y se apaga sola si falta la migración", async () => {
  const ok = { rpc: async () => ({ data: [{ rank_position: 1, display_name: "Ana", relative_strength: "1.80", estimated_1rm: "108", recorded_at: "x", is_me: true, public_ref: "r" }], error: null }) } as unknown as SupabaseClient;
  assert.deepEqual(await fetchRelativeLeaderboard(ok, "squat", "F"), [{ position: 1, displayName: "Ana", ratio: 1.8, estimated1rm: 108, isMe: true, ref: "r" }]);
  const missing = { rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }) } as unknown as SupabaseClient;
  assert.equal(await fetchRelativeLeaderboard(missing, "squat", "F"), null);
});

test("guardar el peso valida el rango y redondea a 100 g", async () => {
  const calls: unknown[] = [];
  const client = { rpc: async (name: string, args: unknown) => { calls.push({ name, args }); return { data: null, error: null }; } } as unknown as SupabaseClient;
  await saveBodyWeight(client, 80.26);
  assert.deepEqual(calls[0], { name: "set_leaderboard_body_weight", args: { p_kg: 80.3 } });
  await assert.rejects(saveBodyWeight(client, 12));
});

test("el perfil del ranking se lee aunque la base no tenga la columna de peso", async () => {
  let attempt = 0;
  const client = { from: () => ({ select: () => ({ maybeSingle: async () => {
    attempt += 1;
    return attempt === 1 ? { data: null, error: { message: "column does not exist" } } : { data: { display_name: "Nico", sex: "M", enabled: true }, error: null };
  } }) }) } as unknown as SupabaseClient;
  assert.deepEqual(await fetchMyAthlete(client), { displayName: "Nico", sex: "M", enabled: true, bodyWeightKg: undefined });
});
