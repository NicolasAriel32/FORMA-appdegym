// Guardado en la nube (Supabase) de todo lo que FORMA guarda en el teléfono.
//
// Por qué existe: el historial, las rutinas y la configuración vivían solo en el navegador.
// Se perdían al borrar datos, al cambiar de teléfono o, en iPhone, cuando Safari borra los
// datos de una web que no se abrió en 7 días. Con cuenta, ahora quedan también en Supabase.
//
// Cómo funciona:
// * Entrenamientos: una fila por sesión. Se comparan huellas (hash) para subir solo lo que
//   falta o cambió y bajar solo lo que no está en el teléfono. Nunca se borra nada.
// * Documentos (perfil, rutinas, gimnasio, descansos, plantillas ocultas, nutrición): cada uno
//   tiene una revisión en la nube. Se recuerda qué versión se sincronizó por última vez y así se
//   sabe si cambió el teléfono, la nube o ambos. Si cambiaron los dos se unen (rutinas,
//   comidas, plantillas) o gana el último cambio hecho en este teléfono.
// * La escritura en la nube usa control optimista: si otro teléfono escribió en el medio,
//   se vuelve a unir con lo nuevo en lugar de pisarlo.
// * El teléfono queda vinculado a una cuenta. Si entra otra cuenta, no se mezclan datos
//   hasta que la persona lo confirme.
import { historyKey, profileKey } from "./firstPlan.js";
import { gymKey } from "./training.js";

export const cloudMetaKey = "forma.cloud-meta.v1";
export const demoPlanKey = "forma.demo-plans.v1";
export const hiddenTemplatesKey = "forma.hidden-templates.v1";
/** Nutrición del teléfono. Antes dependía de la identidad del API; ahora es una sola clave. */
export const nutritionKey = "forma.nutrition.v1.demo";
/** Misma clave que restAlert.ts (no se importa para no arrastrar audio y notificaciones). */
export const restPrefsKey = "forma.rest-by-effort.v1";
/** Mismo tope que el historial del teléfono: unos 10 años a 4 sesiones por semana. */
export const MAX_HISTORY = 2000;

export const CLOUD_DOCS = {
  profile: profileKey,
  plans: demoPlanKey,
  gym: gymKey,
  rest: restPrefsKey,
  hidden_templates: hiddenTemplatesKey,
  nutrition: nutritionKey,
} as const;
export type DocKey = keyof typeof CLOUD_DOCS;
export const DOC_KEYS = Object.keys(CLOUD_DOCS) as DocKey[];

export type SessionRef = { id: string; hash: string; finishedAt: string };
export type CloudSession = SessionRef & { payload: Record<string, unknown> };
export type CloudDoc = { key: DocKey; value: unknown; revision: number };

/** Lo que la sincronización necesita de la nube. En la app es Supabase; en las pruebas, memoria. */
export interface CloudStore {
  listSessionRefs(): Promise<SessionRef[]>;
  putSessions(sessions: CloudSession[]): Promise<void>;
  getSessions(ids: string[]): Promise<CloudSession[]>;
  listDocs(): Promise<CloudDoc[]>;
  /** baseRevision null = crear. Devuelve applied=false y lo que hay si otro escribió antes. */
  putDoc(key: DocKey, value: unknown, baseRevision: number | null): Promise<{ applied: boolean; current: CloudDoc | null }>;
}

export type CloudMeta = {
  version: 1;
  userId: string;
  email: string | null;
  docs: Partial<Record<DocKey, { hash: string; revision: number }>>;
  lastSyncAt: string | null;
};

export type SyncSummary = { pushedSessions: number; pulledSessions: number; pushedDocs: DocKey[]; pulledDocs: DocKey[]; at: string };
export type SyncOutcome = ({ status: "ok" } & SyncSummary) | { status: "other-account"; linkedEmail: string | null };

type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

export class CloudSyncError extends Error {
  public constructor(message: string, public readonly code: "unavailable" | "unauthenticated" | "failed") {
    super(message);
    this.name = "CloudSyncError";
  }
}

