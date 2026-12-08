import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import "./exercise-progress.css";
import { exerciseTimeline, formatKg, recordSessions } from "../../../packages/domain/src/overload.js";
import type { WorkoutSession } from "../../../packages/domain/src/workout.js";
import { exerciseLogs, setUnitFor, trainedExerciseIds } from "./training.js";

const effortName = { easy: "Sobraban", ok: "Justo", hard: "Al límite" } as const;

/** Progreso de un ejercicio: curva del 1RM estimado, récords y las últimas sesiones. */
export function ExerciseProgress({ sessions, exerciseNames }: { sessions: WorkoutSession[]; exerciseNames: Record<string, string> }): ReactElement {
  const unitOf = (id: string) => setUnitFor({ id, name: exerciseNames[id] });
  const trained = useMemo(() => trainedExerciseIds(sessions).filter((id) => exerciseTimeline(exerciseLogs(sessions, id), unitOf(id)).points.length > 0), [sessions, exerciseNames]);
  const [chosen, setChosen] = useState<string | null>(null);
  const exerciseId = chosen !== null && trained.includes(chosen) ? chosen : trained[0] ?? null;
  const logs = useMemo(() => exerciseId === null ? [] : exerciseLogs(sessions, exerciseId), [sessions, exerciseId]);
  const setUnit = exerciseId === null ? "reps" : unitOf(exerciseId);
  const series = useMemo(() => exerciseTimeline(logs, setUnit), [logs, setUnit]);
  const timeline = series.points.slice(-12);
  const reps = series.unit === "reps";
  const carry = series.unit === "carry";
  const records = useMemo(() => new Set(recordSessions(logs, setUnit).map((point) => point.finishedAt)), [logs, setUnit]);
  const [selected, setSelected] = useState<number | null>(null);

  if (exerciseId === null || timeline.length === 0) {
    return <section className="xp-card xp-empty"><p className="eyebrow">POR EJERCICIO</p><h2>Tu fuerza, ejercicio por ejercicio</h2><p>Cuando termines una sesión, acá vas a ver cómo sube cada ejercicio y cuándo batís un récord.</p></section>;
  }

  const values = timeline.map((point) => point.value);
  const unit = reps ? "reps" : "kg";
  const first = values[0]!;
  const lastValue = values.at(-1)!;
  const best = Math.max(...values);
  const change = lastValue - first;
  const active = selected !== null && selected < timeline.length ? selected : timeline.length - 1;
  const point = timeline[active]!;
  const name = exerciseNames[exerciseId] ?? "Ejercicio";

  // Geometría del gráfico: una sola serie, eje Y con margen para que la línea no toque los bordes.
  const width = 320; const height = 150; const padX = 16; const padTop = 14; const padBottom = 22;
  const min = Math.min(...values); const max = Math.max(...values);
  const span = Math.max(max - min, Math.max(max * 0.08, 2));
  const low = min - span * 0.15; const high = max + span * 0.15;
  const x = (index: number) => timeline.length === 1 ? width / 2 : padX + (index / (timeline.length - 1)) * (width - padX * 2);
  const y = (value: number) => padTop + (1 - (value - low) / (high - low)) * (height - padTop - padBottom);
  const path = values.map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const date = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short" });

  return <section className="xp-card" aria-label={`Progreso de ${name}`}>
    <div className="section-heading compact"><div><p className="eyebrow">POR EJERCICIO</p><h2>{name}</h2></div></div>
    <div className="xp-chips" role="group" aria-label="Elegir ejercicio">
      {trained.map((id) => <button key={id} type="button" aria-pressed={id === exerciseId} onClick={() => { setChosen(id); setSelected(null); }}>{exerciseNames[id] ?? "Ejercicio"}</button>)}
    </div>

    <div className="xp-stats">
      <div><span>{reps ? "Mejor serie" : carry ? "Carga por mano" : "1RM estimado"}</span><strong>{formatKg(lastValue)} <small>{unit}</small></strong><em className={change > 0 ? "is-up" : change < 0 ? "is-down" : undefined}>{timeline.length < 2 ? "primera sesión" : `${change > 0 ? "+" : ""}${formatKg(Math.round(change * 10) / 10)} ${unit} desde el inicio`}</em></div>
      <div><span>Récord</span><strong>{formatKg(best)} <small>{unit}</small></strong><em>{records.size} {records.size === 1 ? "récord batido" : "récords batidos"}</em></div>
    </div>

    <figure className="xp-chart">
      <p className="xp-readout" aria-live="polite"><strong>{date(point.finishedAt)}</strong> · {reps ? `${point.topReps} repeticiones` : carry ? `${formatKg(point.topLoadKg)} kg por mano × ${point.topReps} m` : `${formatKg(point.topLoadKg)} kg × ${point.topReps} → 1RM ${formatKg(point.value)} kg`}{records.has(point.finishedAt) ? <span className="xp-badge">Récord</span> : null}</p>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${reps ? "Mejor serie" : carry ? "Carga por mano" : "1RM estimado"} de ${name}: de ${formatKg(first)} a ${formatKg(lastValue)} ${unit} en ${timeline.length} sesiones`}>
        {[0.25, 0.5, 0.75].map((fraction) => <line key={fraction} className="xp-grid" x1={padX} x2={width - padX} y1={padTop + fraction * (height - padTop - padBottom)} y2={padTop + fraction * (height - padTop - padBottom)} />)}
        <line className="xp-axis" x1={padX} x2={width - padX} y1={height - padBottom} y2={height - padBottom} />
        {timeline.length > 1 && <path className="xp-line" d={path} />}
        {timeline.length > 1 && <line className="xp-cursor" x1={x(active)} x2={x(active)} y1={padTop} y2={height - padBottom} />}
        {values.map((value, index) => <g key={index}>
          <circle className={`xp-dot ${records.has(timeline[index]!.finishedAt) ? "is-record" : ""} ${index === active ? "is-active" : ""}`} cx={x(index)} cy={y(value)} r={index === active ? 6 : 4.5} />
          <rect className="xp-hit" x={x(index) - 14} y={0} width={28} height={height} onClick={() => setSelected(index)} onPointerEnter={() => setSelected(index)} aria-hidden="true" />
        </g>)}
        <text className="xp-label" x={padX} y={height - 6}>{date(timeline[0]!.finishedAt)}</text>
        {timeline.length > 1 && <text className="xp-label" x={width - padX} y={height - 6} textAnchor="end">{date(timeline.at(-1)!.finishedAt)}</text>}
      </svg>
      <figcaption>{reps ? "Sin peso extra, tu progreso se mide en repeticiones de la mejor serie." : carry ? "En la caminata de granjero tu progreso se mide por los kilos de cada mancuerna en tu tramo más pesado." : "El 1RM estimado es el peso que podrías levantar una sola vez, calculado con tu mejor serie. Sirve para comparar sesiones aunque cambien el peso y las repeticiones."} Los puntos verdes son récords.</figcaption>
    </figure>

    <ol className="xp-sessions" aria-label="Últimas sesiones">
      {[...timeline].reverse().slice(0, 5).map((entry) => <li key={entry.finishedAt}>
        <span className="xp-date">{date(entry.finishedAt)}{records.has(entry.finishedAt) ? <span className="xp-badge">Récord</span> : null}</span>
        <span className="xp-sets">{entry.sets.map((set, index) => <span key={index} title={set.effort ? effortName[set.effort] : undefined}><i className={`xp-effort is-${set.effort ?? "none"}`} aria-hidden="true" />{carry ? `${formatKg(set.loadKg)}×${set.repetitions} m` : set.loadKg === 0 ? `${set.repetitions} reps` : `${formatKg(set.loadKg)}×${set.repetitions}`}</span>)}</span>
      </li>)}
    </ol>
    <p className="xp-legend"><i className="xp-effort is-easy" /> Sobraban <i className="xp-effort is-ok" /> Justo <i className="xp-effort is-hard" /> Al límite</p>
  </section>;
}
