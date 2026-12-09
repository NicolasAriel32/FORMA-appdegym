import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { FoodPhotoReview, type PhotoEntry } from "./FoodPhotoAnalyzer.js";
import { loadFoodCatalog, type CatalogFood, type PhotoAnalysis } from "./photo-analysis.js";
import "../nutrition.css";

const meals = ["Desayuno", "Almuerzo", "Merienda", "Cena", "Colación"];
const cases = {
  merienda: { foods: [{ name: "panqueques", uncertain: false }, { name: "fresas", uncertain: false }, { name: "plátano", uncertain: false }], restantes: null },
  almuerzo: { foods: [{ name: "carne", uncertain: false }, { name: "arroz", uncertain: false }, { name: "huevo", uncertain: false }, { name: "mayonesa", uncertain: false }], restantes: null },
  arroz: { foods: [{ name: "arroz", uncertain: false }, { name: "frijoles", uncertain: false }, { name: "carne", uncertain: false }, { name: "pescado", uncertain: false }], restantes: null },
} satisfies Record<string, PhotoAnalysis>;

function SaveQaScreenshot(): ReactElement {
  const [data, setData] = useState("");
  // This utility only exists in the isolated QA build. No upload or network request.
  function saveCapturedJpeg(): void {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length > 4_000_000) return;
    try {
      const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
      if (bytes[0] !== 255 || bytes[1] !== 216) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "forma-revision-porciones.jpg";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setData("");
    } catch { /* A malformed QA screenshot is ignored. */ }
  }
  return <main className="nutrition-qa nutrition-form">
    <label>JPEG de prueba<textarea value={data} onChange={(event) => setData(event.currentTarget.value)} /></label>
    <button className="primary-button" type="button" onClick={saveCapturedJpeg}>Descargar captura de prueba</button>
  </main>;
}

export default function NutritionReviewQa(): ReactElement {
  return new URLSearchParams(window.location.search).has("exportar-captura") ? <SaveQaScreenshot /> : <ReviewQa />;
}

function ReviewQa(): ReactElement {
  const [catalog, setCatalog] = useState<CatalogFood[] | null>(null);
  const [error, setError] = useState(false);
  const [caseName, setCaseName] = useState<keyof typeof cases>("almuerzo");
  const [saved, setSaved] = useState<PhotoEntry[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => { void loadFoodCatalog().then(setCatalog, () => setError(true)); }, []);

  return <main className="nutrition-qa">
    <header className="nutrition-heading">
      <div><p className="eyebrow">FORMA · NUTRICIÓN</p><h1>Revisá tu comida</h1><p className="screen-subtitle">Vista de prueba. No guarda datos ni vuelve a consultar a la IA.</p></div>
    </header>
    <div className="nutrition-form nutrition-qa-picker"><label>Plato de prueba<select value={caseName} onChange={(event) => { setCaseName(event.currentTarget.value as keyof typeof cases); setSaved(null); }}>
      <option value="almuerzo">Almuerzo</option><option value="merienda">Merienda</option><option value="arroz">Arroz y porotos</option>
    </select></label></div>
    {error ? <p role="alert">No se pudo cargar el catálogo.</p> : catalog === null ? <p role="status">Cargando alimentos…</p> : <>
      <section className="nutrition-editor nutrition-qa-card">
        <FoodPhotoReview key={caseName + version} analysis={cases[caseName]} catalog={catalog} meals={meals} onSave={setSaved} onManual={() => { setSaved(null); setVersion((v) => v + 1); }} onReset={() => { setSaved(null); setVersion((v) => v + 1); }} />
      </section>
      {saved && <section className="nutrition-qa-saved" aria-label="Registro simulado">
        <p role="status">Confirmado en la prueba, sin modificar el diario.</p>
        <ul>{saved.map((entry, index) => <li key={index}>{entry.name}: {entry.kcal} kcal</li>)}</ul>
      </section>}
    </>}
  </main>;
}
