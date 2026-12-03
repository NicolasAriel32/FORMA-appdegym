import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles.css";
import type { InstallPromptEvent } from "./InstallCard.js";

if (import.meta.env.PROD && window.isSecureContext && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.warn("FORMA: no se pudo activar el modo offline.", error);
    });
  });
}

// Chrome avisa una sola vez que la app se puede instalar: se guarda el aviso para el botón "Instalar".
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.formaInstallPrompt = event as InstallPromptEvent;
  window.dispatchEvent(new Event("forma-install-ready"));
});

// Pide al navegador que no borre los datos de FORMA cuando le falta espacio.
void navigator.storage?.persist?.().catch(() => false);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
