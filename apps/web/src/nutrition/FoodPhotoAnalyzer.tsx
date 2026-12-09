import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { FoodPhotoError, prepareFoodPhoto } from "../platform/food-photo.js";
import { analyzeFoodPhoto, loadFoodCatalog, macrosFor, mealForHour, PhotoAnalysisError, sumMacros, toDetectedFoods, type CatalogFood, type PhotoAnalysis } from "./photo-analysis.js";

export type PhotoEntry = { name: string; meal: string; protein: number; carbs: number; fats: number; kcal: number };
type Props = { aiUrl: string; accessToken: string | null; online: boolean; meals: string[]; onSave: (entries: PhotoEntry[]) => void; onManual: () => void };
type Row = { key: string; food: CatalogFood; grams: string; range?: [number, number] };
type Phase =
  | { kind: "pick" }
  | { kind: "analyzing"; preview: string | null }
  | { kind: "result"; preview: string; analysis: PhotoAnalysis; catalog: CatalogFood[] }
  | { kind: "error"; preview: string | null; message: string };

const normalized = (input: string) => input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const gramsFor = (value: string): number | null => {
  const result = Number(value);
  return Number.isInteger(result) && result >= 1 && result <= 1500 ? result : null;
};

export function FoodPhotoAnalyzer({ aiUrl, accessToken, online, meals, onSave, onManual }: Props): ReactElement {
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });
  const [rows, setRows] = useState<Row[]>([]);
  const [finder, setFinder] = useState<{ replacing: string | null; query: string } | null>(null);
  const [meal, setMeal] = useState(() => mealForHour(new Date().getHours()));
  const photoTask = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const queryInput = useRef<HTMLInputElement>(null);
  const preview = phase.kind === "pick" ? null : phase.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => photoTask.current?.abort(), []);
  useEffect(() => { if (finder) queryInput.current?.focus(); }, [finder !== null]);

  if (!accessToken || !online) return <div className="nutrition-form">
    <p className="nutrition-form-hint photo-notice">{!online ? "El análisis de fotos necesita internet. La carga manual funciona sin conexión." : "Para analizar una foto, iniciá sesión desde Perfil. Podés cargar la comida a mano sin una cuenta."}</p>
    <button className="primary-button full-button" type="button" onClick={onManual}>Cargar a mano</button>
  </div>;

  async function handleFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !accessToken || photoTask.current !== null) return;
    const task = new AbortController();
    photoTask.current = task;
    setFinder(null);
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
      const detected = toDetectedFoods(analysis, catalog);
      setRows(detected.flatMap((item) => {
        const food = catalog.find(({ id }) => id === item.id);
        return food ? [{ key: crypto.randomUUID(), food, grams: String(item.grams), range: [item.min, item.max] }] : [];
      }));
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
    setFinder(null);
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
    <p className="nutrition-form-hint">La foto se envía a Cloudflare para analizarla. FORMA no la guarda. Revisá siempre los alimentos y las porciones antes de registrar.</p>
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

  const { analysis, catalog } = phase;
  const calculated = rows.map((row) => {
    const grams = gramsFor(row.grams);
    return { row, grams, macros: grams === null ? null : macrosFor(row.food.per100g, grams) };
  });
  const total = sumMacros(calculated.flatMap(({ macros }) => macros ? [macros] : []));
  const entries = calculated.flatMap(({ row, grams, macros }) => grams === null || macros === null ? [] : [{
    name: `${row.food.name} (${grams} g)`, meal, protein: macros.protein, carbs: macros.carbs, fats: macros.fats, kcal: macros.kcal,
  }]);
  const term = normalized(finder?.query ?? "");
  const matches = term.length >= 2 ? catalog.filter(({ name }) => normalized(name).includes(term)).slice(0, 8) : [];

  function selectFood(food: CatalogFood): void {
    if (!finder) return;
    if (finder.replacing) setRows(rows.map((row) => row.key === finder.replacing
      ? { key: row.key, food, grams: row.grams } : row));
    else setRows([...rows, { key: crypto.randomUUID(), food, grams: "" }]);
    setFinder(null);
  }

  return <div className="nutrition-form">
    {preview && <img className="photo-preview" src={preview} alt="Foto del plato" />}
    <p className="nutrition-form-hint">{analysis.status === "blurry" ? "La foto salió borrosa. Probá otra o buscá los alimentos en el catálogo." :
      analysis.status === "no_food" ? "No encontramos comida. Probá otra foto o agregá lo que comiste." :
      "Porciones estimadas. Revisá lo que reconoció y agregá lo que no se ve, como aceite o aderezos."}</p>
    {analysis.unknown_foods.length > 0 && <p className="nutrition-form-hint">Sin identificar: {analysis.unknown_foods.join(", ")}.</p>}
    <div className="photo-foods">{calculated.map(({ row, macros }) => <article className="photo-food" key={row.key}>
      <div className="photo-food-head"><strong>{row.food.name}</strong><button type="button" className="photo-remove" aria-label={`Quitar ${row.food.name}`} onClick={() => setRows(rows.filter((item) => item.key !== row.key))}>×</button></div>
      <div className="photo-food-body">
        <label>Gramos de {row.food.name}<input inputMode="numeric" value={row.grams} placeholder="Ej. 150" maxLength={4} onChange={(event) => setRows(rows.map((item) => item.key === row.key ? { ...item, grams: event.currentTarget.value.replace(/[^0-9]/g, "") } : item))} /></label>
        <small>{row.range && <>Rango inicial: {row.range[0]}–{row.range[1]} g<br /></>}{macros ? `${macros.kcal} kcal` : "Ingresá entre 1 y 1500 g"}</small>
      </div>
      <button type="button" className="secondary-button" aria-label={`Cambiar ${row.food.name}`} onClick={() => setFinder({ replacing: row.key, query: "" })}>Cambiar alimento</button>
    </article>)}</div>
    {analysis.questions.length > 0 && <details className="photo-questions"><summary>Qué puede faltar en la foto</summary><ul>{analysis.questions.map((question) => <li key={question.kind}>{question.text}</li>)}</ul></details>}
    <button type="button" className="secondary-button full-button" onClick={() => setFinder({ replacing: null, query: "" })}>Agregar del catálogo</button>
    {finder && <section className="photo-food" aria-label="Buscar en el catálogo">
      <label>Buscá un alimento<input ref={queryInput} type="search" placeholder="Ej. aceite, arroz, huevo" value={finder.query} onChange={(event) => setFinder({ ...finder, query: event.currentTarget.value })} /></label>
      <div className="photo-pickers">{matches.map((food) => <button className="secondary-button" type="button" key={food.id} onClick={() => selectFood(food)}>{food.name}</button>)}</div>
      {term.length >= 2 && matches.length === 0 && <small role="status">No aparece en el catálogo. Podés cargarlo a mano después de guardar el resto.</small>}
      <button type="button" className="secondary-button" onClick={() => setFinder(null)}>Cerrar búsqueda</button>
    </section>}
    <label>Momento del día<select value={meal} onChange={(event) => setMeal(event.currentTarget.value)}>{meals.map((option) => <option key={option}>{option}</option>)}</select></label>
    <div className="photo-total"><span>Total estimado</span><strong>{total.kcal} kcal</strong><small>Proteína {total.protein} g · Carbos {total.carbs} g · Grasas {total.fats} g</small></div>
    <button className="primary-button full-button" type="button" disabled={entries.length === 0 || entries.length !== rows.length} onClick={() => onSave(entries)}>Guardar en mi día</button>
    {analysis.restantes !== null && <p className="nutrition-form-hint photo-remaining">Fotos restantes hoy: {analysis.restantes}.</p>}
    <button type="button" className="secondary-button full-button" onClick={reset}>Usar otra foto</button>
    {rows.length === 0 && manual}
  </div>;
}
