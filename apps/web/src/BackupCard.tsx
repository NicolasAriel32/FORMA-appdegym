import { useRef, useState } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { BackupError, backupFileName, collectBackup, lastBackupKey, parseBackup, restoreBackup } from "./backup.js";
import { relativeDay } from "./firstPlan.js";

/** Perfil → Copia de seguridad: bajar un archivo con todo el progreso y volver a cargarlo. */
export function BackupCard({ cloudActive = false }: { cloudActive?: boolean }): ReactElement {
  const fileInput = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(() => { try { return localStorage.getItem(lastBackupKey); } catch { return null; } });
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function download(): void {
    try {
      const backup = collectBackup(localStorage);
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = backupFileName();
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      localStorage.setItem(lastBackupKey, backup.exportedAt);
      setLastBackup(backup.exportedAt);
      setMessage({ tone: "ok", text: "Copia descargada. Guardala en Drive, en tu correo o en Archivos." });
    } catch {
      setMessage({ tone: "error", text: "No se pudo armar la copia en este navegador." });
    }
  }

  async function restore(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new BackupError("El archivo es demasiado grande para ser una copia de FORMA.");
      const summary = restoreBackup(parseBackup(await file.text()), localStorage);
      setMessage({ tone: "ok", text: `Copia restaurada: ${summary.sessions} entrenamientos y ${summary.plans} rutinas. Recargando…` });
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof BackupError ? error.message : "No se pudo restaurar la copia." });
    }
  }

  return <section className="backup-card" aria-labelledby="backup-title">
    <h3 id="backup-title">Copia de seguridad</h3>
    <p className="security-note">{cloudActive
      ? "Además de la nube, podés bajar un archivo con todo tu progreso y guardarlo donde quieras."
      : "Sin cuenta, tu progreso se guarda solo en este teléfono. Bajá una copia de vez en cuando, o creá tu cuenta para guardarlo en la nube: si cambiás de teléfono o el navegador borra los datos, no perdés nada."}</p>
    <p className="backup-last">{lastBackup ? `Última copia: ${relativeDay(lastBackup)}` : "Todavía no hiciste ninguna copia."}</p>
    <div className="backup-actions">
      <button type="button" className="primary-button" onClick={download}>Descargar copia</button>
      <button type="button" className="secondary-button" onClick={() => fileInput.current?.click()}>Restaurar copia</button>
      <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => void restore(event)} />
    </div>
    {message && <p className={message.tone === "ok" ? "auth-success" : "form-error"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</p>}
  </section>;
}
