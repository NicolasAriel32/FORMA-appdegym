import { useRef, useState } from "react";
import type { ReactElement } from "react";
import "./set-logger.css";
import { Icon } from "./Icon.js";
import { readExerciseInput, writeExerciseInput } from "./workout/in-progress-input.js";
import { isEffectiveSet, percentOfMax, trainingZones, zoneForRange } from "../../../packages/domain/src/training-zones.js";
import { formatRest, METERS_STEP, restSecondsFor, stepLoad, tipAfterSet, type Effort, type RestByEffort, type EquipmentKind, type GymEquipment, type RepTarget, type SetUnit, type Suggestion } from "../../../packages/domain/src/overload.js";

export type LoggedSet = { id: string; loadKg: number; repetitions: number; effort?: Effort | undefined };
export type RestState = {
  running: boolean; seconds: number; total: number;
  /** Con qué esfuerzo se marcó la serie que disparó este descanso. */
  effort: Effort | null;
  onAdjust: (deltaSeconds: number) => void; onSkip: () => void;
  /** Permiso para avisar con notificación cuando la app queda en segundo plano. */
  alerts: "unsupported" | "default" | "granted" | "denied";
  onEnableAlerts: () => void;
};

type Props = {
  inputScope: string | null;
  exerciseId: string;
  target: RepTarget;
  kind: EquipmentKind;
  /** Repeticiones o metros (caminata de granjero). Por defecto, repeticiones. */
  unit?: SetUnit | undefined;
  gym: GymEquipment;
  /** Qué hacer hoy según la vez pasada (doble progresión). */
  suggestion: Suggestion;
  /** Mejor 1RM estimado de este ejercicio (Epley); null si todavía no hay historial. */
  oneRepMax?: number | null | undefined;
  sets: LoggedSet[];
  disabled: boolean;
  rest: RestState;
  /** Segundos de descanso que tocan después de cada esfuerzo. */
  restByEffort: RestByEffort;
  onComplete: (loadKg: number, repetitions: number, effort: Effort) => Promise<boolean>;
  onRemove: (setId: string) => Promise<boolean>;
  onEdit?: ((setId: string, loadKg: number, repetitions: number) => Promise<boolean>) | undefined;
  /** Nombre del siguiente ejercicio y cómo ir; sin siguiente, el botón no aparece. */
  next?: { name: string; onGo: () => void } | undefined;
};

export const effortOptions: ReadonlyArray<{ value: Effort; label: string; hint: string }> = [
  { value: "easy", label: "Sobraban", hint: "3+ en reserva" },
  { value: "ok", label: "Justo", hint: "1 o 2 en reserva" },
  { value: "hard", label: "Al límite", hint: "no salía otra" },
];

/** En metros no hay "repeticiones en reserva": el semáforo se lee por cómo terminó el tramo. */
const meterHints: Record<Effort, string> = { easy: "podía seguir", ok: "costó al final", hard: "frené o se abría el agarre" };

const loadLabels: Record<EquipmentKind, string> = {
  barbell: "Kilos (barra + discos)",
  plates: "Kilos de discos",
  dumbbell: "Kilos por mancuerna",
  machine: "Kilos de la pila",
  bodyweight: "Lastre (kg)",
};

function formatKg(value: number): string {
  return value.toLocaleString("es-AR", { maximumFractionDigits: 2 });
}

