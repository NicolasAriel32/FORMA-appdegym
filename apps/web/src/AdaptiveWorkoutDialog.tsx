import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import type { Suggestion } from "../../../packages/domain/src/overload.js";
import { adaptWorkout, type AdaptiveCandidate, type AvailableEquipment } from "./workout/adaptive-plan.js";
import type { StoredExercise } from "./activeSession.js";
import "./adaptive-workout.css";

type Props = {
  name: string;
  planned: AdaptiveCandidate[];
  catalog: AdaptiveCandidate[];
  canStart: boolean;
  suggest: (exercise: AdaptiveCandidate) => Suggestion;
  onClose: () => void;
  onStart: (plan: StoredExercise[]) => void;
};

export function AdaptiveWorkoutDialog({ name, planned, catalog, canStart, suggest, onClose, onStart }: Props): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [time, setTime] = useState<number | null>(null);
  const [equipment, setEquipment] = useState<AvailableEquipment>("all");
  const plan = adaptWorkout(planned, catalog, equipment, time);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  return <dialog ref={dialog} className="adaptive-workout" aria-labelledby={title}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header><div><span className="card-kicker">SOLO PARA HOY</span><h2 id={title}>Adaptar entrenamiento</h2><p>{name}</p></div>
      <button type="button" className="ghost-button" onClick={onClose}>Cerrar</button></header>
    <p>Revisá los cambios antes de empezar. Tu rutina guardada no cambia.</p>
    <div className="adaptive-workout-controls">
      <label>Tiempo disponible<select value={time ?? ""} onChange={(event) => setTime(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Sin límite de tiempo</option>
        {[20, 30, 45, 60].map((minutes) => <option value={minutes} key={minutes}>{minutes} minutos</option>)}
      </select></label>
      <label>Equipo disponible<select value={equipment} onChange={(event) => setEquipment(event.target.value as AvailableEquipment)}>
        <option value="all">Mi equipo habitual</option><option value="no-machines">Sin máquinas ni poleas</option><option value="dumbbells">Solo mancuernas y banco</option>
      </select></label>
    </div>
    {plan.rows.length > 0 && <p role="status"><strong>{plan.rows.length} ejercicios · aprox. {plan.minutes} min</strong> con descansos. El tiempo real puede variar.</p>}
    {plan.rows.length === 0 && <p role="status">No hay una combinación disponible con esta selección. Probá otro equipo o esperá a que cargue la rutina.</p>}
    {plan.rows.length > 0 && !plan.fits && <p role="status">No entra con estos descansos. Elegí más tiempo para empezar.</p>}
    <ol className="adaptive-workout-list">{plan.rows.map(({ exercise, original, candidate }) => {
      const advice = suggest(candidate);
      return <li key={exercise.id}>
        <strong>{exercise.name}</strong>
        <span>{exercise.targetSets} × {exercise.repMin}–{exercise.repMax} reps</span>
        {exercise.id !== original.exercise.id && <small>Reemplaza a {original.exercise.name} por el equipo de hoy.</small>}
        {exercise.targetSets !== original.target.sets && <small>Hoy: {exercise.targetSets} series en lugar de {original.target.sets}.</small>}
        <details><summary>{advice.title}</summary><p>{advice.reason}</p></details>
      </li>;
    })}</ol>
    {plan.omitted.length > 0 && <div className="adaptive-workout-omitted"><strong>No entran en la sesión de hoy</strong>
      <ul>{plan.omitted.map(({ exercise, reason }) => <li key={exercise.id}>{exercise.name}: {reason === "time" ? "por tiempo" : "sin alternativa compatible"}</li>)}</ul>
    </div>}
    {!canStart && <p role="status">Si ya tenés una sesión activa, retomala. Si no, esperá a que FORMA prepare tu sesión.</p>}
    <footer><button type="button" className="secondary-button" onClick={onClose}>Volver</button>
      <button type="button" className="primary-button" disabled={!canStart || !plan.fits}
        onClick={() => onStart(plan.rows.map(({ exercise }) => exercise))}>Empezar esta sesión</button></footer>
  </dialog>;
}
