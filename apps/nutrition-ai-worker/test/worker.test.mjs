// Prueba el archivo que se pega en Cloudflare (worker.js), con Supabase y la IA simulados.
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker.js";

const ORIGIN = "https://forma.example";
const jpeg = (width, height) => {
  const bytes = new Uint8Array(64);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255]);
  return bytes;
};
const okAnswer = { foods: [{ name: "Pollo", uncertain: false }, { name: "Carne", uncertain: true }] };

function setup({ session = true, quota = "ok", ai = [okAnswer] } = {}) {
  const calls = { ai: 0, reserve: 0, input: null };
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/auth/v1/user")) return new Response(session ? '{"id":"u1"}' : "{}", { status: session ? 200 : 401 });
    if (String(url).endsWith("/rest/v1/rpc/reserve_food_photo")) {
      calls.reserve++;
      if (quota === "ok") return new Response("9", { status: 200 });
      if (quota === "malformed") return new Response("null", { status: 200 });
      if (quota === "missing") return new Response('{"code":"PGRST202"}', { status: 404 });
      return new Response(JSON.stringify({ message: quota }), { status: 400 });
    }
    throw new Error("fetch inesperado " + url);
  };
  const env = {
    NUTRITION_AI_ENABLED: "true", SUPABASE_URL: "https://x.supabase.co", SUPABASE_PUBLISHABLE_KEY: "pk", ALLOWED_ORIGINS: ORIGIN + ", http://localhost:5173",
    AI: { run: async (_model, input) => { calls.input = input; const next = ai[Math.min(calls.ai, ai.length - 1)]; calls.ai++; if (next instanceof Error) throw next; return { response: next }; } },
  };
  return { env, calls };
}
const post = (body = jpeg(1024, 768), { origin = ORIGIN, token = "t" } = {}) => new Request("https://w.example/analizar", {
  method: "POST", body, headers: { Origin: origin, "Content-Type": "image/jpeg", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
});

test("envía un prompt corto y devuelve solo nombres, nunca el catálogo ni gramos", async () => {
  const { env, calls } = setup();
  const response = await worker.fetch(post(), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const body = await response.json();
  assert.deepEqual(body, { ...okAnswer, restantes: 9 });
  assert.match(calls.input.prompt, /up to five distinct visible foods/);
  assert.doesNotMatch(calls.input.prompt, /chicken_breast/);
  assert.equal(calls.input.max_tokens, 180);
  assert.equal(calls.input.temperature, 0.05);
  assert.match(calls.input.image, /^data:image\/jpeg;base64,/);
  assert.equal(calls.ai, 1);
  assert.equal(body.restantes, 9);
  assert.equal(calls.reserve, 1);
});

test("acepta JSON de texto cercado y unifica repetidos sin ocultar incertidumbre", async () => {
  const fence = String.fromCharCode(96).repeat(3);
  const json = JSON.stringify({ foods: [{ name: "  Limón  ", uncertain: false }, { name: "LIMON", uncertain: true }, { name: "Arroz", uncertain: false }] });
  const { env } = setup({ ai: [fence + "json\n" + json + "\n" + fence] });
  const response = await worker.fetch(post(), env);
  assert.deepEqual(await response.json(), { foods: [{ name: "Limón", uncertain: true }, { name: "Arroz", uncertain: false }], restantes: 9 });
});

test("una foto sin comida no genera sugerencias falsas", async () => {
  const { env } = setup({ ai: [JSON.stringify({ foods: [] })] });
  const response = await worker.fetch(post(), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { foods: [], restantes: 9 });
});

test("no acepta un peso inventado, alimentos sin indicador de duda, ni más de cinco distintos", async () => {
  for (const foods of [
    [{ name: "Fideos", uncertain: false, grams: 120 }],
    [{ name: "Fideos" }],
    ["pollo", "arroz", "porotos", "banana", "manzana", "yogur"].map((name) => ({ name, uncertain: false })),
  ]) {
    const { env, calls } = setup({ ai: [{ foods }] });
    const response = await worker.fetch(post(), env);
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: "respuesta_invalida", restantes: 9 });
    assert.equal(calls.ai, 1);
  }
});

test("rechaza otros sitios, pedidos sin sesión y sesiones vencidas sin gastar cupo", async () => {
  let { env, calls } = setup();
  assert.equal((await worker.fetch(post(undefined, { origin: "https://otro.com" }), env)).status, 403);
  assert.equal((await worker.fetch(post(undefined, { token: null }), env)).status, 401);
  ({ env, calls } = setup({ session: false }));
  assert.equal((await worker.fetch(post(), env)).status, 401);
  assert.equal(calls.reserve, 0);
});

test("fotos chicas o que no son JPEG no llegan a la IA", async () => {
  const { env, calls } = setup();
  assert.equal((await worker.fetch(post(jpeg(300, 200)), env)).status, 422);
  assert.equal((await worker.fetch(post(new Uint8Array([1, 2, 3])), env)).status, 415);
  assert.equal(calls.ai, 0);
});

test("cupo agotado, función faltante y licencia pendiente tienen su propio error", async () => {
  assert.equal((await (await worker.fetch(post(), setup({ quota: "user_quota_exhausted" }).env)).json()).error, "cupo_personal");
  assert.equal((await (await worker.fetch(post(), setup({ quota: "global_quota_exhausted" }).env)).json()).error, "cupo_global");
  assert.equal((await (await worker.fetch(post(), setup({ quota: "missing" }).env)).json()).error, "falta_configurar_supabase");
  const license = await worker.fetch(post(), setup({ ai: [new Error("5016: Prior to using this model, you must submit the prompt 'agree'")] }).env);
  assert.equal(license.status, 451);
});

test("si el cupo no devuelve un número válido no llama a Workers AI", async () => {
  const { env, calls } = setup({ quota: "malformed" });
  const response = await worker.fetch(post(), env);
  assert.equal(response.status, 503);
  assert.equal(calls.ai, 0);
});

test("una respuesta inválida no gasta una segunda inferencia", async () => {
  const run = setup({ ai: ["no es json", okAnswer] });
  assert.equal((await worker.fetch(post(), run.env)).status, 422);
  assert.equal(run.calls.ai, 1);
});
test("el límite de Workers AI no dispara reintentos", async () => {
  const run = setup({ ai: [new Error("3036: daily limit exceeded")] });
  const response = await worker.fetch(post(), run.env);
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error, "cupo_servicio");
  assert.equal(run.calls.ai, 1);
});
test("las fotos enormes y fuera de tamaño no consumen cupo", async () => {
  const run = setup();
  assert.equal((await worker.fetch(post(new Uint8Array(2_500_001)), run.env)).status, 413);
  assert.equal((await worker.fetch(post(jpeg(1025, 1000)), run.env)).status, 422);
  assert.equal(run.calls.reserve, 0);
});
test("apagado no hace nada", async () => {
  const { env, calls } = setup();
  assert.equal((await worker.fetch(post(), { ...env, NUTRITION_AI_ENABLED: "false" })).status, 503);
  assert.equal(calls.reserve, 0);
});
