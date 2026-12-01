import { useEffect, useState } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { FoodPhotoError, prepareFoodPhoto } from "../platform/food-photo.js";
import { analyzeFoodPhoto, loadFoodCatalog, macrosFor, mealForHour, PhotoAnalysisError, sumMacros, toDetectedFoods, type DetectedFood, type PhotoAnalysis } from "./photo-analysis.js";

export type PhotoEntry = { name: string; meal: string; protein: number; carbs: number; fats: number };

type Props = { aiUrl: string | null; accessToken: string | null; meals: string[]; onSave: (entries: PhotoEntry[]) => void };
type Phase =
  | { kind: "pick" }
  | { kind: "analyzing"; preview: string }
  | { kind: "result"; preview: string; analysis: PhotoAnalysis; foods: DetectedFood[] }
  | { kind: "error"; preview: string | null; message: string };

/** Sacar o elegir una foto, ver lo que reconoció la IA, corregir gramos y guardar. */
export function FoodPhotoAnalyzer({ aiUrl, accessToken, meals, onSave }: Props): ReactElement {
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const [meal, setMeal] = useState(() => mealForHour(new Date().getHours()));
  const preview = phase.kind === "pick" ? null : phase.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (!aiUrl) return <p className="nutrition-form-hint photo-notice">El análisis por foto todavía no está conectado en esta versión de la app.</p>;
  if (!accessToken) return <p className="nutrition-form-hint photo-notice">Para usar la foto tenés que entrar con tu cuenta: tocá tu perfil arriba a la derecha. Cada cuenta tiene un cupo de fotos por día.</p>;

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !aiUrl || !accessToken) return;
    let photo: Blob;
    try {
      photo = await prepareFoodPhoto(file);
    } catch (error) {
      setPhase({ kind: "error", preview: null, message: error instanceof FoodPhotoError ? error.message : "No pudimos leer esa foto. Probá con otra." });
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhase({ kind: "analyzing", preview: url });
    try {
      const [analysis, catalog] = await Promise.all([analyzeFoodPhoto({ url: aiUrl, token: accessToken, photo }), loadFoodCatalog()]);
      setPhase({ kind: "result", preview: url, analysis, foods: toDetectedFoods(analysis, catalog) });
    } catch (error) {
      setPhase({ kind: "error", preview: url, message: error instanceof PhotoAnalysisError ? error.message : "No se pudo cargar la tabla de alimentos. Probá de nuevo." });
    }
  }

  const pickers = <div className="photo-pickers">
    <label className="primary-button full-button photo-picker">Sacar foto<input type="file" accept="image/*" capture="environment" onChange={(event) => void handleFile(event)} /></label>
    <label className="secondary-button full-button photo-picker">Elegir de la galería<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={(event) => void handleFile(event)} /></label>
  </div>;

  if (phase.kind === "pick") return <div className="nutrition-form">
    <p className="nutrition-form-hint">Sacá la foto desde arriba, con el plato completo y buena luz. La IA reconoce los alimentos y estima los gramos; después los podés corregir antes de guardar.</p>
    {pickers}
    <p className="nutrition-form-hint">La foto no se guarda: se achica, se le borran los datos de ubicación y se descarta después del análisis.</p>
  </div>;

  if (phase.kind === "analyzing") return <div className="nutrition-form">
    <img className="photo-preview is-busy" src={phase.preview} alt="Tu comida" />
    <p className="photo-status" role="status">Analizando la foto… puede tardar unos segundos.</p>
  </div>;

  if (phase.kind === "error") return <div className="nutrition-form">
    {phase.preview ? <img className="photo-preview" src={phase.preview} alt="Tu comida" /> : null}
    <p className="form-error" role="alert">{phase.message}</p>
    {pickers}
  </div>;

  const { analysis, foods } = phase;
  const setFoods = (next: DetectedFood[]) => setPhase({ ...phase, foods: next });
  const rows = foods.map((food) => ({ food, macros: macrosFor(food.per100g, food.grams) }));
  const total = sumMacros(rows.map((row) => row.macros));
  const nothing = analysis.status === "no_food" || analysis.status === "blurry" || (foods.length === 0 && analysis.unknown_foods.length === 0);

  return <div className="nutrition-form">
    <img className="photo-preview" src={phase.preview} alt="Tu comida" />
    {nothing ? <>
      <p className="form-error" role="alert">{analysis.status === "blurry" ? "La foto salió borrosa. Probá de nuevo con más luz." : "No encontramos comida en la foto. Probá con otra."}</p>
      {pickers}
    </> : <>
      {analysis.status === "uncertain" ? <p className="nutrition-form-hint">La IA no está segura. Revisá bien cada alimento y los gramos.</p> : null}
      <div className="photo-foods">{rows.map(({ food, macros }, index) => <article className="photo-food" key={food.id}>
        <div className="photo-food-head"><strong>{food.name}</strong><button type="button" className="photo-remove" aria-label={`Quitar ${food.name}`} onClick={() => setFoods(foods.filter((_, other) => other !== index))}>×</button></div>
        <div className="photo-food-body">
          <label>Gramos<input type="number" inputMode="numeric" min="1" max="1500" step="1" value={food.grams} onChange={(event) => { const grams = Math.min(1500, Math.max(0, Math.round(Number(event.currentTarget.value) || 0))); setFoods(foods.map((item, other) => other === index ? { ...item, grams } : item)); }} /></label>
          <small>IA: entre {food.min} y {food.max} g<br />{macros.kcal} kcal · P {macros.protein} · C {macros.carbs} · G {macros.fats}</small>
        </div>
      </article>)}</div>
      {analysis.unknown_foods.length > 0 ? <p className="nutrition-form-hint">No están en la tabla de alimentos: <b>{analysis.unknown_foods.join(", ")}</b>. Cargalos a mano con «Agregar».</p> : null}
      {analysis.questions.length > 0 ? <div className="photo-questions"><span>Para afinar el cálculo</span><ul>{analysis.questions.map((question) => <li key={question.kind}>{question.text}</li>)}</ul><small>Si la respuesta es sí (por ejemplo, aceite), sumalo a mano con «Agregar».</small></div> : null}
      <label>Momento del día<select value={meal} onChange={(event) => setMeal(event.currentTarget.value)}>{meals.map((option) => <option key={option}>{option}</option>)}</select></label>
      <div className="photo-total"><span>Total</span><strong>{total.kcal} kcal</strong><small>P {total.protein} g · C {total.carbs} g · G {total.fats} g</small></div>
      <button className="primary-button full-button" type="button" disabled={rows.every((row) => row.food.grams < 1)} onClick={() => onSave(rows.filter((row) => row.food.grams >= 1).map(({ food, macros }) => ({ name: `${food.name} (${food.grams} g)`, meal, protein: macros.protein, carbs: macros.carbs, fats: macros.fats })))}>Guardar en mi día</button>
      {analysis.restantes !== null ? <p className="nutrition-form-hint photo-remaining">Te quedan {analysis.restantes} {analysis.restantes === 1 ? "foto" : "fotos"} hoy.</p> : null}
    </>}
  </div>;
}