function parseLoad(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (normalized.length === 0) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseReps(value: string): number | null {
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function vibrate(pattern: number | number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* sin vibración en este equipo */ }
}

function setLabel(kind: EquipmentKind, loadKg: number, repetitions: number, unit: SetUnit = "reps"): string {
  if (unit === "meters") return loadKg === 0 ? `${repetitions} m` : `${formatKg(loadKg)} × ${repetitions} m`;
  return kind === "bodyweight" && loadKg === 0 ? `${repetitions} reps` : `${formatKg(loadKg)} × ${repetitions}`;
}

/** Montalo con key={exerciseId}: cada ejercicio arranca con su propia planilla. */
export function SetLogger({ inputScope, exerciseId, target, kind, unit = "reps", gym, suggestion, oneRepMax = null, sets, disabled, rest, restByEffort, onComplete, onRemove, onEdit, next }: Props): ReactElement {
  const last = sets.at(-1);
  const startLoad = suggestion.loadKg ?? (kind === "bodyweight" ? 0 : null);
  const [restored] = useState(() => readExerciseInput(inputScope, exerciseId, last?.id ?? null, sets.length));
  const [extraRows, setExtraRows] = useState(restored.extraRows);
  const [load, setLoad] = useState(restored.draft?.load ?? (last ? formatKg(last.loadKg) : startLoad === null ? "" : formatKg(startLoad)));
  const [reps, setReps] = useState(restored.draft?.reps ?? (last ? String(last.repetitions) : String(suggestion.reps)));
  const [isDraft, setIsDraft] = useState(restored.draft !== null);

  function persistDraft(nextLoad: string, nextReps: string, nextExtra = extraRows): void {
    setLoad(nextLoad);
    setReps(nextReps);
    setIsDraft(true);
    writeExerciseInput(inputScope, exerciseId, { extraRows: nextExtra,
      draft: { load: nextLoad, reps: nextReps, after: last?.id ?? null, count: sets.length } });
  }

  function clearDraft(nextExtra = extraRows): void {
    setIsDraft(false);
    writeExerciseInput(inputScope, exerciseId, { extraRows: nextExtra, draft: null });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const [edit, setEdit] = useState<{ id: string; load: string; repetitions: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const editingRequest = useRef(false);
  const meters = unit === "meters";
  const amountName = meters ? "Metros" : "Repeticiones";
  const missingAmount = meters ? "Poné cuántos metros caminaste." : "Poné cuántas repeticiones hiciste.";

  const planned = Math.max(target.sets + extraRows, sets.length);
  const upcoming = Math.max(planned - sets.length - 1, 0);
  const hasActive = planned > sets.length;
  const activeNumber = sets.length + 1;
  // En metros el resumen muestra la distancia total; los kilos × metros no son volumen.
  const volume = meters ? 0 : sets.reduce((total, set) => total + set.loadKg * set.repetitions, 0);
  const distance = meters ? sets.reduce((total, set) => total + set.repetitions, 0) : 0;
  const loadValue = parseLoad(load);
  const repsValue = parseReps(reps);
  const previousSets = suggestion.last?.sets ?? [];
  const ghost = previousSets[sets.length];
  const tip = last ? tipAfterSet(last, target, kind, gym, unit) : null;
  const goalLoad = suggestion.loadKg ?? loadValue;
  const preview = goalLoad !== null ? `Objetivo: ${setLabel(kind, goalLoad, suggestion.reps, unit)}` : `Objetivo: ${target.repMin}–${target.repMax} ${meters ? "m" : "reps"}`;
  const plates = kind === "machine" && loadValue !== null && loadValue > 0 && gym.machinePlateKg > 0 ? loadValue / gym.machinePlateKg : null;
  const zone = zoneForRange(target.repMin, target.repMax);
  const effective = sets.filter(isEffectiveSet).length;
  const goalPct = goalLoad !== null && kind !== "bodyweight" && !meters ? percentOfMax(goalLoad, oneRepMax) : null;
  const tone = suggestion.kind === "increase" ? "up" : suggestion.kind === "decrease" || suggestion.kind === "deload" ? "down" : suggestion.kind === "first" ? "first" : "hold";

  function changeLoad(direction: 1 | -1): void {
    persistDraft(formatKg(stepLoad(kind, loadValue ?? 0, direction, gym)), reps);
    setError(null);
  }

  function stepReps(direction: 1 | -1): void {
    // Los metros van de a 5 y caen en múltiplos de 5 (28 → 30, 30 → 35).
    const next = meters
      ? Math.max(METERS_STEP, (direction === 1 ? Math.floor((repsValue ?? 0) / METERS_STEP) + 1 : Math.ceil((repsValue ?? 0) / METERS_STEP) - 1) * METERS_STEP)
      : Math.max(1, (repsValue ?? 0) + direction);
    persistDraft(load, String(next));
    setError(null);
  }

  async function complete(effort: Effort): Promise<void> {
    if (busy || disabled || edit !== null || editingRequest.current) return;
    if (loadValue === null || repsValue === null) {
      setError(loadValue === null ? "Poné cuántos kilos usaste (0 si fue sin peso)." : missingAmount);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (await onComplete(loadValue, repsValue, effort)) {
        clearDraft();
        vibrate(15);
        setJustSaved(`${sets.length}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function undo(set: LoggedSet, index: number): Promise<void> {
    if (busy || disabled || edit !== null || editingRequest.current) return;
    setBusy(true);
    try {
      if (await onRemove(set.id)) {
        const previous = sets.filter((entry) => entry.id !== set.id).at(-1);
        if (isDraft || index === sets.length - 1) {
          const nextLoad = isDraft ? load : formatKg(set.loadKg);
          const nextReps = isDraft ? reps : String(set.repetitions);
          setLoad(nextLoad);
          setReps(nextReps);
          setIsDraft(true);
          writeExerciseInput(inputScope, exerciseId, { extraRows,
            draft: { load: nextLoad, reps: nextReps, after: previous?.id ?? null, count: sets.length - 1 } });
        } else clearDraft();
        setJustSaved(null);
      }
    } finally {
      setBusy(false);
    }
  }

  function openEdit(set: LoggedSet): void {
    setEdit({ id: set.id, load: String(set.loadKg).replace(".", ","), repetitions: String(set.repetitions) });
    setEditError(null);
  }

  async function submitEdit(set: LoggedSet, index: number): Promise<void> {
    if (!onEdit || edit?.id !== set.id || busy || disabled || editingRequest.current) return;
    const weight = parseLoad(edit.load);
    const repetitions = parseReps(edit.repetitions);
    if (weight === null || repetitions === null) {
      setEditError(weight === null ? "Poné cuántos kilos usaste (0 si fue sin peso)." : missingAmount);
      return;
    }
    if (set.loadKg === weight && set.repetitions === repetitions) { setEdit(null); return; }
    editingRequest.current = true;
    setBusy(true);
    setEditError(null);
    try {
      if (!await onEdit(set.id, weight, repetitions)) {
        setEditError("No se pudo corregir la serie. La versión anterior sigue registrada.");
        return;
      }
      // Si la próxima serie conservaba los valores de esta, precargá los corregidos.
      if (index === sets.length - 1 && !isDraft) {
        if (loadValue === set.loadKg) setLoad(formatKg(weight));
        if (repsValue === set.repetitions) setReps(String(repetitions));
      }
      setEdit(null);
      setJustSaved(null);
    } catch {
      setEditError("No se pudo corregir la serie. La versión anterior sigue registrada.");
    } finally {
      editingRequest.current = false;
      setBusy(false);
    }
  }

  function changePlannedRows(value: number): void {
    setExtraRows(value);
    if (isDraft) persistDraft(load, reps, value);
    else writeExerciseInput(inputScope, exerciseId, { extraRows: value, draft: null });
  }

  function removePlannedRow(): void {
    changePlannedRows(Math.max(extraRows - 1, sets.length - target.sets));
  }

  return <section className={`sl${rest.running ? " has-rest" : ""}`} aria-label="Registro de series">
    <section className={`sl-coach is-${tone}${sets.length > 0 ? " is-compact" : ""}`} aria-label="Objetivo de hoy">
      <span className="sl-coach-kicker">OBJETIVO DE HOY · {target.sets} × {target.repMin}–{target.repMax} {meters ? "M" : "REPS"}</span>
      <strong className="sl-coach-title">{suggestion.title}</strong>
      {!meters && <span className="sl-zone">{zone.label}</span>}
      {goalPct !== null && oneRepMax !== null && <small className="sl-zone-today">{formatKg(goalLoad!)} kg es ≈ {goalPct} % de tu RM estimado ({formatKg(oneRepMax)} kg)</small>}
      {previousSets.length > 0 && sets.length === 0 && <div className="sl-coach-last">
        <span>La vez pasada</span>
        <ol aria-label="Series de la vez pasada">{previousSets.map((set, index) => <li key={index}><i className={`sl-effort-dot is-${set.effort ?? "none"}`} aria-hidden="true" />{setLabel(kind, set.loadKg, set.repetitions, unit)}</li>)}</ol>
      </div>}
      <button type="button" className="sl-coach-why" aria-expanded={whyOpen} onClick={() => setWhyOpen(!whyOpen)}>¿Por qué? <Icon name={whyOpen ? "up" : "down"} size={13} /></button>
      {whyOpen && <p className="sl-coach-reason">{suggestion.reason}</p>}
      {whyOpen && meters && <p className="sl-coach-reason">En la caminata de granjero cada serie es un tramo: anotá los kilos de cada mancuerna y los metros que caminaste. Con el mismo peso sumás metros hasta llegar a {target.repMax} m en todas las series; ahí subís de mancuerna. Marcá Al límite si el agarre se te abría o tuviste que frenar antes.</p>}
      {whyOpen && !meters && <p className="sl-coach-reason">{zone.zones.map((number) => `Zona ${number} (${trainingZones[number].title.toLocaleLowerCase("es")}): ${trainingZones[number].detail}`).join(" ")} Para que la serie cuente como efectiva, terminá con 1 o 2 en reserva o al límite.</p>}
    </section>

    <header className="sl-summary">
      <div className="sl-dots" aria-hidden="true">{Array.from({ length: planned }, (_, index) => <span key={index} className={index < sets.length ? `is-done is-${sets[index]?.effort ?? "none"}` : index === sets.length ? "is-now" : undefined} />)}</div>
      <p><strong>{sets.length} de {planned}</strong> series{effective > 0 ? <> · <strong>{effective}</strong> {effective === 1 ? "efectiva" : "efectivas"}</> : null}{volume > 0 ? <> · <strong>{formatKg(volume)} kg</strong></> : null}{distance > 0 ? <> · <strong>{distance} m</strong> caminados</> : null}</p>
    </header>

    {sets.length > 0 && <ol className="sl-done" aria-label="Series completadas">
      {sets.map((set, index) => <li key={set.id} className={justSaved === `${index}` ? "is-fresh" : undefined}>
        <span className={`sl-check is-${set.effort ?? "none"}`} aria-hidden="true"><Icon name="check" size={15} /></span>
        <span className="sl-done-text"><span className="sl-done-number">Serie {index + 1}{set.effort ? ` · ${effortOptions.find((option) => option.value === set.effort)?.label}` : ""}</span><strong>{meters ? set.loadKg === 0 ? `${set.repetitions} m` : `${formatKg(set.loadKg)} kg × ${set.repetitions} m` : kind === "bodyweight" && set.loadKg === 0 ? `${set.repetitions} reps` : `${formatKg(set.loadKg)} kg × ${set.repetitions}`}</strong></span>
        <div className="sl-done-actions">
          {onEdit && <button type="button" className="sl-text-button sl-edit-button" disabled={busy || disabled || edit !== null} aria-label={`Editar serie ${index + 1}`} onClick={() => openEdit(set)}>Editar</button>}
          <button type="button" className="sl-icon-button" onClick={() => void undo(set, index)} disabled={busy || disabled || edit !== null} aria-label={`Deshacer serie ${index + 1}`}><Icon name="undo" size={17} /></button>
        </div>
        {edit?.id === set.id && <form className="sl-edit-form" aria-label={`Editar serie ${index + 1}`} noValidate onSubmit={(event) => { event.preventDefault(); void submitEdit(set, index); }}>
          <div className="sl-edit-fields">
            <label>Peso corregido (kg)<input inputMode="decimal" autoComplete="off" autoFocus value={edit.load} disabled={busy || disabled} onChange={(event) => { setEdit({ ...edit, load: event.target.value }); setEditError(null); }} /></label>
            <label>{amountName} corregid{meters ? "os" : "as"}<input inputMode="numeric" autoComplete="off" value={edit.repetitions} disabled={busy || disabled} onChange={(event) => { setEdit({ ...edit, repetitions: event.target.value }); setEditError(null); }} /></label>
          </div>
          {editError && <p className="sl-error" role="alert">{editError}</p>}
          <div className="sl-edit-actions">
            <button className="sl-text-button" type="button" disabled={busy} onClick={() => { setEdit(null); setEditError(null); }}>Cancelar edición</button>
            <button className="primary-button" type="submit" disabled={busy || disabled}>{busy ? "Guardando…" : "Guardar corrección"}</button>
          </div>
        </form>}
      </li>)}
    </ol>}

    {tip && hasActive && <p className={`sl-tip is-${tip.tone}`} role="status">{tip.text}</p>}

    {rest.running && <div className="sl-rest" role="timer" aria-live="off" aria-label="Descanso">
      <div className="sl-rest-bar"><span style={{ width: `${Math.min(100, (rest.seconds / Math.max(rest.total, 1)) * 100)}%` }} /></div>
      <div className="sl-rest-row">
        <div><span className="sl-rest-label">Descanso{rest.effort ? ` · ${effortOptions.find((option) => option.value === rest.effort)?.label}` : ""}{hasActive ? ` · sigue serie ${activeNumber}` : ""}</span><strong>{formatRest(rest.seconds)}</strong></div>
        <div className="sl-rest-actions">
          <button type="button" onClick={() => rest.onAdjust(-15)} aria-label="Restar 15 segundos">−15</button>
          <button type="button" onClick={() => rest.onAdjust(15)} aria-label="Sumar 15 segundos">+15</button>
          <button type="button" className="sl-rest-skip" onClick={rest.onSkip}><Icon name="skip" size={14} /> Saltar</button>
        </div>
      </div>
      {rest.alerts === "default" && <button type="button" className="sl-rest-alerts" onClick={rest.onEnableAlerts}>Avisarme con una notificación si salgo de la app</button>}
    </div>}

    {hasActive ? <div className="sl-active">
      <div className="sl-active-head">
        <h3>Serie {activeNumber}</h3>
        <button type="button" className="sl-text-button" onClick={removePlannedRow} disabled={busy || disabled || (planned <= 1 && sets.length === 0)}>Quitar serie</button>
      </div>
      {ghost && <div className="sl-ghost">
        <span>La vez pasada: <strong>{setLabel(kind, ghost.loadKg, ghost.repetitions, unit)}</strong></span>
        {(suggestion.kind === "add_reps" || suggestion.kind === "consolidate") && <button type="button" onClick={() => { persistDraft(formatKg(ghost.loadKg), String(ghost.repetitions)); setError(null); }}>Usar</button>}
      </div>}
      <div className="sl-steppers">
        <div className="sl-stepper">
          <label htmlFor={`sl-load-${exerciseId}`}>{loadLabels[kind]}</label>
          <div className="sl-stepper-row">
            <button type="button" disabled={busy || disabled} onClick={() => changeLoad(-1)} aria-label="Peso anterior disponible"><Icon name="minus" size={18} /></button>
            <input id={`sl-load-${exerciseId}`} className={load.length >= 3 ? "is-long" : undefined} value={load} disabled={busy || disabled} onChange={(event) => { persistDraft(event.target.value, reps); setError(null); }} inputMode="decimal" placeholder="0" autoComplete="off" />
            <button type="button" disabled={busy || disabled} onClick={() => changeLoad(1)} aria-label="Siguiente peso disponible"><Icon name="plus" size={18} /></button>
          </div>
          {plates !== null && <small className="sl-stepper-hint">≈ {formatKg(Math.round(plates * 10) / 10)} placas de {formatKg(gym.machinePlateKg)}</small>}
        </div>
        <div className="sl-stepper">
          <label htmlFor={`sl-reps-${exerciseId}`}>{amountName}</label>
          <div className="sl-stepper-row">
            <button type="button" disabled={busy || disabled} onClick={() => stepReps(-1)} aria-label={meters ? `Restar ${METERS_STEP} metros` : "Restar una repetición"}><Icon name="minus" size={18} /></button>
            <input id={`sl-reps-${exerciseId}`} value={reps} disabled={busy || disabled} onChange={(event) => { persistDraft(load, event.target.value); setError(null); }} inputMode="numeric" placeholder="0" autoComplete="off" />
            <button type="button" disabled={busy || disabled} onClick={() => stepReps(1)} aria-label={meters ? `Sumar ${METERS_STEP} metros` : "Sumar una repetición"}><Icon name="plus" size={18} /></button>
          </div>
          <small className="sl-stepper-hint">Rango {target.repMin}–{target.repMax}{meters ? " m" : ""}</small>
        </div>
      </div>
      {isDraft && <small className="sl-stepper-hint">Borrador · Marcá el esfuerzo para registrar la serie.</small>}
      {error && <p className="sl-error" role="alert">{error}</p>}
      <fieldset className="sl-effort" disabled={busy || disabled || edit !== null}>
        <legend>{busy ? "Guardando…" : `¿Cómo salió la serie ${activeNumber}? Tocá para guardarla`}</legend>
        {effortOptions.map((option) => <button key={option.value} type="button" className={`sl-effort-button is-${option.value}`} onClick={() => void complete(option.value)}>
          <i aria-hidden="true" /><strong>{option.label}</strong><small>{meters ? meterHints[option.value] : option.hint}</small><span className="sl-effort-rest">Descanso {formatRest(restSecondsFor(option.value, restByEffort))}</span>
        </button>)}
      </fieldset>
    </div> : <div className="sl-finished">
      <span className="sl-finished-icon" aria-hidden="true"><Icon name="check" size={22} /></span>
      <div><h3>Ejercicio completo</h3><p>{sets.length} {sets.length === 1 ? "serie registrada" : "series registradas"}.{next ? " Cuando quieras, seguí con el próximo." : " Fue el último: finalizá la sesión cuando estés listo."}</p></div>
      {next && <button type="button" className="primary-button sl-next" onClick={next.onGo}>Seguir con {next.name} <Icon name="arrow" size={17} /></button>}
    </div>}

    <div className="sl-more">
      <span>{upcoming > 0 ? <>Después: {upcoming === 1 ? "1 serie más" : `${upcoming} series más`} · {preview.replace("Objetivo: ", "")}</> : hasActive ? "Es la última serie planeada" : "Podés sumar otra si querés"}</span>
      <button type="button" className="sl-text-button" onClick={() => changePlannedRows(extraRows + 1)} disabled={busy || disabled}><Icon name="plus" size={14} /> Serie</button>
    </div>
  </section>;
}
