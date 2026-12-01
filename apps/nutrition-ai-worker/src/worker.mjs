// FORMA · Worker de reconocimiento de comida por foto.
//
// Recibe una foto JPEG desde la app (ya achicada a 1024 px y sin metadatos), comprueba que la
// persona haya iniciado sesión en FORMA, descuenta una foto de su cupo diario en Supabase,
// le pide al modelo de visión que reconozca los alimentos del catálogo y devuelve solo una
// respuesta validada: IDs del catálogo con gramos. Las calorías y los macros los calcula la
// app con los valores del catálogo, nunca el modelo.
//
// La foto no se guarda en ningún lado.
//
// Variables (Settings → Variables and Secrets):
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY  públicas, las mismas que usa la app
//   ALLOWED_ORIGINS                          dominios de la app separados por coma
//   NUTRITION_AI_ENABLED                     "true" para encenderlo
//   NUTRITION_AI_MODEL                       opcional, por defecto Llama 3.2 11B Vision
// Binding (Settings → Bindings): Workers AI con el nombre AI.
import { buildVisionMessages, parseVisionResult } from "../../../packages/domain/src/nutrition-engine.mjs";
import { CATALOG } from "./catalog.mjs";

const DEFAULT_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const MAX_BYTES = 2_500_000;
const MIN_SIDE = 512;
const MAX_SIDE = 1600;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors ?? {} });
    const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(cors ?? {}) } });

    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") return reply(200, { servicio: "forma-nutricion-ia", encendido: env.NUTRITION_AI_ENABLED === "true" });
    if (url.pathname !== "/analizar" || request.method !== "POST") return reply(404, { error: "no_encontrado" });
    if (!cors) return reply(403, { error: "origen_no_permitido" });
    if (env.NUTRITION_AI_ENABLED !== "true") return reply(503, { error: "apagado" });
    if (!env.AI || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return reply(503, { error: "falta_configurar_worker" });

    // 1. Sesión: el token lo valida Supabase Auth.
    const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
    if (!token) return reply(401, { error: "sin_sesion" });
    const supabase = (path, init = {}) => fetch(env.SUPABASE_URL.replace(/\/$/, "") + path, {
      ...init, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
    const user = await supabase("/auth/v1/user");
    if (!user.ok) return reply(401, { error: "sin_sesion" });

    // 2. Foto: JPEG entre 512 y 1600 px del lado mayor.
    if (!/^image\/jpeg/.test(request.headers.get("Content-Type") ?? "")) return reply(415, { error: "formato" });
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) return reply(413, { error: "tamano_archivo" });
    let size;
    try { size = jpegSize(bytes); } catch { return reply(415, { error: "formato" }); }
    const longSide = Math.max(size.width, size.height);
    if (longSide < MIN_SIDE || longSide > MAX_SIDE) return reply(422, { error: "tamano_foto" });

    // 3. Cupo: la base cuenta las fotos del día de esta persona y el total de FORMA.
    const reserve = await supabase("/rest/v1/rpc/reserve_food_photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!reserve.ok) {
      const detail = await reserve.text();
      if (/user_quota_exhausted/.test(detail)) return reply(429, { error: "cupo_personal" });
      if (/global_quota_exhausted/.test(detail)) return reply(429, { error: "cupo_global" });
      return reply(503, { error: "falta_configurar_supabase" });
    }
    const remaining = Number(await reserve.json());

    // 4. Modelo de visión. Un reintento si la respuesta no respeta el formato.
    const ids = CATALOG.map((food) => food.id);
    const input = {
      messages: buildVisionMessages(CATALOG),
      image: `data:image/jpeg;base64,${toBase64(bytes)}`,
      max_tokens: 600,
      temperature: 0.1,
    };
    for (let attempt = 1; attempt <= 2; attempt++) {
      let raw;
      try {
        raw = await env.AI.run(env.NUTRITION_AI_MODEL || DEFAULT_MODEL, input);
      } catch (error) {
        const message = String(error?.message ?? error);
        if (/agree|license/i.test(message)) return reply(451, { error: "licencia_meta" });
        return reply(502, { error: "ia_no_disponible" });
      }
      try {
        const response = typeof raw?.response === "string" ? raw.response : JSON.stringify(raw?.response);
        const result = parseVisionResult(response, ids);
        return reply(200, { ...result, restantes: Number.isFinite(remaining) ? remaining : null });
      } catch {
        if (attempt === 2) return reply(422, { error: "respuesta_invalida", restantes: Number.isFinite(remaining) ? remaining : null });
      }
    }
  },
};

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim().replace(/\/$/, "")).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("not_jpeg");
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error("bad_jpeg");
    const marker = bytes[i + 1];
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + length;
  }
  throw new Error("no_size");
}

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
