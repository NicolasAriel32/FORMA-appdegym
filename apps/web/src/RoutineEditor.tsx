import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import "./routine-editor.css";
import { exercisePhotoFor } from "./ExerciseRepetition.js";
import { demonstrationFor, muscleGroupFor, muscleGroups, type MuscleGroup } from "./exerciseCatalog.js";
import { Icon } from "./Icon.js";
import { maxAmountFor, METERS_STEP, type RepTarget, type SetUnit } from "../../../packages/domain/src/overload.js";
import { equipmentFor, equipmentLabel, setUnitFor } from "./training.js";
import { trainingZones, zoneForRange } from "../../../packages/domain/src/training-zones.js";
import { describeRole, isRoleOrdered, roleLabel, sortByRole, type RoleInfo } from "../../../packages/domain/src/exercise-role.js";

export type EditorExercise = { id: string; name: string; description: string };

type Props = {
  mode: "demo" | "create" | "edit";
  initialName: string;
  initialDescription: string;
  initialExerciseIds: string[];
  /** Series y rango de repeticiones por ejercicio (solo planes del teléfono). */
  initialTargets?: Record<string, RepTarget>;
  /** Rango por defecto de cada ejercicio según el objetivo del perfil. */
  targetDefaults?: (exerciseId: string) => RepTarget;
  message: string | null;
  exercises: EditorExercise[];
  saving: boolean;
  online: boolean;
  onClose: () => void;
  onSave: (name: string, description: string, exerciseIds: string[], targets: Record<string, RepTarget>) => void;
  /** Tipo de cada ejercicio (básico, secundario, accesorio) para sugerir el orden. */
  roleOf?: (exercise: { id: string; name: string }) => RoleInfo | undefined;
};

/** Tramos frecuentes de la caminata de granjero, en metros. */
const meterPresets: ReadonlyArray<{ label: string; repMin: number; repMax: number }> = [
  { label: "Pesado", repMin: 15, repMax: 25 },
  { label: "Medio", repMin: 20, repMax: 40 },
  { label: "Largo", repMin: 30, repMax: 60 },
];

const presets: ReadonlyArray<{ label: string; repMin: number; repMax: number }> = [
  { label: "Fuerza", repMin: 4, repMax: 6 },
  { label: "Músculo", repMin: 8, repMax: 12 },
  { label: "Resistencia", repMin: 12, repMax: 15 },
];