// ---------------------------------------------------------------------------------------------
// Huellas estables: el mismo contenido da la misma huella aunque cambie el orden de las claves
// (Postgres jsonb reordena las claves al guardar).

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => item === undefined ? "null" : canonicalJson(item)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
}

/** cyrb53: hash de 53 bits, rápido y sin dependencias. Alcanza para detectar cambios, no es criptográfico. */
export function contentHash(value: unknown): string {
  const text = canonicalJson(value);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `h1-${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}-${text.length.toString(36)}`;
}

// ---------------------------------------------------------------------------------------------
// Vínculo del teléfono con una cuenta.

export function readCloudMeta(storage: Pick<Storage, "getItem">): CloudMeta | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(cloudMetaKey) ?? "null");
    if (value === null || typeof value !== "object") return null;
    const meta = value as Partial<CloudMeta>;
    if (meta.version !== 1 || typeof meta.userId !== "string" || meta.docs === null || typeof meta.docs !== "object") return null;
    const docs: CloudMeta["docs"] = {};
    for (const key of DOC_KEYS) {
      const item = (meta.docs as Record<string, unknown>)[key] as { hash?: unknown; revision?: unknown } | undefined;
      if (item && typeof item.hash === "string" && typeof item.revision === "number" && Number.isSafeInteger(item.revision)) docs[key] = { hash: item.hash, revision: item.revision };
    }
    return { version: 1, userId: meta.userId, email: typeof meta.email === "string" ? meta.email : null, docs, lastSyncAt: typeof meta.lastSyncAt === "string" ? meta.lastSyncAt : null };
  } catch {
    return null;
  }
}

function writeCloudMeta(storage: KeyValueStorage, meta: CloudMeta): void {
  storage.setItem(cloudMetaKey, JSON.stringify(meta));
}

// ---------------------------------------------------------------------------------------------
// Entrenamientos.

type StoredSession = Record<string, unknown> & { id: string; finishedAt: string };

function isStoredSession(value: unknown): value is StoredSession {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && item.id.length > 0 && item.id.length <= 120 &&
    typeof item.finishedAt === "string" && Number.isFinite(Date.parse(item.finishedAt)) &&
    typeof item.planName === "string" && Array.isArray(item.sets);
}

export function readLocalSessions(storage: Pick<Storage, "getItem">): StoredSession[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(historyKey) ?? "[]");
    return Array.isArray(value) ? value.filter(isStoredSession) : [];
  } catch {
    return [];
  }
}

const time = (iso: string): number => Date.parse(iso);

/** Une sesiones por id; ante dos versiones gana la terminada más tarde. Ordena y aplica el tope. */
export function mergeSessions(current: StoredSession[], incoming: StoredSession[]): StoredSession[] {
  const merged = new Map<string, StoredSession>();
  for (const session of current) merged.set(session.id, session);
  for (const session of incoming) {
    const existing = merged.get(session.id);
    if (existing === undefined || time(session.finishedAt) > time(existing.finishedAt)) merged.set(session.id, session);
  }
  return [...merged.values()].sort((left, right) => time(left.finishedAt) - time(right.finishedAt)).slice(-MAX_HISTORY);
}

const toCloudSession = (session: StoredSession): CloudSession => ({ id: session.id, hash: contentHash(session), finishedAt: session.finishedAt, payload: session });

