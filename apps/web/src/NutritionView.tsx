import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactElement } from "react";
import "./nutrition.css";
import { nutritionKey } from "./cloudSync.js";
import type { PhotoEntry } from "./nutrition/FoodPhotoAnalyzer.js";
const FoodPhotoAnalyzer = lazy(() => import("./nutrition/FoodPhotoAnalyzer.js").then((module) => ({ default: module.FoodPhotoAnalyzer })));
import { BodyProfileError, estimateMacroTargets, type ActivityLevel, type BodyGoal, type BodyProfile, type BiologicalSex } from "../../../packages/domain/src/nutrition-targets.js";
function configuredPhotoOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/" ? url.origin : null;
  } catch { return null; }
}
const validPhotoUrl = configuredPhotoOrigin(import.meta.env.VITE_NUTRITION_AI_URL);

type Goals = { calories: number; protein: number; carbs: number; fats: number };
type FoodEntry = { id: string; name: string; meal: string; protein: number; carbs: number; fats: number; date: string; kcal?: number };
type NutritionData = { goals: Goals; entries: FoodEntry[]; goalsConfigured: boolean; profile?: BodyProfile };

const defaultGoals: Goals = { calories: 2230, protein: 160, carbs: 240, fats: 70 };
const meals = ["Desayuno", "Almuerzo", "Merienda", "Cena", "Colación"];
const activityOptions: Array<{ value: ActivityLevel; label: string }> = [
  { value: "sedentary", label: "Sedentario · poco o nada de ejercicio" },
  { value: "light", label: "Liviano · 1 a 3 entrenamientos por semana" },
  { value: "moderate", label: "Moderado · 3 a 5 entrenamientos por semana" },
  { value: "high", label: "Alto · 6 a 7 entrenamientos por semana" },
  { value: "very_high", label: "Muy alto · trabajo físico + entrenamiento" },
];
const goalOptions: Array<{ value: BodyGoal; label: string }> = [
  { value: "lose", label: "Bajar grasa" },
  { value: "maintain", label: "Mantener" },
  { value: "gain", label: "Ganar músculo" },
];

function todayKey(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function readNutritionData(key: string): NutritionData {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof parsed === "object" && parsed !== null) {
      const value = parsed as Partial<NutritionData>;
      if (typeof value.goals === "object" && value.goals !== null && Array.isArray(value.entries)) {
        const goals = value.goals as Partial<Goals>;
        if ([goals.calories, goals.protein, goals.carbs, goals.fats].every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0)) {
          const entries = value.entries.filter((entry): entry is FoodEntry =>
            typeof entry === "object" && entry !== null && typeof entry.id === "string" &&
            typeof entry.name === "string" && typeof entry.meal === "string" &&
            typeof entry.date === "string" && Number.isFinite(entry.protein) &&
            Number.isFinite(entry.carbs) && Number.isFinite(entry.fats));
          const result: NutritionData = { goals: goals as Goals, entries, goalsConfigured: value.goalsConfigured === true };
          if (isBodyProfile(value.profile)) result.profile = value.profile;
          return result;
        }
      }
    }
  } catch { /* Storage can be unavailable or contain an old version. */ }
  return { goals: defaultGoals, entries: [], goalsConfigured: false };
}

function isBodyProfile(value: unknown): value is BodyProfile {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as BodyProfile;
  try { estimateMacroTargets(candidate); return true; } catch { return false; }
}

function foodCalories(entry: FoodEntry): number {
  return typeof entry.kcal === "number" && Number.isFinite(entry.kcal) && entry.kcal >= 0
    ? entry.kcal : entry.protein * 4 + entry.carbs * 4 + entry.fats * 9;
}

function mealNow(): string {
  const hour = new Date().getHours();
  return hour < 11 ? "Desayuno" : hour < 15 ? "Almuerzo" : hour < 19 ? "Merienda" : "Cena";
}

