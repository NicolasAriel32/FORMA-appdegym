import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { Icon } from "./Icon.js";

/** El aviso de Chrome/Android para instalar la app (no está en los tipos estándar). */
export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

declare global {
  interface Window { formaInstallPrompt?: InstallPromptEvent | undefined }
  interface Navigator { standalone?: boolean }
}

export const installDismissedKey = "forma.install-dismissed.v1";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export function isInstalled(): boolean {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  } catch {
    return false;
  }
}

export function isIos(userAgent: string = navigator.userAgent, touchPoints: number = navigator.maxTouchPoints): boolean {
  return /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1);
}

/** Se muestra si no está instalada y no la pospusieron en la última semana. */
export function shouldShowInstall(dismissedAt: string | null, now: number = Date.now()): boolean {
  if (dismissedAt === null) return true;
  const when = Number(dismissedAt);
  return !Number.isFinite(when) || now - when > SNOOZE_MS;
}

/** Tarjeta de Inicio: instalar FORMA protege el progreso (en iPhone, Safari borra datos de sitios sin uso). */
export function InstallCard(): ReactElement | null {
  const [visible, setVisible] = useState(() => {
    try { return !isInstalled() && shouldShowInstall(localStorage.getItem(installDismissedKey)); } catch { return !isInstalled(); }
  });
  const [prompt, setPrompt] = useState<InstallPromptEvent | undefined>(() => window.formaInstallPrompt);
  const [stepsOpen, setStepsOpen] = useState(false);
  const ios = isIos();

  useEffect(() => {
    const ready = () => setPrompt(window.formaInstallPrompt);
    const installed = () => setVisible(false);
    window.addEventListener("forma-install-ready", ready);
    window.addEventListener("appinstalled", installed);
    return () => { window.removeEventListener("forma-install-ready", ready); window.removeEventListener("appinstalled", installed); };
  }, []);

  if (!visible) return null;

  function snooze(): void {
    try { localStorage.setItem(installDismissedKey, String(Date.now())); } catch { /* sin espacio */ }
    setVisible(false);
  }

  async function install(): Promise<void> {
    if (prompt === undefined) { setStepsOpen(true); return; }
    await prompt.prompt();
    const choice = await prompt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    window.formaInstallPrompt = undefined;
    setPrompt(undefined);
    if (choice.outcome === "accepted") setVisible(false);
  }

  return <section className="install-card" aria-labelledby="install-title">
    <div className="install-icon" aria-hidden="true"><img src="/forma-icon-192.png" alt="" width={48} height={48} /></div>
    <div className="install-copy">
      <h2 id="install-title">Instalá FORMA en tu teléfono</h2>
      <p>Se abre como una app, funciona sin internet y tu progreso queda más protegido: {ios ? "en iPhone, si la usás solo desde Safari, el teléfono puede borrar los datos de las páginas que no abrís seguido." : "el teléfono no la trata como una página más."}</p>
      {(stepsOpen || ios) && <ol className="install-steps">
        {ios
          ? <><li>Abrí este link en <strong>Safari</strong>.</li><li>Tocá <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba).</li><li>Elegí <strong>Agregar a inicio</strong> y confirmá.</li></>
          : <><li>Abrí el menú <strong>⋮</strong> del navegador.</li><li>Elegí <strong>Instalar app</strong> o <strong>Agregar a la pantalla principal</strong>.</li></>}
      </ol>}
      <div className="install-actions">
        {!ios && <button type="button" className="primary-button" onClick={() => void install()}><Icon name="plus" size={16} /> Instalar</button>}
        <button type="button" className="text-button" onClick={snooze}>Ahora no</button>
      </div>
    </div>
  </section>;
}