async function syncSessions(store: CloudStore, storage: KeyValueStorage): Promise<{ pushed: number; pulled: number }> {
  const remote = new Map((await store.listSessionRefs()).map((ref) => [ref.id, ref]));
  const local = readLocalSessions(storage);
  const localById = new Map(local.map((session) => [session.id, session]));

  const toPush: CloudSession[] = [];
  for (const session of local) {
    const ref = remote.get(session.id);
    const cloud = toCloudSession(session);
    if (ref === undefined || (ref.hash !== cloud.hash && time(session.finishedAt) >= time(ref.finishedAt))) toPush.push(cloud);
  }

  // Solo se bajan las sesiones que entran en el tope del teléfono (las más nuevas).
  const window = new Set([...new Map([...remote.values(), ...local.map((session) => ({ id: session.id, finishedAt: session.finishedAt }))].map((item) => [item.id, item])).values()]
    .sort((left, right) => time(right.finishedAt) - time(left.finishedAt))
    .slice(0, MAX_HISTORY)
    .map((item) => item.id));
  const toPull: string[] = [];
  for (const ref of remote.values()) {
    if (!window.has(ref.id)) continue;
    const existing = localById.get(ref.id);
    if (existing === undefined || (contentHash(existing) !== ref.hash && time(ref.finishedAt) > time(existing.finishedAt))) toPull.push(ref.id);
  }

  for (let index = 0; index < toPush.length; index += 50) await store.putSessions(toPush.slice(index, index + 50));

  const pulled: StoredSession[] = [];
  // De a 50: los ids van en la URL de la consulta y así queda corta.
  for (let index = 0; index < toPull.length; index += 50) {
    for (const cloud of await store.getSessions(toPull.slice(index, index + 50))) {
      if (isStoredSession(cloud.payload) && cloud.payload.id === cloud.id) pulled.push(cloud.payload);
    }
  }
  if (pulled.length > 0) {
    // Se vuelve a leer justo antes de escribir: si se terminó un entrenamiento mientras tanto, no se pierde.
    storage.setItem(historyKey, JSON.stringify(mergeSessions(readLocalSessions(storage), pulled)));
  }
  return { pushed: toPush.length, pulled: pulled.length };
}

// ---------------------------------------------------------------------------------------------
// Documentos.

type LocalDoc = { raw: string | null; value: unknown; hash: string | null };

function readLocalDoc(storage: Pick<Storage, "getItem">, key: DocKey): LocalDoc {
  const raw = storage.getItem(CLOUD_DOCS[key]);
  if (raw === null) {
    // Sin plantillas ocultas = lista vacía (restaurar plantillas borra la clave).
    return key === "hidden_templates" ? { raw, value: [], hash: contentHash([]) } : { raw, value: undefined, hash: null };
  }
  try {
    const value: unknown = JSON.parse(raw);
    return { raw, value, hash: contentHash(value) };
  } catch {
    return { raw, value: undefined, hash: null }; // Dato roto: no se sube.
  }
}

function asIdArray(value: unknown): Array<Record<string, unknown> & { id: string }> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> & { id: string } => item !== null && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") : [];
}

/** Une listas por id: primero las del teléfono (gana su versión), después las que solo están en la nube. */
function unionById(local: unknown, cloud: unknown): unknown[] {
  const localItems = asIdArray(local);
  const ids = new Set(localItems.map((item) => item.id));
  return [...localItems, ...asIdArray(cloud).filter((item) => !ids.has(item.id))];
}

/**
 * Qué hacer cuando cambiaron el teléfono y la nube.
 * firstLink: es la primera vez que este teléfono se une a la cuenta; la cuenta manda en lo que no se puede unir.
 */
export function mergeDoc(key: DocKey, local: unknown, cloud: unknown, firstLink: boolean): unknown {
  switch (key) {
    case "plans":
      return unionById(local, cloud);
    case "hidden_templates": {
      const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
      return [...new Set([...strings(local), ...strings(cloud)])];
    }
    case "nutrition": {
      const localDoc = local !== null && typeof local === "object" && !Array.isArray(local) ? local as Record<string, unknown> : {};
      const cloudDoc = cloud !== null && typeof cloud === "object" && !Array.isArray(cloud) ? cloud as Record<string, unknown> : {};
      const base = firstLink && cloudDoc.goalsConfigured === true ? { ...localDoc, ...cloudDoc } : { ...cloudDoc, ...localDoc };
      return { ...base, entries: unionById(localDoc.entries, cloudDoc.entries) };
    }
    default:
      return firstLink ? cloud : local;
  }
}

type DocResult = { pushed: boolean; pulled: boolean; state: { hash: string; revision: number } | undefined };

