import { useEffect, useId, useRef, type ReactElement } from "react";
import "./workout-recap.css";

export type WorkoutRecapRow = {
  id: string;
  name: string;
  targetSets: number;
  sets: { id: string; loadKg: number; repetitions: number }[];
  /** Metros para la caminata de granjero; si falta, repeticiones. */
  unit?: "reps" | "meters" | undefined;
};

type WorkoutRecapProps = {
  rows: WorkoutRecapRow[];
  busy: boolean;
  onBack: () => void;
  onConfirm: () => void;
  onSelect?: (id: string) => void;
};

const weight = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export function WorkoutRecap({ rows, busy, onBack, onConfirm, onSelect }: WorkoutRecapProps): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const summaryId = useId();
  const totalSets = rows.reduce((sum, { sets }) => sum + sets.length, 0);
  const withoutSets = rows.filter(({ sets }) => sets.length === 0).length;
  const partial = rows.filter(({ sets, targetSets }) => sets.length > 0 && sets.length < targetSets).length;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    backButton.current?.focus();
    return () => { if (element.open) element.close(); };
  }, []);

  return <dialog
    ref={dialog}
    className="workout-recap"
    aria-labelledby={titleId}
    aria-describedby={summaryId}
    onCancel={(event) => { event.preventDefault(); if (!busy) onBack(); }}
  >
    <div className="workout-recap-panel">
      <header>
        <p className="eyebrow">ANTES DE TERMINAR</p>
        <h2 id={titleId}>Resumen de la sesión</h2>
        <p id={summaryId} className="workout-recap-summary">
          {totalSets === 1 ? "1 serie registrada." : `${totalSets} series registradas.`}
          {withoutSets > 0 && (withoutSets === 1 ? " 1 ejercicio sin series." : ` ${withoutSets} ejercicios sin series.`)}
          {partial > 0 && (partial === 1 ? " 1 ejercicio parcial." : ` ${partial} ejercicios parciales.`)}
        </p>
      </header>
      <div className="workout-recap-content">
        {rows.length === 0
          ? <p className="workout-recap-empty">No hay ejercicios en esta sesión.</p>
          : <ul className="workout-recap-rows" role="list">{rows.map((row) => {
            const count = row.sets.length;
            const status = count === 0 ? "pending" : count < row.targetSets ? "partial" : "done";
            return <li key={row.id} className="workout-recap-row">
              <div className="workout-recap-row-head">
                <h3>{row.name}</h3>
                <span className={`workout-recap-status is-${status}`}>
                  {status === "pending" ? "Sin series" : status === "partial" ? "Parcial" : "Completo"}
                </span>
              </div>
              <p>{count} de {row.targetSets} {row.targetSets === 1 ? "serie prevista" : "series previstas"}</p>
              {count > 0 && <ol className="workout-recap-sets" role="list" aria-label={`Series de ${row.name}`}>{row.sets.map((set, index) =>
                <li key={set.id}>
                  <span className="workout-recap-set-number">{index + 1}</span>
                  <span>{weight.format(set.loadKg)} kg × {set.repetitions} {row.unit === "meters" ? "m" : set.repetitions === 1 ? "rep" : "reps"}</span>
                </li>,
              )}</ol>}
              {onSelect && <button
                className="text-button workout-recap-go"
                type="button"
                aria-label={`Volver a ${row.name}`}
                disabled={busy}
                onClick={() => onSelect(row.id)}
              >Ir al ejercicio</button>}
            </li>;
          })}</ul>}
      </div>
      <footer>
        <button ref={backButton} className="secondary-button" type="button" disabled={busy} onClick={onBack}>Volver a entrenar</button>
        <button className="primary-button" type="button" disabled={busy} onClick={onConfirm}>
          {busy ? "Guardando…" : totalSets > 0 ? "Finalizar y guardar" : "Cerrar sin series"}
        </button>
      </footer>
    </div>
  </dialog>;
}
