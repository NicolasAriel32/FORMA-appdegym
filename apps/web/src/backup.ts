// Copia de seguridad del progreso: todo lo que FORMA guarda en el teléfono, en un archivo.
// Sirve para cambiar de teléfono o recuperar datos si el navegador los borra.

export const lastBackupKey = "forma.last-backup.v1";
const historyKey = "forma.history.v1";
const plansKey = "forma.demo-plans.v1";
/** Datos propios de este teléfono (identificador, sesión a medias): no se copian a otro. */
/** El vínculo con la cuenta en la nube también es propio del teléfono. */
const deviceOnly = (key: string) => key.startsWith("forma.client-instance.") || key === lastBackupKey || key === "forma.active-session.v1" || key === "forma.cloud-meta.v1";

export type BackupFile = { app: "FORMA"; version: 1; exportedAt: string; data: Record<string, string> };
export type RestoreSummary = { sessions: number; plans: number; keys: number };

export class BackupError extends Error {}

type KeyStorage = Pick<Storage, "getItem" | "setItem" | "key" | "length">;

export function collectBackup(storage: KeyStorage, now: Date = new Date()): BackupFile {
  const data: Record<string, string> = {};
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key === null || !key.startsWith("forma.") || deviceOnly(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return { app: "FORMA", version: 1, exportedAt: now.toISOString(), data };
}

export function backupFileName(now: Date = new Date()): string {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `FORMA copia ${day}.json`;
}

export function parseBackup(text: string): BackupFile {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new BackupError("El archivo no es una copia de FORMA."); }
  if (value === null || typeof value !== "object") throw new BackupError("El archivo no es una copia de FORMA.");
  const raw = value as Record<string, unknown>;
  if (raw.app !== "FORMA" || raw.data === null || typeof raw.data !== "object") throw new BackupError("El archivo no es una copia de FORMA.");
  if (raw.version !== 1) throw new BackupError("Esta copia es de una versión más nueva de FORMA. Actualizá la app y probá de nuevo.");
  const data: Record<string, string> = {};
  for (const [key, item] of Object.entries(raw.data as Record<string, unknown>)) {
    if (!key.startsWith("forma.") || deviceOnly(key) || typeof item !== "string") continue;
    data[key] = item;
  }
  if (Object.keys(data).length === 0) throw new BackupError("La copia está vacía.");
  return { app: "FORMA", version: 1, exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "", data };
}

function parseArray(text: string | null): Array<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => item !== null && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") : [];
  } catch {
    return [];
  }
}

/** Une por id: lo que ya está en el teléfono y lo de la copia, sin duplicar. */
function mergeById(current: string | null, incoming: string): Array<Record<string, unknown>> {
  const merged = new Map<string, Record<string, unknown>>();
  for (const item of parseArray(current)) merged.set(item.id as string, item);
  for (const item of parseArray(incoming)) merged.set(item.id as string, item);
  return [...merged.values()];
}

/**
 * Restaura una copia sin perder lo que ya hay: entrenamientos y rutinas se suman (sin repetir),
 * el resto de los datos (perfil, gimnasio, nutrición) toma el valor de la copia.
 */
export function restoreBackup(backup: BackupFile, storage: Pick<Storage, "getItem" | "setItem">): RestoreSummary {
  let sessions = 0;
  let plans = 0;
  for (const [key, value] of Object.entries(backup.data)) {
    if (key === historyKey) {
      const merged = mergeById(storage.getItem(key), value)
        .sort((left, right) => Date.parse(String(left.finishedAt)) - Date.parse(String(right.finishedAt)));
      sessions = merged.length;
      storage.setItem(key, JSON.stringify(merged));
    } else if (key === plansKey) {
      const merged = mergeById(storage.getItem(key), value);
      plans = merged.length;
      storage.setItem(key, JSON.stringify(merged));
    } else {
      storage.setItem(key, value);
    }
  }
  return { sessions, plans, keys: Object.keys(backup.data).length };
}
