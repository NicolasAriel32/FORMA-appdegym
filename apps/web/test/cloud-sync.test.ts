import assert from "node:assert/strict";
import test from "node:test";
import {
  CloudSyncError,
  contentHash,
  createSupabaseCloudStore,
  readCloudMeta,
  syncWithCloud,
  type CloudDoc,
  type CloudSession,
  type CloudStore,
  type DocKey,
  type SupabaseLike,
} from "../src/cloudSync.js";
import { restPrefsKey as restAlertKey } from "../src/restAlert.js";
import { CLOUD_DOCS } from "../src/cloudSync.js";

function storageWith(entries: Record<string, string> = {}) {
  const values = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    values,
  };
}

/** Nube en memoria con las mismas reglas que Supabase: una fila por sesión y revisión por documento. */
function memoryCloud() {
  const sessions = new Map<string, CloudSession>();
  const docs = new Map<DocKey, CloudDoc>();
  const calls = { putSessions: 0, putDoc: 0 };
  // Lo que "escribe otro teléfono" justo antes de la próxima escritura de un documento.
  let interleave: (() => void) | null = null;
  const store: CloudStore = {
    async listSessionRefs() { return [...sessions.values()].map(({ id, hash, finishedAt }) => ({ id, hash, finishedAt })); },
    async putSessions(rows) { calls.putSessions += 1; for (const row of rows) sessions.set(row.id, structuredClone(row)); },
    async getSessions(ids) { return ids.flatMap((id) => (sessions.has(id) ? [structuredClone(sessions.get(id)!)] : [])); },
    async listDocs() { return [...docs.values()].map((doc) => structuredClone(doc)); },
    async putDoc(key, value, baseRevision) {
      calls.putDoc += 1;
      if (interleave) { const run = interleave; interleave = null; run(); }
      const current = docs.get(key);
      if ((baseRevision === null && current !== undefined) || (baseRevision !== null && current?.revision !== baseRevision)) {
        return { applied: false, current: current ? structuredClone(current) : null };
      }
      const next = { key, value: structuredClone(value), revision: (current?.revision ?? 0) + 1 };
      docs.set(key, next);
      return { applied: true, current: structuredClone(next) };
    },
  };
  return { store, sessions, docs, calls, setInterleave: (run: () => void) => { interleave = run; } };
}

