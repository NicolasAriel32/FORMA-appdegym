import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { macrosFor, mealForHour, sumMacros, type CatalogFood, type PhotoAnalysis } from "./photo-analysis.js";
import { catalogPortions, catalogSuggestions, distinctSuggestions, gramsFor, searchFoods } from "./portion-review.js";

export type PhotoEntry = { name: string; meal: string; protein: number; carbs: number; fats: number; kcal: number };
type Row = { key: string; suggestion: string; uncertain: boolean; food: CatalogFood | null; grams: string };
type Props = { analysis: PhotoAnalysis; catalog: CatalogFood[]; preview?: string | null; meals: string[]; onSave: (entries: PhotoEntry[]) => void; onManual: () => void; onReset: () => void };

export function FoodPhotoReview({ analysis, catalog, preview, meals, onSave, onManual, onReset }: Props): ReactElement {
  const [rows, setRows] = useState<Row[]>(() => distinctSuggestions(analysis.foods).map((item, index) => ({
    key: String(index), suggestion: item.name, uncertain: item.uncertain, food: null, grams: "",
  })));
  const [finder, setFinder] = useState<{ replacing: string | null; query: string } | null>(null);
  const [meal, setMeal] = useState(() => mealForHour(new Date().getHours()));
  const searchInput = useRef<HTMLInputElement>(null);
  const isSearching = finder !== null;
  useEffect(() => { if (isSearching) searchInput.current?.focus(); }, [isSearching]);

  function selectFood(key: string | null, food: CatalogFood) {
    setRows((current) => key === null
      ? [...current, { key: crypto.randomUUID(), suggestion: food.name, uncertain: false, food, grams: "" }]
      : current.map((row) => row.key === key ? { ...row, food, grams: "" } : row));
    setFinder(null);
  }

  const entries = rows.flatMap((row) => {
    const grams = gramsFor(row.grams);
    if (row.food === null || grams === null) return [];
    return [{ ...macrosFor(row.food.per100g, grams), meal, name: `${row.food.name} (${String(grams).replace(".", ",")} g)` }];
  });
  const total = sumMacros(entries);
  const missing = rows.length - entries.length;

  return <div className="nutrition-form">
    {preview && <img className="photo-preview" src={preview} alt="Foto del plato" />}
    <p className="nutrition-form-hint">La foto solo sugiere nombres. Confirmá qué comiste y en qué cantidad antes de sumar al día.</p>
    {rows.length === 0 && <p className="nutrition-form-hint" role="status">No hay sugerencias para confirmar. Buscá los alimentos o probá con otra foto.</p>}
    <div className="photo-foods">{rows.map((row) => {
      const choices = row.food ? [] : catalogSuggestions(row.suggestion, catalog);
      const portions = row.food ? catalogPortions(row.food) : [];
      const selected = portions.findIndex(({ grams }) => gramsFor(row.grams) === grams);
      return <article className="photo-food" key={row.key}>
        <div className="photo-food-head">
          <strong>{row.food?.name ?? row.suggestion}</strong>
          <button type="button" className="photo-remove" aria-label={`Quitar ${row.food?.name ?? row.suggestion}`} onClick={() => {
            setRows((current) => current.filter((item) => item.key !== row.key));
            if (finder?.replacing === row.key) setFinder(null);
          }}>×</button>
        </div>
        {row.food === null ? <>
          <p className="nutrition-form-hint">{choices.length === 0 ? "Sin coincidencia clara. Buscá un alimento o quitá la sugerencia." : row.uncertain || choices.length > 1 ? "Confirmá cuál era." : "Confirmá si era este alimento."}</p>
          <div className="photo-choices">{choices.map((food) =>
            <button type="button" className="secondary-button" key={food.id} aria-label={`Elegir ${food.name}`} onClick={() => selectFood(row.key, food)}>{food.name}</button>
          )}</div>
        </> : <>
          <div className="photo-food-body">
            {portions.length > 0 && <label>Porción de {row.food.name}
              <select value={selected >= 0 ? String(selected) : ""} onChange={(event) => {
                const option = event.currentTarget.value;
                const next = option ? String(portions[Number(option)]!.grams).replace(".", ",") : "";
                setRows((current) => current.map((item) => item.key === row.key ? { ...item, grams: next } : item));
              }}>
                <option value="">Elegí una medida</option>
                {portions.map((portion, index) => <option value={String(index)} key={portion.label}>{portion.label} ({String(portion.grams).replace(".", ",")} g)</option>)}
              </select>
            </label>}
            <label>Gramos de {row.food.name}<input inputMode="decimal" value={row.grams} placeholder="Ej. 150" maxLength={7} onChange={(event) => {
              const next = event.currentTarget.value;
              if (/^[\d.,]{0,7}$/.test(next)) setRows((current) => current.map((item) => item.key === row.key ? { ...item, grams: next } : item));
            }} /></label>
          </div>
          {row.grams && gramsFor(row.grams) === null && <small role="status">Ingresá una cantidad entre 1 y 1500 g.</small>}
        </>}
        <button className="secondary-button" type="button" aria-label={`Buscar reemplazo para ${row.food?.name ?? row.suggestion}`} onClick={() => setFinder({ replacing: row.key, query: row.food?.name ?? row.suggestion })}>{row.food ? "Cambiar alimento" : "Buscar en catálogo"}</button>
      </article>;
    })}</div>
    <button className="secondary-button full-button" type="button" onClick={() => setFinder({ replacing: null, query: "" })}>Agregar alimento</button>
    {finder && <section className="photo-food" aria-label="Buscar en el catálogo">
      <label>Buscá un alimento<input ref={searchInput} type="search" placeholder="Ej. aceite, arroz, huevo" value={finder.query} onChange={(event) => setFinder({ ...finder, query: event.currentTarget.value })} /></label>
      <div className="photo-pickers">{searchFoods(finder.query, catalog).map((food) => <button className="secondary-button" type="button" key={food.id} onClick={() => selectFood(finder.replacing, food)}>{food.name}</button>)}</div>
      {finder.query.trim().length >= 2 && searchFoods(finder.query, catalog).length === 0 && <small role="status">Sin coincidencias. Probá otro nombre. Si no está en el catálogo, podés cargarlo a mano.</small>}
      <button className="secondary-button" type="button" onClick={() => setFinder(null)}>Cerrar búsqueda</button>
    </section>}
    <label>Momento del día<select value={meal} onChange={(event) => setMeal(event.currentTarget.value)}>{meals.map((option) => <option key={option}>{option}</option>)}</select></label>
    <div className="photo-total" aria-live="polite">
      <span>{missing ? "Subtotal confirmado" : "Total estimado"}</span>
      {entries.length > 0 ? <><strong>{total.kcal} kcal</strong><small>Proteína {total.protein} g · Carbos {total.carbs} g · Grasas {total.fats} g</small></> : <small>Elegí una porción para ver los valores.</small>}
    </div>
    {missing > 0 && <p className="nutrition-form-hint">Confirmá el alimento y la porción de cada fila, o quitá las que no quieras registrar.</p>}
    <button className="primary-button full-button" type="button" disabled={entries.length === 0 || missing > 0} onClick={() => { if (entries.length > 0 && !missing) onSave(entries); }}>Guardar en mi día</button>
    {analysis.restantes !== null && <p className="nutrition-form-hint photo-remaining">Fotos restantes hoy: {analysis.restantes}.</p>}
    <button className="secondary-button full-button" type="button" onClick={onReset}>Usar otra foto</button>
    <button className="secondary-button full-button" type="button" onClick={onManual}>Cargar a mano</button>
  </div>;
}