function numberFrom(form: FormData, key: string): number {
  const value = Number(form.get(key));
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

/** Una sola clave por teléfono (antes dependía de la identidad del API); con cuenta se guarda también en la nube. */
export function NutritionView({ onBack, onSaved, accessToken, accountId, online }: { onBack: () => void; onSaved: () => void; accessToken: string | null; accountId: string | null; online: boolean }): ReactElement {
  const storageKey = nutritionKey;
  const [data, setData] = useState<NutritionData>(() => readNutritionData(storageKey));
  const [editor, setEditor] = useState<"food" | "photo" | "goals" | "calculator" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (editor !== null && !dialog.current?.open) dialog.current?.showModal(); }, [editor]);
  function closeEditor(): void { dialog.current?.close(); setEditor(null); }
  const [message, setMessage] = useState<string | null>(null);
  const day = todayKey();
  const todaysEntries = useMemo(() => data.entries.filter((entry) => entry.date === day), [data.entries, day]);
  const totals = useMemo(() => todaysEntries.reduce((result, entry) => ({
    protein: result.protein + entry.protein,
    carbs: result.carbs + entry.carbs,
    fats: result.fats + entry.fats,
  }), { protein: 0, carbs: 0, fats: 0 }), [todaysEntries]);
  const calories = Math.round(todaysEntries.reduce((sum, entry) => sum + foodCalories(entry), 0));
  const caloriePercent = data.goals.calories > 0 ? Math.min(100, Math.round(calories / data.goals.calories * 100)) : 0;
  const dateLabel = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const grouped = meals.map((meal) => ({ meal, entries: todaysEntries.filter((entry) => entry.meal === meal) }));

  function save(next: NutritionData): boolean {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setData(next);
      setMessage(null);
      onSaved();
      return true;
    } catch {
      setMessage("No se pudo guardar en este dispositivo. Liberá espacio e intentá de nuevo.");
      return false;
    }
  }

  function saveFood(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;
    const entry: FoodEntry = {
      id: crypto.randomUUID(),
      name,
      meal: String(form.get("meal") ?? meals[0]),
      protein: numberFrom(form, "protein"),
      carbs: numberFrom(form, "carbs"),
      fats: numberFrom(form, "fats"),
      date: day,
    };
    if (save({ ...data, entries: [entry, ...data.entries].slice(0, 500) })) closeEditor();
  }

  function saveGoals(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const goals = {
      calories: numberFrom(form, "calories"),
      protein: numberFrom(form, "protein"),
      carbs: numberFrom(form, "carbs"),
      fats: numberFrom(form, "fats"),
    };
    if (save({ ...data, goals, goalsConfigured: true })) closeEditor();
  }

  function saveCalculatedGoals(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const profile: BodyProfile = {
      sex: String(form.get("sex")) as BiologicalSex,
      ageYears: Number(form.get("age")),
      weightKg: Number(String(form.get("weight")).replace(",", ".")),
      heightCm: Number(form.get("height")),
      activity: String(form.get("activity")) as ActivityLevel,
      goal: String(form.get("goal")) as BodyGoal,
    };
    try {
      const targets = estimateMacroTargets(profile);
      if (save({ ...data, profile, goalsConfigured: true, goals: { calories: targets.calories, protein: targets.protein, carbs: targets.carbs, fats: targets.fats } })) closeEditor();
    } catch (error) {
      setMessage(error instanceof BodyProfileError ? error.message : "No se pudo calcular. Revisá los datos e intentá de nuevo.");
    }
  }

  function savePhotoEntries(entries: PhotoEntry[]): void {
    if (entries.length === 0) return;
    const added = entries.map((entry) => ({ ...entry, id: crypto.randomUUID(), date: todayKey() }));
    if (save({ ...data, entries: [...added, ...data.entries].slice(0, 500) })) closeEditor();
  }
  function openEditor(kind: typeof editor): void { setMessage(null); setEditor(kind); }

  const profile = data.profile;
  return <div className="screen-stack nutrition-screen">
    <header className="nutrition-heading">
      <div><p className="eyebrow">NUTRICIÓN · REGISTRO PERSONAL</p><h1>Tu día, a tu medida.</h1><p className="screen-subtitle">{dateLabel}</p></div>
      <button className="nutrition-back" type="button" onClick={onBack} aria-label="Volver al inicio">←</button>
    </header>

    <div className="nutrition-log-actions" aria-label="Registrar comida">
      {validPhotoUrl && <button type="button" className="primary-button" onClick={() => openEditor("photo")}>Registrar con foto</button>}
      <button type="button" className={validPhotoUrl ? "secondary-button" : "primary-button"} onClick={() => openEditor("food")}>Cargar a mano</button>
    </div>

    <section className="nutrition-hero">
      <div className="nutrition-hero-copy"><p className="nutrition-kicker">ENERGÍA DE HOY</p><strong>{calories.toLocaleString("es-AR")}</strong><span>kcal estimadas</span><small>según los alimentos registrados</small></div>
      <div className="nutrition-ring" style={{ background: "conic-gradient(#c2b5ff " + caloriePercent + "%, rgba(255,255,255,.09) 0)" }} role="img" aria-label={calories + " de " + data.goals.calories + " kilocalorías registradas"}>
        <div><strong>{Math.max(0, data.goals.calories - calories).toLocaleString("es-AR")}</strong><span>kcal restantes</span></div>
      </div>
      <div className="nutrition-hero-footer"><span>Meta diaria</span><strong>{data.goals.calories.toLocaleString("es-AR")} kcal</strong></div>
    </section>

    <section className="nutrition-macros" aria-label="Progreso de macronutrientes">
      <MacroCard label="Proteína" short="P" value={totals.protein} target={data.goals.protein} tone="violet" />
      <MacroCard label="Carbohidratos" short="C" value={totals.carbs} target={data.goals.carbs} tone="blue" />
      <MacroCard label="Grasas" short="G" value={totals.fats} target={data.goals.fats} tone="orange" />
    </section>

    <section className="nutrition-target-row">
      <div><span className="nutrition-kicker">TUS OBJETIVOS</span><strong>{profile ? "Calculados con tus datos" : data.goalsConfigured ? "Configurados por vos" : "Metas de ejemplo"}</strong><small>{profile ? `${goalOptions.find((option) => option.value === profile.goal)?.label ?? ""} · ${profile.weightKg} kg · ${profile.heightCm} cm. Podés ajustarlos a mano.` : data.goalsConfigured ? "Tus objetivos son editables cuando cambie tu plan." : "Calculalos con tu peso, altura, edad y objetivo, o cargalos a mano."} No reemplaza asesoramiento profesional.</small></div>
      <div className="nutrition-goal-actions"><button className="nutrition-edit-goals is-primary" type="button" onClick={() => { setMessage(null); setEditor("calculator"); }}>{profile ? "Recalcular" : "Calcular"}</button><button className="nutrition-edit-goals" type="button" onClick={() => { setMessage(null); setEditor("goals"); }}>Editar</button></div>
    </section>

    <section className="nutrition-food-section">
      <div className="section-heading"><div><p className="eyebrow">REGISTRO DIARIO</p><h2>Comidas y alimentos</h2></div><button className="nutrition-add" type="button" onClick={() => openEditor("food")}><span>＋</span> Agregar</button></div>
      {message && editor === null ? <p className="form-error" role="alert">{message}</p> : null}
      <div className="nutrition-meal-list">{grouped.map(({ meal, entries }) => <section className="nutrition-meal" key={meal}>
        <div className="nutrition-meal-heading"><h3>{meal}</h3><span>{entries.length === 0 ? "Sin registros" : entries.length + (entries.length === 1 ? " alimento" : " alimentos")}</span></div>
        {entries.map((entry) => <article className="nutrition-food-entry" key={entry.id}>
          <div><strong>{entry.name}</strong><small>P {entry.protein} g · C {entry.carbs} g · G {entry.fats} g</small></div>
          <span>{Math.round(foodCalories(entry))} kcal</span>
        </article>)}
      </section>)}</div>
    </section>

    <p className="nutrition-footnote">Las calorías son estimadas: se calculan a partir de los macros que cargás o del catálogo de alimentos.</p>

    {editor !== null ? <dialog className="nutrition-native-dialog" ref={dialog} aria-labelledby="nutrition-editor-title" onCancel={(event) => { event.preventDefault(); closeEditor(); }}>
      <section className="nutrition-editor">
        <div className="drawer-header"><div><p className="eyebrow">{editor === "food" || editor === "photo" ? "REGISTRO DEL DÍA" : editor === "calculator" ? "ESTIMACIÓN PERSONAL" : "CONFIGURACIÓN PERSONAL"}</p><h2 id="nutrition-editor-title">{editor === "photo" ? "Registrar con foto" : editor === "food" ? "Agregar alimento" : editor === "calculator" ? "Calcular tus metas" : "Tus metas diarias"}</h2></div><button className="close-button" type="button" onClick={closeEditor} aria-label="Cerrar">×</button></div>
        {message ? <p className="form-error" role="alert">{message}</p> : null}
        {editor === "photo" && validPhotoUrl ? <Suspense fallback={<p role="status">Preparando la cámara…</p>}>
          <FoodPhotoAnalyzer key={accountId ?? "guest"} aiUrl={validPhotoUrl} accessToken={accessToken} online={online} meals={meals} onSave={savePhotoEntries} onManual={() => openEditor("food")} />
        </Suspense> : editor === "calculator" ? <form className="nutrition-form" onSubmit={saveCalculatedGoals} noValidate>
          <p className="nutrition-form-hint">Usamos la fórmula Mifflin-St Jeor para estimar tu gasto diario y repartir proteína, grasas y carbohidratos. Es un punto de partida: después podés editar cada valor.</p>
          <fieldset className="nutrition-choice"><legend>Objetivo</legend>{goalOptions.map((option) => <label key={option.value}><input type="radio" name="goal" value={option.value} defaultChecked={(profile?.goal ?? "maintain") === option.value} /><span>{option.label}</span></label>)}</fieldset>
          <fieldset className="nutrition-choice"><legend>Sexo (para la fórmula)</legend><label><input type="radio" name="sex" value="male" defaultChecked={(profile?.sex ?? "male") === "male"} /><span>Masculino</span></label><label><input type="radio" name="sex" value="female" defaultChecked={profile?.sex === "female"} /><span>Femenino</span></label></fieldset>
          <div className="nutrition-form-grid"><label>Edad (años)<input name="age" type="number" inputMode="numeric" min="16" max="90" step="1" required defaultValue={profile?.ageYears ?? ""} placeholder="Ej. 26" autoComplete="off" /></label><label>Peso (kg)<input name="weight" type="number" inputMode="decimal" min="35" max="250" step="0.1" required defaultValue={profile?.weightKg ?? ""} placeholder="Ej. 75" autoComplete="off" /></label><label>Altura (cm)<input name="height" type="number" inputMode="numeric" min="130" max="230" step="1" required defaultValue={profile?.heightCm ?? ""} placeholder="Ej. 175" autoComplete="off" /></label></div>
          <label>Actividad semanal<select name="activity" defaultValue={profile?.activity ?? "moderate"}>{activityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <p className="nutrition-form-hint">Si tenés una condición médica, estás embarazada o sos menor de 18, consultá a un profesional antes de seguir estas metas.</p>
          <button className="primary-button full-button" type="submit">Calcular y guardar metas</button>
        </form> : editor === "food" ? <form className="nutrition-form" onSubmit={saveFood}>
          <label>Alimento o comida<input name="name" required maxLength={100} placeholder="Ej. Yogur con avena…" autoComplete="off" /></label>
          <label>Momento del día<select name="meal" defaultValue={mealNow()}>{meals.map((meal) => <option key={meal}>{meal}</option>)}</select></label>
          <p className="nutrition-form-label">Macronutrientes por porción</p>
          <div className="nutrition-form-grid"><label>Proteína (g)<input name="protein" type="number" inputMode="decimal" min="0" step="0.1" defaultValue="0" /></label><label>Carbohidratos (g)<input name="carbs" type="number" inputMode="decimal" min="0" step="0.1" defaultValue="0" /></label><label>Grasas (g)<input name="fats" type="number" inputMode="decimal" min="0" step="0.1" defaultValue="0" /></label></div>
          <p className="nutrition-form-hint">Ingresá los valores de la etiqueta o de tu fuente de información.</p>
          <button className="primary-button full-button" type="submit">Guardar alimento</button>
        </form> : <form className="nutrition-form" onSubmit={saveGoals}>
          <p className="nutrition-form-hint">Cargá los objetivos que definiste para vos. No se calculan automáticamente.</p>
          <div className="nutrition-form-grid"><label>Calorías (kcal)<input name="calories" type="number" inputMode="numeric" min="0" step="1" defaultValue={data.goals.calories} /></label><label>Proteína (g)<input name="protein" type="number" inputMode="numeric" min="0" step="1" defaultValue={data.goals.protein} /></label><label>Carbohidratos (g)<input name="carbs" type="number" inputMode="numeric" min="0" step="1" defaultValue={data.goals.carbs} /></label><label>Grasas (g)<input name="fats" type="number" inputMode="numeric" min="0" step="1" defaultValue={data.goals.fats} /></label></div>
          <button className="primary-button full-button" type="submit">Guardar objetivos</button>
        </form>}
      </section>
    </dialog> : null}
  </div>;
}

function MacroCard({ label, short, value, target, tone }: { label: string; short: string; value: number; target: number; tone: "violet" | "blue" | "orange" }): ReactElement {
  const percent = target > 0 ? Math.min(100, Math.round(value / target * 100)) : 0;
  return <article className={"macro-card macro-" + tone}>
    <div className="macro-topline"><span>{short}</span><small>{percent}%</small></div>
    <strong>{Math.round(value)}<small> / {target} g</small></strong>
    <span className="macro-label">{label}</span>
    <div className="macro-track"><i style={{ width: percent + "%" }} /></div>
  </article>;
}
