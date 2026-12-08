// Cuándo se sincroniza con la nube: al entrar con la cuenta, al volver la conexión, al abrir o
// salir de la app, cada 5 minutos con la app abierta y unos segundos después de cada cambio.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { CloudSyncError, createSupabaseCloudStore, readCloudMeta, syncWithCloud, type SupabaseLike, type SyncSummary } from "./cloudSync.js";

export type CloudStatus =
  | { state: "signed-out" }
  | { state: "syncing"; lastSyncAt: string | null }
  | { state: "ok"; lastSyncAt: string }
  | { state: "offline"; lastSyncAt: string | null }
  | { state: "error"; message: string; lastSyncAt: string | null }
  | { state: "unavailable" }
  | { state: "other-account"; linkedEmail: string | null };

const INTERVAL_MS = 5 * 60 * 1000;
const DEBOUNCE_MS = 4000;
/** Entre dos sincronizaciones automáticas (abrir/cerrar la app) pasan al menos 20 segundos. */
const MIN_GAP_MS = 20 * 1000;

function lastSyncFor(userId: string | null): string | null {
  if (userId === null) return null;
  try {
    const meta = readCloudMeta(localStorage);
    return meta?.userId === userId ? meta.lastSyncAt : null;
  } catch {
    return null;
  }
}

/** Evita que dos pestañas sincronicen a la vez. */
async function withLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (locks === undefined) return task();
  return locks.request("forma-cloud-sync", task) as Promise<T>;
}

export function useCloudSync({ loadClient, session, online, onPulled }: {
  loadClient: (() => Promise<SupabaseClient>) | null;
  session: Session | null;
  online: boolean;
  /** Se llama si la nube trajo datos nuevos al teléfono, para refrescar la pantalla. */
  onPulled: (summary: SyncSummary) => void;
}): { status: CloudStatus; syncNow: () => void; schedule: () => void; adopt: () => void } {
  const userId = session?.user.id ?? null;
  const email = session?.user.email ?? null;
  const [status, setStatus] = useState<CloudStatus>(() => (userId === null ? { state: "signed-out" } : { state: "syncing", lastSyncAt: lastSyncFor(userId) }));
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const pendingAdopt = useRef(false);
  const lastRun = useRef(0);
  const debounce = useRef<number | null>(null);
  const latest = useRef({ loadClient, userId, email, online, onPulled });
  latest.current = { loadClient, userId, email, online, onPulled };

  const perform = useCallback(async (adopt: boolean): Promise<void> => {
    const { loadClient: load, userId: uid, email: mail } = latest.current;
    if (load === null || uid === null) { setStatus({ state: "signed-out" }); return; }
    if (!latest.current.online) { setStatus({ state: "offline", lastSyncAt: lastSyncFor(uid) }); return; }
    setStatus({ state: "syncing", lastSyncAt: lastSyncFor(uid) });
    lastRun.current = Date.now();
    try {
      const client = await load();
      const outcome = await withLock(() => syncWithCloud({ store: createSupabaseCloudStore(client as unknown as SupabaseLike, uid), storage: localStorage, userId: uid, email: mail, adopt }));
      if (latest.current.userId !== uid) return; // Cambió la cuenta mientras tanto.
      if (outcome.status === "other-account") { setStatus({ state: "other-account", linkedEmail: outcome.linkedEmail }); return; }
      setStatus({ state: "ok", lastSyncAt: outcome.at });
      if (outcome.pulledSessions > 0 || outcome.pulledDocs.length > 0) latest.current.onPulled(outcome);
    } catch (error) {
      if (latest.current.userId !== uid) return;
      if (error instanceof CloudSyncError && error.code === "unavailable") { setStatus({ state: "unavailable" }); return; }
      const message = error instanceof CloudSyncError ? error.message : "No se pudo guardar en la nube.";
      setStatus({ state: latest.current.online ? "error" : "offline", message, lastSyncAt: lastSyncFor(uid) } as CloudStatus);
    }
  }, []);

  /** Una sola sincronización a la vez; si se pide otra mientras corre, se hace una más al terminar. */
  const request = useCallback((adopt = false): void => {
    if (adopt) pendingAdopt.current = true;
    if (running.current !== null) { again.current = true; return; }
    const loop = async () => {
      do {
        again.current = false;
        const withAdopt = pendingAdopt.current;
        pendingAdopt.current = false;
        await perform(withAdopt);
      } while (again.current);
    };
    running.current = loop().finally(() => { running.current = null; });
  }, [perform]);

  const schedule = useCallback((): void => {
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => { debounce.current = null; request(); }, DEBOUNCE_MS);
  }, [request]);

  // Al entrar con la cuenta, al cambiarla y al volver la conexión.
  useEffect(() => {
    if (userId === null || loadClient === null) { setStatus({ state: "signed-out" }); return; }
    request();
  }, [userId, loadClient, online, request]);

  // Al abrir o salir de la app, y cada 5 minutos con la app abierta.
  useEffect(() => {
    if (userId === null || loadClient === null) return;
    const onVisibility = () => { if (Date.now() - lastRun.current >= MIN_GAP_MS || document.visibilityState === "hidden") request(); };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") request(); }, INTERVAL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [userId, loadClient, request]);

  useEffect(() => () => { if (debounce.current !== null) window.clearTimeout(debounce.current); }, []);

  return { status, syncNow: () => request(), schedule, adopt: () => request(true) };
}
