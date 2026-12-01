// Prueba manual del reconocimiento de comida con Cloudflare Workers AI.
//
// Uso (desde la raíz del repo):
//   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... npm run vision:test -- foto1.jpg foto2.jpg
//   npm run vision:test -- --dry-run foto1.jpg      (revisa la foto y arma el pedido, sin llamar a la IA)
//
// Reglas:
// - La foto tiene que medir entre 512 y 1600 px del lado mayor (ideal: 1024). Las de 140 px de la
//   primera prueba no sirven para evaluar el modelo.
// - Antes de mandarla se borran los metadatos (EXIF, ubicación GPS). La foto no se guarda en ningún lado.
// - El token de Cloudflare va solo por variable de entorno; nunca se escribe en un archivo del repo.
// - Llama 3.2 Vision exige que el titular de la cuenta acepte la licencia de Meta antes de usarlo.
import { readFileSync } from "node:fs";
import { buildVisionMessages, parseVisionResult } from "../../packages/domain/src/nutrition-engine.mjs";

const MODEL = process.env.NUTRITION_AI_MODEL ?? "@cf/meta/llama-3.2-11b-vision-instruct";
const MIN_SIDE = 512;
const MAX_SIDE = 1600;
// Precios publicados para Llama 3.2 11B Vision (neuronas por millón de tokens), para estimar consumo.
const NEURONS_PER_M_INPUT = 4410;
const NEURONS_PER_M_OUTPUT = 61493;

export function imageSize(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return { type: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("Solo se aceptan fotos JPEG o PNG.");
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error("JPEG dañado.");
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { type: "jpeg", height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error("No se encontró el tamaño de la foto.");
}

/** Borra los metadatos: segmentos APP1-APP15 y comentarios en JPEG; bloques de texto y EXIF en PNG. */
export function stripMetadata(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const keep = [bytes.subarray(0, 8)];
    let i = 8;
    while (i < bytes.length) {
      const length = bytes.readUInt32BE(i);
      const type = bytes.toString("latin1", i + 4, i + 8);
      const end = i + 12 + length;
      if (!["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(type)) keep.push(bytes.subarray(i, end));
      i = end;
    }
    return Buffer.concat(keep);
  }
  const keep = [bytes.subarray(0, 2)];
  let i = 2;
  while (i < bytes.length) {
    const marker = bytes[i + 1];
    if (marker === 0xda) { keep.push(bytes.subarray(i)); break; } // empieza la imagen comprimida
    const end = i + 2 + bytes.readUInt16BE(i + 2);
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) keep.push(bytes.subarray(i, end));
    i = end;
  }
  return Buffer.concat(keep);
}

function catalogForPrompt() {
  const catalog = JSON.parse(readFileSync(new URL("../../database/nutrition/catalog-draft.json", import.meta.url), "utf8"));
  return catalog.map((food) => ({ id: food.id, name: food.name }));
}

async function analyze(path, { dryRun }) {
  const original = readFileSync(path);
  const size = imageSize(original);
  const longSide = Math.max(size.width, size.height);
  if (longSide < MIN_SIDE) throw new Error(`La foto mide ${size.width}×${size.height} px. Necesita al menos ${MIN_SIDE} px del lado mayor (ideal 1024).`);
  if (longSide > MAX_SIDE) throw new Error(`La foto mide ${size.width}×${size.height} px. Achicala a 1024 px del lado mayor antes de probar.`);
  const clean = stripMetadata(original);
  const foods = catalogForPrompt();
  const body = {
    messages: buildVisionMessages(foods),
    image: `data:image/${size.type};base64,${clean.toString("base64")}`,
    max_tokens: 600,
    temperature: 0.1,
  };
  const summary = { foto: path, tamaño: `${size.width}×${size.height}`, bytes_enviados: clean.length, metadatos_borrados: original.length - clean.length, alimentos_en_catalogo: foods.length };
  if (dryRun) return { ...summary, modo: "dry-run, no se llamó a la IA" };

  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("Faltan CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN como variables de entorno.");
  const started = Date.now();
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const elapsed = Date.now() - started;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const message = JSON.stringify(payload?.errors ?? payload ?? response.status);
    if (/agree|license/i.test(message)) throw new Error("Cloudflare pide aceptar la licencia de Meta para este modelo. Tiene que hacerlo el titular de la cuenta, no un agente.");
    throw new Error(`Cloudflare respondió ${response.status}: ${message}`);
  }
  const usage = payload.result?.usage ?? {};
  const neurons = ((usage.prompt_tokens ?? 0) * NEURONS_PER_M_INPUT + (usage.completion_tokens ?? 0) * NEURONS_PER_M_OUTPUT) / 1e6;
  let parsed = null, rejected = null;
  try { parsed = parseVisionResult(payload.result.response, foods.map((f) => f.id)); } catch (error) { rejected = error.message; }
  return { ...summary, segundos: elapsed / 1000, tokens: usage, neuronas_estimadas: Math.round(neurons * 10) / 10, resultado: parsed, rechazado: rejected, respuesta_cruda: rejected ? payload.result.response : undefined };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const files = args.filter((a) => !a.startsWith("--"));
  if (!files.length) { console.error("Indicá al menos una foto: npm run vision:test -- foto.jpg"); process.exit(1); }
  let failed = 0;
  for (const file of files) {
    try { console.log(JSON.stringify(await analyze(file, { dryRun }), null, 2)); }
    catch (error) { failed++; console.error(`✗ ${file}: ${error.message}`); }
  }
  process.exit(failed ? 1 : 0);
}