const workout = (id: string, day: number, effort: "easy" | "ok" | "hard" = "ok") => ({
  id, ownerId: "device", status: "finished_local", planName: "Tren superior",
  createdAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  startedAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  finishedAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
  sets: [{ id: `${id}-s1`, exerciseId: "demo-bench", loadKg: 60, repetitions: 8, effort, createdAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z` }],
});
const plan = (id: string, name: string) => ({ id, name, description: "", exerciseIds: ["demo-bench"] });
const history = (storage: ReturnType<typeof storageWith>) => JSON.parse(storage.getItem("forma.history.v1") ?? "[]") as Array<ReturnType<typeof workout>>;
const sync = (storage: ReturnType<typeof storageWith>, store: CloudStore, userId = "user-1", adopt = false) =>
  syncWithCloud({ store, storage, userId, email: `${userId}@forma.test`, adopt, now: () => new Date("2026-12-08T15:00:00Z") });

test("las claves que se suben son las mismas que usa la app", () => {
  assert.equal(CLOUD_DOCS.rest, restAlertKey);
});

test("la huella no cambia si Postgres reordena las claves", () => {
  assert.equal(contentHash({ a: 1, b: { c: [1, 2], d: "x" } }), contentHash({ b: { d: "x", c: [1, 2] }, a: 1 }));
  assert.notEqual(contentHash({ a: 1 }), contentHash({ a: 2 }));
});

test("primera vez con cuenta: sube el historial con el esfuerzo de cada serie y la configuración", async () => {
  const cloud = memoryCloud();
  const phone = storageWith({
    "forma.history.v1": JSON.stringify([workout("w1", 1, "hard"), workout("w2", 3, "easy")]),
    "forma.demo-plans.v1": JSON.stringify([plan("p1", "Push")]),
    "forma.gym.v1": JSON.stringify({ dumbbellsKg: [2.5, 5], platesKg: [5], machinePlateKg: 3.5 }),
  });
  const outcome = await sync(phone, cloud.store);
  assert.equal(outcome.status, "ok");
  assert.equal(cloud.sessions.size, 2);
  assert.equal((cloud.sessions.get("w1")!.payload.sets as Array<{ effort: string }>)[0]!.effort, "hard");
  assert.deepEqual(cloud.docs.get("plans")!.value, [plan("p1", "Push")]);
  assert.ok(cloud.docs.has("gym"));
  assert.deepEqual(cloud.docs.get("hidden_templates")!.value, [], "sin plantillas ocultas se guarda la lista vacía");
  assert.equal(cloud.docs.has("nutrition"), false, "lo que no existe no se inventa");
  assert.equal(readCloudMeta(phone)!.userId, "user-1");
  assert.equal(readCloudMeta(phone)!.lastSyncAt, "2026-12-08T15:00:00.000Z");
});

test("teléfono nuevo: entra con la cuenta y recupera todo, esfuerzo incluido", async () => {
  const cloud = memoryCloud();
  const oldPhone = storageWith({
    "forma.history.v1": JSON.stringify([workout("w1", 1, "hard")]),
    "forma.profile.v1": JSON.stringify({ goal: "muscle", experience: "intermediate", days: 4, planIds: ["p1"] }),
    "forma.nutrition.v1.demo": JSON.stringify({ goals: { calories: 2500, protein: 170, carbs: 260, fats: 75 }, entries: [], goalsConfigured: true }),
  });
  await sync(oldPhone, cloud.store);
  const newPhone = storageWith();
  const outcome = await sync(newPhone, cloud.store);
  assert.equal(outcome.status === "ok" && outcome.pulledSessions, 1);
  assert.deepEqual(history(newPhone), [workout("w1", 1, "hard")]);
  assert.equal(history(newPhone)[0]!.sets[0]!.effort, "hard");
  assert.deepEqual(JSON.parse(newPhone.getItem("forma.profile.v1")!), JSON.parse(oldPhone.getItem("forma.profile.v1")!));
  assert.equal(JSON.parse(newPhone.getItem("forma.nutrition.v1.demo")!).goals.calories, 2500);
});

test("dos teléfonos entrenando con la misma cuenta terminan con los mismos entrenamientos, sin duplicar", async () => {
  const cloud = memoryCloud();
  const a = storageWith({ "forma.history.v1": JSON.stringify([workout("a1", 1)]) });
  const b = storageWith({ "forma.history.v1": JSON.stringify([workout("b1", 2)]) });
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  await sync(a, cloud.store);
  assert.deepEqual(history(a).map((item) => item.id), ["a1", "b1"]);
  assert.deepEqual(history(b).map((item) => item.id), ["a1", "b1"]);
  const before = cloud.calls.putSessions;
  await sync(a, cloud.store);
  assert.equal(cloud.calls.putSessions, before, "sin cambios no se vuelve a subir nada");
});

test("una sesión terminada durante la sincronización no se pierde", async () => {
  const cloud = memoryCloud();
  await sync(storageWith({ "forma.history.v1": JSON.stringify([workout("cloud", 1)]) }), cloud.store);
  const phone = storageWith({ "forma.history.v1": JSON.stringify([workout("old", 2)]) });
  const getSessions = cloud.store.getSessions.bind(cloud.store);
  cloud.store.getSessions = async (ids) => {
    phone.setItem("forma.history.v1", JSON.stringify([...history(phone), workout("just-finished", 8)]));
    return getSessions(ids);
  };
  await sync(phone, cloud.store);
  assert.deepEqual(history(phone).map((item) => item.id), ["cloud", "old", "just-finished"]);
});

test("rutinas: el cambio de un teléfono baja al otro y si cambiaron los dos se unen", async () => {
  const cloud = memoryCloud();
  const a = storageWith({ "forma.demo-plans.v1": JSON.stringify([plan("p1", "Push")]) });
  const b = storageWith();
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  assert.deepEqual(JSON.parse(b.getItem("forma.demo-plans.v1")!), [plan("p1", "Push")]);

  a.setItem("forma.demo-plans.v1", JSON.stringify([plan("p1", "Push renombrada")]));
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  assert.deepEqual(JSON.parse(b.getItem("forma.demo-plans.v1")!), [plan("p1", "Push renombrada")], "sin cambios en B, gana la nube");

  a.setItem("forma.demo-plans.v1", JSON.stringify([plan("p1", "Push renombrada"), plan("p2", "Pull")]));
  b.setItem("forma.demo-plans.v1", JSON.stringify([plan("p1", "Push renombrada"), plan("p3", "Piernas")]));
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  await sync(a, cloud.store);
  const ids = (storage: ReturnType<typeof storageWith>) => (JSON.parse(storage.getItem("forma.demo-plans.v1")!) as Array<{ id: string }>).map((item) => item.id).sort();
  assert.deepEqual(ids(a), ["p1", "p2", "p3"]);
  assert.deepEqual(ids(b), ["p1", "p2", "p3"]);
});

test("una rutina borrada en un teléfono no reaparece si el otro no la tocó", async () => {
  const cloud = memoryCloud();
  const a = storageWith({ "forma.demo-plans.v1": JSON.stringify([plan("p1", "Push"), plan("p2", "Pull")]) });
  const b = storageWith();
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  a.setItem("forma.demo-plans.v1", JSON.stringify([plan("p1", "Push")]));
  await sync(a, cloud.store);
  await sync(b, cloud.store);
  assert.deepEqual(JSON.parse(b.getItem("forma.demo-plans.v1")!), [plan("p1", "Push")]);
});

test("si otro teléfono escribe en el medio, se vuelve a unir en lugar de pisarlo", async () => {
  const cloud = memoryCloud();
  const a = storageWith({ "forma.demo-plans.v1": JSON.stringify([plan("p1", "Push")]) });
  await sync(a, cloud.store);
  a.setItem("forma.demo-plans.v1", JSON.stringify([plan("p1", "Push"), plan("p2", "Pull")]));
  cloud.setInterleave(() => {
    const current = cloud.docs.get("plans")!;
    cloud.docs.set("plans", { key: "plans", value: [plan("p1", "Push"), plan("p9", "Del otro")], revision: current.revision + 1 });
  });
  await sync(a, cloud.store);
  const ids = (JSON.parse(a.getItem("forma.demo-plans.v1")!) as Array<{ id: string }>).map((item) => item.id).sort();
  assert.deepEqual(ids, ["p1", "p2", "p9"]);
  assert.deepEqual((cloud.docs.get("plans")!.value as Array<{ id: string }>).map((item) => item.id).sort(), ["p1", "p2", "p9"]);
});

test("restaurar las plantillas (se borra la clave) también llega a la nube", async () => {
  const cloud = memoryCloud();
  const phone = storageWith({ "forma.hidden-templates.v1": JSON.stringify(["t1"]) });
  await sync(phone, cloud.store);
  phone.removeItem("forma.hidden-templates.v1");
  await sync(phone, cloud.store);
  assert.deepEqual(cloud.docs.get("hidden_templates")!.value, []);
});

test("si entra otra cuenta no mezcla datos hasta que la persona lo confirme", async () => {
  const cloud = memoryCloud();
  const phone = storageWith({ "forma.history.v1": JSON.stringify([workout("w1", 1)]) });
  await sync(phone, memoryCloud().store, "user-a");
  const blocked = await sync(phone, cloud.store, "user-b");
  assert.deepEqual(blocked, { status: "other-account", linkedEmail: "user-a@forma.test" });
  assert.equal(cloud.sessions.size, 0);
  const adopted = await sync(phone, cloud.store, "user-b", true);
  assert.equal(adopted.status, "ok");
  assert.equal(cloud.sessions.size, 1);
  assert.equal(readCloudMeta(phone)!.userId, "user-b");
});

test("nutrición: la primera vez que se une un teléfono, se juntan las comidas de los dos lados", async () => {
  const cloud = memoryCloud();
  const food = (id: string) => ({ id, name: id, meal: "Almuerzo", protein: 10, carbs: 10, fats: 1, date: "2026-12-08" });
  await sync(storageWith({ "forma.nutrition.v1.demo": JSON.stringify({ goals: { calories: 2400, protein: 160, carbs: 250, fats: 70 }, entries: [food("nube")], goalsConfigured: true }) }), cloud.store, "user-1");
  const phone = storageWith({ "forma.nutrition.v1.demo": JSON.stringify({ goals: { calories: 2000, protein: 120, carbs: 200, fats: 60 }, entries: [food("telefono")], goalsConfigured: false }) });
  await sync(phone, cloud.store, "user-1");
  const result = JSON.parse(phone.getItem("forma.nutrition.v1.demo")!);
  assert.equal(result.goals.calories, 2400, "los objetivos configurados de la cuenta mandan");
  assert.deepEqual(result.entries.map((entry: { id: string }) => entry.id).sort(), ["nube", "telefono"]);
});

test("los datos rotos del teléfono no se suben ni se pisan", async () => {
  const cloud = memoryCloud();
  const phone = storageWith({ "forma.gym.v1": "{roto" });
  await sync(phone, cloud.store);
  assert.equal(cloud.docs.has("gym"), false);
  assert.equal(phone.getItem("forma.gym.v1"), "{roto");
});

test("si un dato se borra o se rompe en el teléfono, se recupera de la nube", async () => {
  const cloud = memoryCloud();
  const gym = JSON.stringify({ dumbbellsKg: [5, 10], platesKg: [5], machinePlateKg: 3.5 });
  const phone = storageWith({ "forma.gym.v1": gym, "forma.profile.v1": JSON.stringify({ skipped: true }) });
  await sync(phone, cloud.store);
  phone.setItem("forma.gym.v1", "{roto");
  phone.removeItem("forma.profile.v1");
  const outcome = await sync(phone, cloud.store);
  assert.deepEqual(JSON.parse(phone.getItem("forma.gym.v1")!), JSON.parse(gym));
  assert.deepEqual(JSON.parse(phone.getItem("forma.profile.v1")!), { skipped: true });
  assert.ok(outcome.status === "ok" && outcome.pulledDocs.includes("gym") && outcome.pushedDocs.length === 0, "no sube nada roto");
});

test("el cliente de Supabase: sube con upsert por sesión y traduce los errores", async () => {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  const builder = (result: { data: unknown; error: unknown }) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "order", "range", "in", "upsert"]) {
      chain[method] = (...args: unknown[]) => { calls.push({ op: method, args }); return chain; };
    }
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return chain;
  };
  let next: { data: unknown; error: unknown } = { data: null, error: null };
  const client: SupabaseLike = {
    from: (table: string) => { calls.push({ op: "from", args: [table] }); return builder(next); },
    rpc: (fn: string, args: Record<string, unknown>) => { calls.push({ op: "rpc", args: [fn, args] }); return Promise.resolve({ data: [{ applied: true, revision: 3, value: [1] }], error: null }); },
  };
  const store = createSupabaseCloudStore(client, "user-1");
  await store.putSessions([{ id: "w1", hash: "h", finishedAt: "2026-12-01T10:00:00.000Z", payload: { id: "w1" } }]);
  const upsert = calls.find((call) => call.op === "upsert")!;
  assert.deepEqual(upsert.args[1], { onConflict: "user_id,session_id" });
  assert.equal((upsert.args[0] as Array<{ user_id: string }>)[0]!.user_id, "user-1");
  assert.deepEqual(await store.putDoc("plans", [1], 2), { applied: true, current: { key: "plans", value: [1], revision: 3 } });
  assert.deepEqual(calls.find((call) => call.op === "rpc")!.args, ["put_sync_doc", { p_key: "plans", p_value: [1], p_base_revision: 2 }]);

  next = { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
  await assert.rejects(store.listDocs(), (error: unknown) => error instanceof CloudSyncError && error.code === "unavailable");
  next = { data: null, error: { code: "PGRST301", message: "JWT expired" } };
  await assert.rejects(store.listDocs(), (error: unknown) => error instanceof CloudSyncError && error.code === "unauthenticated");
});

test("con 2000 entrenamientos la sincronización sin cambios es rápida y no sube nada", async () => {
  const cloud = memoryCloud();
  const many = Array.from({ length: 2000 }, (_, index) => ({ ...workout(`w${index}`, 1 + (index % 28)), finishedAt: new Date(Date.UTC(2020, 0, 1) + index * 86400000).toISOString() }));
  const phone = storageWith({ "forma.history.v1": JSON.stringify(many) });
  await sync(phone, cloud.store);
  assert.equal(cloud.sessions.size, 2000);
  const before = cloud.calls.putSessions;
  const started = performance.now();
  await sync(phone, cloud.store);
  const elapsed = performance.now() - started;
  assert.equal(cloud.calls.putSessions, before);
  assert.ok(elapsed < 1500, `tardó ${Math.round(elapsed)} ms`);
});
