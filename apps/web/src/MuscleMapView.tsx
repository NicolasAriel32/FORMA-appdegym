import { useState, type ReactElement } from "react";
import { MuscleMapFigure } from "./MuscleMapFigure.js";
import { compareMuscleZone, oldestMuscleWeek, readMuscleWeek, zonesBySide, type MapExercise, type MapSession, type MapSide, type MapZone } from "./workout/muscle-map.js";
import "./muscle-map.css";

type Props = { sessions: readonly MapSession[]; exercises: ReadonlyMap<string, MapExercise>; onBack: () => void; now?: Date };
const shortDate = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", year: "numeric" });
const series = (n: number) => `${n} ${n === 1 ? "serie" : "series"}`;

export function MuscleMapView({ sessions, exercises, onBack, now = new Date() }: Props): ReactElement {
  const [side, setSide] = useState<MapSide>("Atrás");
  const [selected, setSelected] = useState<MapZone>("Espalda");
  const [weekOffset, setWeekOffset] = useState(0);
  const oldest = oldestMuscleWeek(sessions, now);
  const offset = Math.min(weekOffset, oldest);
  const week = readMuscleWeek(sessions, exercises, now, offset);
  const stats = week.requested.zones[selected];
  const delta = compareMuscleZone(week, selected);
  const assessed = stats.effective + stats.easy;
  const interval = shortDate.formatRange(week.from, week.through);
  const weekLabel = offset === 0 ? "Esta semana" : offset === 1 ? "Semana pasada" : `Hace ${offset} semanas`;

  function changeSide(next: MapSide): void {
    setSide(next);
    if (!zonesBySide[next].includes(selected)) setSelected(next === "Frente" ? "Pecho" : "Espalda");
  }

  return <section className="muscle-map screen-stack" aria-labelledby="forma-muscle-map-title">
    <header className="muscle-map-header">
      <button type="button" className="ghost-button" onClick={onBack}>‹ Volver a Mi progreso</button>
      <div><h1 id="forma-muscle-map-title">Mapa muscular</h1><p>Series efectivas por zona</p></div>
    </header>
    <div className="muscle-map-week" aria-label="Navegación por semana">
      <button type="button" aria-label="Semana anterior" disabled={offset >= oldest} onClick={() => setWeekOffset(offset + 1)}>‹</button>
      <div aria-live="polite" aria-atomic="true"><strong>{weekLabel}</strong><small>{interval}</small></div>
      <button type="button" aria-label="Semana siguiente" disabled={offset === 0} onClick={() => setWeekOffset(offset - 1)}>›</button>
    </div>
    <section className="muscle-map-body" aria-label="Zonas del cuerpo">
      <div className="muscle-map-sides" role="group" aria-label="Vista del cuerpo">
        {(["Frente", "Atrás"] as const).map((view) => <button key={view} type="button" aria-pressed={side === view}
          onClick={() => changeSide(view)}>{view === "Atrás" ? "Espalda" : view}</button>)}
      </div>
      <MuscleMapFigure side={side} selected={selected} effective={(zone) => week.requested.zones[zone].effective} onSelect={setSelected} />
      <div className="muscle-map-legend" aria-label="Colores del mapa">
        <span><i /> Sin series efectivas</span><span><i className="has-series" /> Con series efectivas</span><span><i className="is-selected" /> Zona seleccionada</span>
      </div>
      <div className="muscle-map-chips" role="group" aria-label="Elegir zona muscular">
        {zonesBySide[side].map((zone) => <button key={zone} type="button" aria-pressed={zone === selected} onClick={() => setSelected(zone)}>
          {zone} <span>{week.requested.zones[zone].effective}</span></button>)}
      </div>
    </section>
    <section className="muscle-map-detail" aria-label={`Detalle de ${selected}`}>
      <header aria-live="polite" aria-atomic="true"><div><h2>{selected}</h2><strong>{series(stats.effective)} {stats.effective === 1 ? "efectiva" : "efectivas"}</strong></div>
        {delta !== null && <span className="muscle-map-delta">{delta > 0 ? "+" : ""}{delta} {offset === 0 ? "vs. los mismos días" : "vs. semana anterior"}</span>}
      </header>
      {stats.exercises.length > 0 ? <ul className="muscle-map-rows">
        {stats.exercises.map((exercise) => <li key={exercise.id}>
          <div><strong>{exercise.name}</strong>
            {exercise.easy > 0 && <small>{series(exercise.easy)} · Sobraban</small>}
            {exercise.unmarked > 0 && <small>{series(exercise.unmarked)} sin esfuerzo marcado</small>}
          </div>
          <span>{series(exercise.effective)} {exercise.effective === 1 ? "efectiva" : "efectivas"}</span>
        </li>)}
      </ul> : <p>{week.requested.registered === 0 ? "Todavía no hay series guardadas en esta semana." : "No hay series registradas para esta zona."}</p>}
      {assessed === 0 && stats.unmarked > 0 && <p>Para contar series efectivas, registrá el esfuerzo al guardar cada serie.</p>}
      {delta === null && <small className="muscle-map-compare-empty">Sin datos de esfuerzo comparables en la semana anterior o en esta zona.</small>}
    </section>
    {week.requested.unclassified > 0 && <p className="muscle-map-footnote">{series(week.requested.unclassified)} sin zona identificada no aparecen en el mapa.</p>}
    <details className="muscle-map-help"><summary>¿Cómo se cuentan?</summary>
      <p>Se incluyen las series de sesiones finalizadas. Las marcadas «Justo» o «Al límite» cuentan como efectivas en FORMA. Cada serie se asigna solo al grupo principal del ejercicio. El mapa muestra trabajo registrado, no un nivel de fuerza ni un diagnóstico.</p>
    </details>
  </section>;
}
