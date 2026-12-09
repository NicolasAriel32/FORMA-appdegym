import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { FoodPhotoError, prepareFoodPhoto } from "../platform/food-photo.js";
import { analyzeFoodPhoto, loadFoodCatalog, PhotoAnalysisError, type CatalogFood, type PhotoAnalysis } from "./photo-analysis.js";
import { FoodPhotoReview, type PhotoEntry } from "./FoodPhotoReview.js";
export { FoodPhotoReview, type PhotoEntry } from "./FoodPhotoReview.js";

type Props = { aiUrl: string; accessToken: string | null; online: boolean; meals: string[]; onSave: (entries: PhotoEntry[]) => void; onManual: () => void };
type Phase =
  | { kind: "pick" }
  | { kind: "analyzing"; preview: string | null }
  | { kind: "result"; preview: string; analysis: PhotoAnalysis; catalog: CatalogFood[] }
  | { kind: "error"; preview: string | null; message: string };

export function FoodPhotoAnalyzer({ aiUrl, accessToken, online, meals, onSave, onManual }: Props): ReactElement {
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const photoTask = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const preview = phase.kind === "pick" ? null : phase.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => photoTask.current?.abort(), []);

  if (phase.kind !== "result" && (!accessToken || !online)) return <div className="nutrition-form">
    <p className="nutrition-form-hint photo-notice">{!online ? "El análisis de fotos necesita internet. La carga manual funciona sin conexión." : "Para analizar una foto, iniciá sesión desde Perfil. Podés cargar la comida a mano sin una cuenta."}</p>
    <button className="primary-button full-button" type="button" onClick={onManual}>Cargar a mano</button>
  </div>;

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !accessToken || photoTask.current !== null) return;
    const task = new AbortController();
    photoTask.current = task;
    setPhase({ kind: "analyzing", preview: null });
    let url: string | null = null;
    try {
      // Confirmá que el catálogo esté disponible antes de reservar una foto.
      const [photo, catalog] = await Promise.all([prepareFoodPhoto(file), loadFoodCatalog()]);
      if (task.signal.aborted) return;
      url = URL.createObjectURL(photo);
      setPhase({ kind: "analyzing", preview: url });
      const analysis = await analyzeFoodPhoto({ url: aiUrl, token: accessToken, photo, signal: task.signal });
      if (task.signal.aborted) return;
      setPhase({ kind: "result", preview: url, analysis, catalog });
    } catch (error) {
      if (task.signal.aborted) return;
      setPhase({ kind: "error", preview: url, message: error instanceof FoodPhotoError || error instanceof PhotoAnalysisError
        ? error.message : "No pudimos preparar la foto. Probá con otra o cargá a mano." });
    } finally {
      if (task.signal.aborted && url) URL.revokeObjectURL(url);
      if (photoTask.current === task) photoTask.current = null;
    }
  }

  function reset(): void {
    photoTask.current?.abort();
    photoTask.current = null;
    setPhase({ kind: "pick" });
  }

  const pickers = <div className="photo-pickers">
    <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={(event) => void handleFile(event)} />
    <input ref={gallery} hidden type="file" accept="image/*,.heic,.heif" onChange={(event) => void handleFile(event)} />
    <button type="button" className="primary-button full-button" onClick={() => camera.current?.click()}>Sacar foto</button>
    <button type="button" className="secondary-button full-button" onClick={() => gallery.current?.click()}>Elegir de la galería</button>
  </div>;
  const manual = <button type="button" className="secondary-button full-button" onClick={onManual}>Cargar a mano</button>;

  if (phase.kind === "pick") return <div className="nutrition-form">
    <p className="nutrition-form-hint">Sacá la foto desde arriba, con buena luz y solo tu plato dentro del encuadre.</p>
    <p className="nutrition-form-hint">La foto se envía a Cloudflare para analizarla. FORMA no la guarda ni calcula las porciones por vos.</p>
    {pickers}{manual}
  </div>;

  if (phase.kind === "analyzing") return <div className="nutrition-form">
    {preview && <img className="photo-preview" src={preview} alt="Foto del plato" />}
    <p className="photo-status" role="status">Analizando el plato…</p>
    <button className="secondary-button full-button" type="button" onClick={reset}>Volver</button>{manual}
  </div>;

  if (phase.kind === "error") return <div className="nutrition-form">
    {preview && <img className="photo-preview" src={preview} alt="Foto del plato" />}
    <p className="form-error" role="alert">{phase.message}</p>
    {pickers}{manual}
  </div>;

  return <FoodPhotoReview analysis={phase.analysis} catalog={phase.catalog} preview={phase.preview} meals={meals}
    onSave={onSave} onManual={onManual} onReset={reset} />;
}