async function syncDoc(store: CloudStore, storage: KeyValueStorage, key: DocKey, initialCloud: CloudDoc | undefined, synced: { hash: string; revision: number } | undefined): Promise<DocResult> {
  const local = readLocalDoc(storage, key);
  let cloud = initialCloud ?? null;
  let pushed = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const localChanged = local.hash !== null && local.hash !== synced?.hash;
    // Si la fila desapareció de la nube (por ejemplo, se borró a mano), cuenta como cambio y se vuelve a subir.
    const cloudChanged = cloud === null ? synced !== undefined : cloud.revision !== synced?.revision;
    let target: unknown;
    if (local.hash === null && cloud !== null) {
      // Falta o se rompió en el teléfono (por ejemplo, el navegador borró una parte): se recupera de la nube.
      target = cloud.value;
    } else if (!localChanged && !cloudChanged) {
      return { pushed, pulled: false, state: synced };
    } else if (cloud === null) {
      if (local.hash === null) return { pushed, pulled: false, state: undefined }; // No hay nada en ningún lado.
      target = local.value;
    } else if (localChanged && !cloudChanged) {
      target = local.value;
    } else if (!localChanged && cloudChanged) {
      target = cloud.value;
    } else {
      target = mergeDoc(key, local.value, cloud.value, synced === undefined);
    }
    const targetHash = contentHash(target);

    if (cloud === null || contentHash(cloud.value) !== targetHash) {
      const result = await store.putDoc(key, target, cloud?.revision ?? null);
      if (!result.applied) { cloud = result.current; continue; } // Otro teléfono escribió: se vuelve a unir.
      pushed = true;
      cloud = result.current ?? { key, value: target, revision: (cloud?.revision ?? 0) + 1 };
    }

    let pulled = false;
    if (local.hash !== targetHash) {
      // Solo se escribe si nadie tocó este dato en el teléfono durante la sincronización.
      if (storage.getItem(CLOUD_DOCS[key]) === local.raw) {
        storage.setItem(CLOUD_DOCS[key], JSON.stringify(target));
        pulled = true;
      } else {
        return { pushed, pulled: false, state: { hash: targetHash, revision: cloud.revision } };
      }
    }
    return { pushed, pulled, state: { hash: targetHash, revision: cloud.revision } };
  }
  throw new CloudSyncError("Otro dispositivo está guardando al mismo tiempo. Se reintenta más tarde.", "failed");
}

// ---------------------------------------------------------------------------------------------

/**
 * Sincroniza el teléfono con la cuenta. Es idempotente: se puede llamar cuantas veces haga falta.
 * adopt: unir los datos del teléfono a esta cuenta aunque estuviera vinculado a otra.
 */
export async function syncWithCloud({ store, storage, userId, email, adopt = false, now = () => new Date() }: {
  store: CloudStore;
  storage: KeyValueStorage;
  userId: string;
  email: string | null;
  adopt?: boolean;
  now?: () => Date;
}): Promise<SyncOutcome> {
  const previous = readCloudMeta(storage);
  if (previous !== null && previous.userId !== userId && !adopt) return { status: "other-account", linkedEmail: previous.email };
  const meta: CloudMeta = previous !== null && previous.userId === userId
    ? { ...previous, email }
    : { version: 1, userId, email, docs: {}, lastSyncAt: null };
  // Se vincula antes de tocar la nube: si algo falla a mitad de camino, no queda "sin dueño".
  writeCloudMeta(storage, meta);

  const sessions = await syncSessions(store, storage);

  const cloudDocs = new Map((await store.listDocs()).map((doc) => [doc.key, doc]));
  const pushedDocs: DocKey[] = [];
  const pulledDocs: DocKey[] = [];
  for (const key of DOC_KEYS) {
    const result = await syncDoc(store, storage, key, cloudDocs.get(key), meta.docs[key]);
    if (result.state) meta.docs[key] = result.state; else delete meta.docs[key];
    if (result.pushed) pushedDocs.push(key);
    if (result.pulled) pulledDocs.push(key);
    writeCloudMeta(storage, meta); // Progreso guardado documento por documento.
  }

  const at = now().toISOString();
  writeCloudMeta(storage, { ...meta, lastSyncAt: at });
  return { status: "ok", pushedSessions: sessions.pushed, pulledSessions: sessions.pulled, pushedDocs, pulledDocs, at };
}

