// Aviso de fin de descanso: vibración, un pitido corto y, si la app quedó en segundo plano,
// una notificación del sistema. Todo es "mejor esfuerzo": si el teléfono congela la página
// (pantalla bloqueada mucho rato, ahorro de batería), el navegador no deja avisar a tiempo.
import { sanitizeRestByEffort, type Effort, type RestByEffort } from "../../../packages/domain/src/overload.js";

export const restPrefsKey = "forma.rest-by-effort.v1";
export type AlertPermission = "unsupported" | "default" | "granted" | "denied";

export function readRestPrefs(storage: Pick<Storage, "getItem"> | null = safeStorage()): RestByEffort {
  try { return sanitizeRestByEffort(JSON.parse(storage?.getItem(restPrefsKey) ?? "null")); } catch { return sanitizeRestByEffort(null); }
}

export function saveRestPrefs(value: RestByEffort, storage: Pick<Storage, "setItem"> | null = safeStorage()): void {
  try { storage?.setItem(restPrefsKey, JSON.stringify(sanitizeRestByEffort(value))); } catch { /* sin espacio: queda en memoria */ }
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

export function notificationPermission(): AlertPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<AlertPermission> {
  if (notificationPermission() === "unsupported") return "unsupported";
  try { return await Notification.requestPermission(); } catch { return notificationPermission(); }
}

let audio: AudioContext | null = null;

/** Llamalo desde un toque (guardar serie): los navegadores solo dejan sonar audio "despertado" por un gesto. */
export function primeRestSound(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor === undefined) return;
    audio ??= new Ctor();
    if (audio.state === "suspended") void audio.resume();
  } catch { /* sin audio */ }
}

function beep(): void {
  if (audio === null || audio.state !== "running") return;
  try {
    const now = audio.currentTime;
    for (const [offset, frequency] of [[0, 880], [0.22, 880], [0.44, 1320]] as const) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + 0.2);
    }
  } catch { /* sin audio */ }
}

const pattern = [300, 120, 300, 120, 600];

async function showSystemNotification(title: string, body: string): Promise<void> {
  if (notificationPermission() !== "granted") return;
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body, tag: "forma-descanso", renotify: true, vibrate: pattern, icon: "/forma-icon-192.png", badge: "/forma-icon-192.png" };
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (registration !== undefined) { await registration.showNotification(title, options); return; }
  } catch { /* sigue con la notificación directa */ }
  try { new Notification(title, options); } catch { /* Android solo permite notificar desde el service worker */ }
}

/** Fin del descanso: vibra siempre que se pueda; con la app en segundo plano, también notifica. */
export function alertRestEnded(title: string, body: string): void {
  try { navigator.vibrate?.(pattern); } catch { /* sin vibración (iPhone no la permite en la web) */ }
  beep();
  if (typeof document !== "undefined" && document.visibilityState === "hidden") void showSystemNotification(title, body);
}

// El descanso en curso vive fuera de la pantalla de Entrenar: si cambiás de pestaña sigue corriendo,
// avisa igual al terminar y al volver se ve el tiempo que queda.

export const runningRestKey = "forma.rest-running.v1";
export type RunningRest = { deadline: number; total: number; effort: Effort | null };

let restTimer: ReturnType<typeof setTimeout> | null = null;

export function readRunningRest(now = Date.now()): RunningRest | null {
  try {
    const value = JSON.parse(safeStorage()?.getItem(runningRestKey) ?? "null") as Partial<RunningRest> | null;
    if (value === null || typeof value.deadline !== "number" || typeof value.total !== "number" || value.deadline <= now) return null;
    const effort = value.effort === "easy" || value.effort === "ok" || value.effort === "hard" ? value.effort : null;
    return { deadline: value.deadline, total: value.total, effort };
  } catch { return null; }
}

/** Arranca (o reprograma) el aviso. message se consulta al terminar, así dice la serie que toca en ese momento. */
export function scheduleRestAlert(rest: RunningRest, message: () => { title: string; body: string }): void {
  cancelRestAlert();
  try { safeStorage()?.setItem(runningRestKey, JSON.stringify(rest)); } catch { /* sigue en memoria */ }
  restTimer = setTimeout(() => {
    restTimer = null;
    try { safeStorage()?.removeItem(runningRestKey); } catch { /* nada */ }
    const { title, body } = message();
    alertRestEnded(title, body);
  }, Math.max(0, rest.deadline - Date.now()));
}

export function cancelRestAlert(): void {
  if (restTimer !== null) clearTimeout(restTimer);
  restTimer = null;
  try { safeStorage()?.removeItem(runningRestKey); } catch { /* nada */ }
}
