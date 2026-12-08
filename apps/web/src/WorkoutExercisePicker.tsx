import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import type { StoredExercise } from "./activeSession.js";

type Props = {
  mode: "add" | "replace";
  current: StoredExercise;
  options: readonly StoredExercise[];
  plannedIds: ReadonlySet<string>;
  recorded: number;
  busy: boolean;
  onClose: () => void;
  onPick: (exercise: StoredExercise) => Promise<boolean>;
};

const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").trim();

export function WorkoutExercisePicker({ mode, current, options, plannedIds, recorded, busy, onClose, onPick }: Props): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [search, setSearch] = useState("");
  const [failed, setFailed] = useState(false);
  const query = normalize(search);
  const matches = options.filter((exercise) => (mode === "add" || exercise.id !== current.id)
    && normalize(`${exercise.name} ${exercise.muscle}`).includes(query));
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={dialogRef} className="swap-sheet workout-exercise-picker" aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="swap-sheet-body">
      <div className="stopwatch-heading"><h2 id={titleId}>{mode === "replace" ? `Reemplazar ${current.name}` : "Agregar ejercicio"}</h2>
        <button className="close-button" type="button" aria-label="Cerrar catálogo" disabled={busy} onClick={onClose}>×</button></div>
      <p className="swap-why">{mode === "replace" && recorded > 0 ? "Las series que ya hiciste quedan en el ejercicio original." : "Este cambio es solo para el entrenamiento de hoy."}</p>
      <label className="workout-picker-search">Buscar en el catálogo
        <input type="search" placeholder="Ej. curl, tríceps…" autoComplete="off" value={search}
          onChange={(event) => { setSearch(event.currentTarget.value); setFailed(false); }} disabled={busy} /></label>
      {failed && <p role="alert" className="swap-why">No se guardó el cambio. Volvé a intentar. Si editaste la sesión en otra pestaña, recargá primero.</p>}
      <ul className="swap-list">{matches.map((exercise) => <li key={exercise.id}>
        <button type="button" disabled={busy} onClick={() => { setFailed(false); void onPick(exercise).then((saved) => { if (!saved) setFailed(true); }); }}>
          <span className="swap-copy"><strong>{exercise.name}</strong><small>{plannedIds.has(exercise.id) ? "Ya está en la sesión" : exercise.muscle}</small></span>
        </button>
      </li>)}</ul>
      {matches.length === 0 && <p className="swap-why">{query ? "No encontramos ejercicios con esa búsqueda." : "No hay ejercicios del catálogo disponibles ahora."}</p>}
    </div>
  </dialog>;
}