// ---------------------------------------------------------------------------------------------
// Supabase.

type SupabaseError = { code?: string; message?: string; status?: number } | null;
type QueryResult<T> = PromiseLike<{ data: T | null; error: SupabaseError }>;
/** Subconjunto del cliente de Supabase que se usa (así se puede probar sin red). */
export type SupabaseLike = {
  from(table: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc(fn: string, args: Record<string, unknown>): QueryResult<unknown>;
};

function toSyncError(error: NonNullable<SupabaseError>): CloudSyncError {
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST202") return new CloudSyncError("El guardado en la nube todavía no está habilitado.", "unavailable");
  if (error.code === "42501" || error.code === "PGRST301" || error.code === "PGRST303" || error.status === 401) return new CloudSyncError("Tu sesión venció. Volvé a entrar.", "unauthenticated");
  return new CloudSyncError("No se pudo guardar en la nube.", "failed");
}

async function run<T>(query: QueryResult<T>): Promise<T> {
  let result: { data: T | null; error: SupabaseError };
  try {
    result = await query;
  } catch {
    throw new CloudSyncError("Sin conexión con la nube.", "failed");
  }
  if (result.error) throw toSyncError(result.error);
  return result.data as T;
}

const PAGE = 1000;

export function createSupabaseCloudStore(client: SupabaseLike, userId: string): CloudStore {
  return {
    async listSessionRefs() {
      const refs: SessionRef[] = [];
      for (let from = 0; ; from += PAGE) {
        const rows = await run<Array<{ session_id: string; content_hash: string; finished_at: string }>>(
          client.from("user_training_sessions").select("session_id, content_hash, finished_at").order("session_id").range(from, from + PAGE - 1),
        );
        refs.push(...(rows ?? []).map((row) => ({ id: row.session_id, hash: row.content_hash, finishedAt: row.finished_at })));
        if ((rows ?? []).length < PAGE) return refs;
      }
    },
    async putSessions(sessions) {
      if (sessions.length === 0) return;
      await run(client.from("user_training_sessions").upsert(sessions.map((session) => ({
        user_id: userId,
        session_id: session.id,
        finished_at: session.finishedAt,
        content_hash: session.hash,
        payload: session.payload,
      })), { onConflict: "user_id,session_id" }));
    },
    async getSessions(ids) {
      if (ids.length === 0) return [];
      const rows = await run<Array<{ session_id: string; content_hash: string; finished_at: string; payload: Record<string, unknown> }>>(
        client.from("user_training_sessions").select("session_id, content_hash, finished_at, payload").in("session_id", ids),
      );
      return (rows ?? []).map((row) => ({ id: row.session_id, hash: row.content_hash, finishedAt: row.finished_at, payload: row.payload }));
    },
    async listDocs() {
      const rows = await run<Array<{ doc_key: string; value: unknown; revision: number }>>(client.from("user_sync_docs").select("doc_key, value, revision"));
      return (rows ?? []).filter((row) => (DOC_KEYS as string[]).includes(row.doc_key)).map((row) => ({ key: row.doc_key as DocKey, value: row.value, revision: Number(row.revision) }));
    },
    async putDoc(key, value, baseRevision) {
      const rows = await run<Array<{ applied: boolean; revision: number; value: unknown }>>(
        client.rpc("put_sync_doc", { p_key: key, p_value: value, p_base_revision: baseRevision }) as QueryResult<Array<{ applied: boolean; revision: number; value: unknown }>>,
      );
      const row = (rows ?? [])[0];
      if (row === undefined) return { applied: false, current: null };
      return { applied: row.applied === true, current: { key, value: row.value, revision: Number(row.revision) } };
    },
  };
}