export function RoutineEditor({ mode, initialName, initialDescription, initialExerciseIds, initialTargets = {}, targetDefaults = () => ({ sets: 3, repMin: 8, repMax: 12 }), message, exercises, saving, online, onClose, onSave, roleOf = () => undefined }: Props): ReactElement {
  const demo = mode === "demo";
  const [targets, setTargets] = useState<Record<string, RepTarget>>(initialTargets);
  const [openTarget, setOpenTarget] = useState<string | null>(null);
  const targetOf = (id: string): RepTarget => targets[id] ?? targetDefaults(id);
  const unitOf = (id: string): SetUnit => setUnitFor({ id, name: exercises.find((exercise) => exercise.id === id)?.name });
  const changeTarget = (id: string, patch: Partial<RepTarget>) => setTargets((current) => {
    const previous = current[id] ?? targetDefaults(id);
    const next = { ...previous, ...patch };
    const top = maxAmountFor(unitOf(id));
    const bottom = unitOf(id) === "meters" ? METERS_STEP : 1;
    next.sets = Math.min(10, Math.max(1, next.sets));
    next.repMin = Math.min(top, Math.max(bottom, next.repMin));
    next.repMax = Math.min(top, Math.max(bottom, next.repMax));
    // Si un tope cruza al otro, lo arrastra: bajar el máximo debajo del mínimo baja los dos.
    if (next.repMin > next.repMax) {
      if (patch.repMax !== undefined) next.repMin = next.repMax;
      else next.repMax = next.repMin;
    }
    return { ...current, [id]: next };
  });
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [selected, setSelected] = useState<string[]>(initialExerciseIds);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | "Todos">("Todos");
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises]);
  const groupOf = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, muscleGroupFor({ ...exercise, muscle: exercise.description })])), [exercises]);
  const visible = useMemo(() => {
    const text = query.trim().toLocaleLowerCase("es");
    return exercises.filter((exercise) =>
      (group === "Todos" || groupOf.get(exercise.id) === group) &&
      (text.length === 0 || `${exercise.name} ${exercise.description}`.toLocaleLowerCase("es").includes(text)));
  }, [exercises, group, groupOf, query]);

  const toggle = (id: string) => {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    setLastAdded(selected.includes(id) ? null : id);
  };
  const move = (index: number, offset: -1 | 1) => setSelected((current) => {
    const target = index + offset;
    if (target < 0 || target >= current.length) return current;
    const next = [...current];
    [next[index], next[target]] = [next[target]!, next[index]!];
    return next;
  });

  const roleById = (id: string) => { const exercise = byId.get(id); return exercise === undefined ? undefined : roleOf(exercise); };
  const ordered = isRoleOrdered(selected, roleById);

  const canSave = !saving && (demo || online) && name.trim().length > 0 && (!demo || selected.length > 0);
  const saveLabel = saving ? "Guardando…" : mode === "edit" ? "Guardar cambios" : "Crear rutina";

  return <div className="drawer-layer" role="presentation" onClick={onClose}>
    <section className="routine-editor rx" role="dialog" aria-modal="true" aria-labelledby="routine-editor-title" onClick={(event) => event.stopPropagation()}>
      <div className="rx-scroll">
        <div className="drawer-header">
          <div><p className="eyebrow">{demo ? "PLAN LOCAL" : mode === "create" ? "NUEVA RUTINA" : "EDICIÓN ONLINE"}</p>
            <h2 id="routine-editor-title">{mode === "edit" ? "Editar rutina" : "Crear rutina"}</h2></div>
          <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar editor">×</button>
        </div>
        <label>Nombre<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Ej. Piernas y glúteos" /></label>
        <label>Descripción<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} placeholder="Objetivo y notas de la rutina (opcional)" /></label>

        <section className="rx-plan" aria-labelledby="rx-plan-title">
          <div className="rx-heading"><h3 id="rx-plan-title">Tu rutina</h3><span className="rx-count" aria-label={`${selected.length} ejercicios elegidos`}>{selected.length}</span></div>
          {selected.length === 0
            ? <p className="rx-empty">Tocá los ejercicios de abajo y se suman acá en el orden en que los elijas.</p>
            : <>{!ordered && <div className="rx-order-hint" role="status">
              <p><strong>Sugerencia:</strong> primero los básicos, después los secundarios y al final los accesorios. Los básicos piden más técnica y energía, conviene hacerlos frescos.</p>
              <button type="button" className="secondary-button" onClick={() => setSelected((current) => sortByRole(current, roleById))}>Ordenar así</button>
            </div>}<ol className="rx-order">{selected.map((id, index) => {
              const exercise = byId.get(id);
              if (exercise === undefined) return null;
              const photo = exercisePhotoFor(demonstrationFor(exercise));
              const target = targetOf(id);
              const editing = openTarget === id;
              const meters = unitOf(id) === "meters";
              const step = meters ? METERS_STEP : 1;
              return <li key={id} className={id === lastAdded ? "is-new" : undefined}>
                <span className="rx-position">{index + 1}</span>
                {photo ? <img src={photo} alt="" width={240} height={240} /> : <span className="rx-thumb-fallback"><Icon name="train" size={16} /></span>}
                <span className="rx-order-name"><strong>{exercise.name}</strong><small>{exercise.description}</small>{(() => { const role = roleOf(exercise); return role && <span className={`role-chip is-${role.role}`} title={describeRole(role)}>{roleLabel[role.role]}</span>; })()}</span>
                <span className="rx-order-actions">
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Subir ${exercise.name}`}><Icon name="up" size={16} /></button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === selected.length - 1} aria-label={`Bajar ${exercise.name}`}><Icon name="down" size={16} /></button>
                  <button type="button" onClick={() => toggle(id)} aria-label={`Quitar ${exercise.name}`}><Icon name="close" size={15} /></button>
                </span>
                {demo && <button type="button" className={`rx-target ${editing ? "is-open" : ""}`} aria-expanded={editing} onClick={() => setOpenTarget(editing ? null : id)}>
                  <span><strong>{target.sets} × {target.repMin}–{target.repMax}</strong> {meters ? "m" : "reps"} · {equipmentLabel[equipmentFor(exercise)]}</span>
                  <span className="rx-target-edit">{editing ? "Listo" : "Cambiar"}</span>
                </button>}
                {demo && editing && <div className="rx-target-panel">
                  <div className="rx-presets" role="group" aria-label="Rangos frecuentes">{(meters ? meterPresets : presets).map((preset) => <button key={preset.label} type="button" aria-pressed={target.repMin === preset.repMin && target.repMax === preset.repMax} onClick={() => changeTarget(id, { repMin: preset.repMin, repMax: preset.repMax })}>{preset.label} <small>{preset.repMin}–{preset.repMax}{meters ? " m" : ` · ${zoneForRange(preset.repMin, preset.repMax).label.split(" · ")[0]}`}</small></button>)}</div>
                  <div className="rx-mini-steppers">
                    <MiniStepper label="Series" value={target.sets} onChange={(value) => changeTarget(id, { sets: value })} />
                    <MiniStepper label={meters ? "Metros mín." : "Reps mín."} value={target.repMin} step={step} onChange={(value) => changeTarget(id, { repMin: value })} />
                    <MiniStepper label={meters ? "Metros máx." : "Reps máx."} value={target.repMax} step={step} onChange={(value) => changeTarget(id, { repMax: value })} />
                  </div>
                  {meters
                    ? <p className="rx-target-help">Cada serie es un tramo caminando. Con el mismo peso sumás metros hasta hacer {target.repMax} m en todas las series. Ahí FORMA te dice que subas de mancuerna y volvés a {target.repMin} m.</p>
                    : <><p className="rx-target-help"><strong>{zoneForRange(target.repMin, target.repMax).label}.</strong> {zoneForRange(target.repMin, target.repMax).zones.map((number) => trainingZones[number].title).join(" / ")}.</p>
                  <p className="rx-target-help">Con el mismo peso sumás repeticiones hasta hacer {target.repMax} en todas las series. Ahí FORMA te dice que subas y volvés a {target.repMin}.</p></>}
                </div>}
              </li>;
            })}</ol></>}
        </section>

        <section className="rx-library" aria-labelledby="rx-library-title">
          <div className="rx-heading"><h3 id="rx-library-title">Agregar ejercicios</h3><span className="muted">{visible.length} de {exercises.length}</span></div>
          {exercises.length === 0 ? <p className="muted">Necesitás conexión para cargar el catálogo de ejercicios.</p> : <>
            <label className="rx-search"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o músculo" aria-label="Buscar ejercicio" /></label>
            <div className="rx-chips" role="group" aria-label="Filtrar por grupo muscular">
              {(["Todos", ...muscleGroups] as const).map((item) => <button key={item} type="button" aria-pressed={group === item} className={group === item ? "is-on" : undefined} onClick={() => setGroup(item)}>{item}</button>)}
            </div>
            {visible.length === 0 ? <p className="rx-empty">No hay ejercicios con ese filtro. Probá con otro músculo o borrá la búsqueda.</p> : <div className="rx-grid">
              {visible.map((exercise) => {
                const position = selected.indexOf(exercise.id);
                const photo = exercisePhotoFor(demonstrationFor(exercise));
                return <button key={exercise.id} type="button" className={`rx-tile ${position >= 0 ? "is-picked" : ""}`} aria-pressed={position >= 0} onClick={() => toggle(exercise.id)}>
                  <span className="rx-tile-photo">
                    {photo ? <img src={photo} alt="" width={240} height={240} loading="lazy" decoding="async" /> : <span className="rx-thumb-fallback"><Icon name="train" size={24} /></span>}
                    <span className="rx-badge" aria-hidden="true">{position >= 0 ? position + 1 : <Icon name="plus" size={15} />}</span>
                  </span>
                  <strong>{exercise.name}</strong>
                  <small>{groupOf.get(exercise.id) ?? exercise.description}</small>
                </button>;
              })}
            </div>}
          </>}
        </section>
        {message && <p className="form-error" role="alert">{message}</p>}
        {!demo && !online && <p className="form-error" role="alert">Conectate para guardar los cambios de la rutina.</p>}
      </div>
      <div className="rx-footer">
        <p className="security-note">{demo ? "Se guarda en este teléfono." : "Se guarda en tu cuenta."}</p>
        <button className="primary-button full-button" type="button" disabled={!canSave} onClick={() => onSave(name, description, selected, Object.fromEntries(selected.flatMap((id) => targets[id] ? [[id, targets[id]!]] : [])))}>
          {saveLabel}{selected.length > 0 && !saving ? ` (${selected.length})` : ""}
        </button>
      </div>
    </section>
  </div>;
}

function MiniStepper({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (value: number) => void }): ReactElement {
  return <div className="rx-mini">
    <span>{label}</span>
    <div>
      <button type="button" onClick={() => onChange(value - step)} aria-label={`Restar en ${label.toLocaleLowerCase("es")}`}><Icon name="minus" size={14} /></button>
      <strong aria-live="polite">{value}</strong>
      <button type="button" onClick={() => onChange(value + step)} aria-label={`Sumar en ${label.toLocaleLowerCase("es")}`}><Icon name="plus" size={14} /></button>
    </div>
  </div>;
}
