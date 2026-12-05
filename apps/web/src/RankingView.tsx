import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./ranking.css";
import "./set-logger.css";
import { exercisePhotoFor } from "./ExerciseRepetition.js";
import { Icon } from "./Icon.js";
import {
  estimate1rm,
  fetchLeaderboard,
  fetchRelativeLeaderboard,
  MAX_BODY_WEIGHT_KG,
  MIN_BODY_WEIGHT_KG,
  relativeStrength,
  type RelativeRow,
  formatKg,
  reportEntry,
  isRankable,
  LIFTS,
  MAX_RANKED_REPS,
  type Athlete,
  type AthleteSex,
  type LeaderboardRow,
  type LiftCode,
  type PendingMark,
  type ReportReason,
} from "./platform/leaderboard.js";

type Props = {
  loadClient: (() => Promise<SupabaseClient>) | null;
  signedIn: boolean;
  athlete: Athlete | null;
  online: boolean;
  refreshKey: number;
  onCreateAccount: () => void;
  onSignIn: () => void;
  onJoin: (displayName: string, sex: AthleteSex) => Promise<void>;
  onPublish: (mark: PendingMark) => Promise<boolean>;
  /** Guarda o borra tu peso corporal para la tabla de fuerza relativa. */
  onSaveBodyWeight: (kg: number | null) => Promise<void>;
};

type Mode = "absolute" | "relative";

/** "1,75" con coma, siempre con dos decimales. */
function formatRatio(value: number): string {
  return value.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** El peso que cargaste en Nutrición, para no pedirlo dos veces. */
function nutritionWeight(): number | null {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key === null || !key.startsWith("forma.nutrition.v1.")) continue;
      const value = JSON.parse(localStorage.getItem(key) ?? "null") as { profile?: { weightKg?: unknown } } | null;
      const weight = value?.profile?.weightKg;
      if (typeof weight === "number" && weight >= MIN_BODY_WEIGHT_KG && weight <= MAX_BODY_WEIGHT_KG) return weight;
    }
  } catch { /* sin almacenamiento */ }
  return null;
}

const sexLabel: Record<AthleteSex, string> = { M: "Hombres", F: "Mujeres" };

export function RankingView({ loadClient, signedIn, athlete, online, refreshKey, onCreateAccount, onSignIn, onJoin, onPublish, onSaveBodyWeight }: Props): ReactElement {
  const [lift, setLift] = useState<LiftCode>("bench");
  const [sex, setSex] = useState<AthleteSex>(athlete?.sex ?? "M");
  const [mode, setMode] = useState<Mode>("absolute");
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [relativeRows, setRelativeRows] = useState<RelativeRow[] | null>(null);
  const [relativeMissing, setRelativeMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markOpen, setMarkOpen] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { if (athlete?.sex) setSex(athlete.sex); }, [athlete?.sex]);

  useEffect(() => {
    if (loadClient === null) { setRows([]); setRelativeRows([]); return; }
    if (!online) { setError("Conectate para ver el ranking."); setRows(null); return; }
    let active = true;
    setRows(null);
    setRelativeRows(null);
    setError(null);
    void loadClient()
      .then(async (client) => {
        if (mode === "absolute") { const result = await fetchLeaderboard(client, lift, sex); if (active) setRows(result); return; }
        const result = await fetchRelativeLeaderboard(client, lift, sex);
        if (!active) return;
        setRelativeMissing(result === null);
        setRelativeRows(result ?? []);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "No se pudo cargar el ranking."); });
    return () => { active = false; };
  }, [loadClient, lift, sex, mode, online, refreshKey, reload]);

  const current = LIFTS.find((item) => item.code === lift)!;
  const podium = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3) ?? [];
  const me = rows?.find((row) => row.isMe);
  const relativeMe = relativeRows?.find((row) => row.isMe);
  const participating = signedIn && athlete?.enabled === true && athlete.sex !== null;

  return <div className="screen-stack rk">
    <section className="screen-header-row"><div><p className="eyebrow">RANKING FORMA</p><h1>Pesos pesados</h1><p className="screen-subtitle">{mode === "absolute" ? "El 1RM estimado más alto de cada persona en los cuatro básicos." : "Cuántas veces tu peso corporal levantás: compara a personas de distinto peso."}</p></div></section>

    <div className="segmented-control rk-mode" role="group" aria-label="Tipo de ranking">
      <button type="button" className={mode === "absolute" ? "is-selected" : undefined} aria-pressed={mode === "absolute"} onClick={() => setMode("absolute")}>Fuerza absoluta</button>
      <button type="button" className={mode === "relative" ? "is-selected" : undefined} aria-pressed={mode === "relative"} onClick={() => setMode("relative")}>Fuerza relativa</button>
    </div>

    <div className="rk-lifts" role="group" aria-label="Elegí el ejercicio">
      {LIFTS.map((item) => {
        const photo = exercisePhotoFor(item.demonstration);
        return <button key={item.code} type="button" className={item.code === lift ? "is-on" : undefined} aria-pressed={item.code === lift} onClick={() => setLift(item.code)}>
          {photo ? <img src={photo} alt="" width={240} height={240} /> : null}
          <span>{item.name}</span>
        </button>;
      })}
    </div>

    <div className="segmented-control rk-sex" role="group" aria-label="Tabla">
      {(["M", "F"] as const).map((value) => <button key={value} type="button" className={sex === value ? "is-selected" : undefined} aria-pressed={sex === value} onClick={() => setSex(value)}>{sexLabel[value]}</button>)}
    </div>

    {mode === "relative" ? <RelativeBoard title={`${current.name} · ${sexLabel[sex]}`} rows={relativeRows} missing={relativeMissing} error={error} online={online} onRetry={() => setReload((value) => value + 1)} /> :
    <section className="rk-board" aria-labelledby="rk-board-title" aria-busy={rows === null && error === null}>
      <h2 id="rk-board-title" className="rk-board-title">{current.name} · {sexLabel[sex]}</h2>
      {error ? <div className="rk-empty"><p>{error}</p>{online ? <button type="button" className="secondary-button" onClick={() => setReload((value) => value + 1)}>Reintentar</button> : null}</div>
        : rows === null ? <p className="rk-loading" role="status">Cargando ranking…</p>
        : rows.length === 0 ? <div className="rk-empty"><p>Todavía nadie cargó su marca en {current.name.toLocaleLowerCase("es")}. La primera puede ser la tuya.</p></div>
        : <>
          <ol className="rk-podium" aria-label="Podio">
            {podium.map((row) => <li key={`${row.position}-${row.displayName}`} className={`rk-step rk-step-${Math.min(row.position, 3)} ${row.isMe ? "is-me" : ""}`}>
              <span className="rk-medal" aria-label={`Puesto ${row.position}`}>{row.position}</span>
              <strong className="rk-name">{row.displayName}{row.isMe ? " (vos)" : ""}</strong>
              <span className="rk-score"><b>{formatKg(row.estimated1rm)}</b> kg</span>
              <small>{formatKg(row.loadKg)} kg × {row.repetitions}</small>
            </li>)}
          </ol>
          {rest.length > 0 && <ol className="rk-list" aria-label="Resto de la tabla">
            {rest.map((row) => <li key={`${row.position}-${row.displayName}`} className={row.isMe ? "is-me" : undefined}>
              <span className="rk-pos">{row.position}</span>
              <span className="rk-list-name"><strong>{row.displayName}{row.isMe ? " (vos)" : ""}</strong><small>{formatKg(row.loadKg)} kg × {row.repetitions}</small></span>
              <span className="rk-list-score">{formatKg(row.estimated1rm)} kg</span>
            </li>)}
          </ol>}
        </>}
    </section>}

    {mode === "absolute" && rows !== null && rows.some((row) => row.ref !== null && !row.isMe) && <ReportPanel rows={rows} signedIn={signedIn} online={online} loadClient={loadClient} />}

    <section className="rk-cta">
      {!signedIn ? <>
        <h2>Aparecé en la tabla</h2>
        <p>Creá tu cuenta y tus mejores series de sentadilla, banca, peso muerto y press militar entran solas al ranking.</p>
        <button type="button" className="primary-button full-button" onClick={onCreateAccount} disabled={loadClient === null}>Crear cuenta</button>
        <button type="button" className="sl-text-button" onClick={onSignIn} disabled={loadClient === null}>Ya tengo cuenta</button>
      </> : !participating ? <JoinForm athlete={athlete} onJoin={onJoin} />
      : mode === "relative" ? <BodyWeightPanel athlete={athlete} me={relativeMe} liftName={current.name} missing={relativeMissing} online={online} onSave={async (kg) => { await onSaveBodyWeight(kg); setReload((value) => value + 1); }} />
      : <>
        <h2>{me ? `Estás en el puesto ${me.position}` : "Sumá tu marca"}</h2>
        <p>{me ? `Tu mejor ${current.name.toLocaleLowerCase("es")}: ${formatKg(me.loadKg)} kg × ${me.repetitions}.` : "Cuando termines un entrenamiento, tu mejor serie de cada básico se envía sola. También podés cargarla a mano."}</p>
        <button type="button" className="primary-button full-button" onClick={() => setMarkOpen(true)} disabled={!online}>Cargar marca</button>
      </>}
    </section>

    {mode === "relative" && <p className="rk-note">La fuerza relativa es tu 1RM estimado dividido tu peso corporal. Por ejemplo, 150 kg de peso muerto pesando 75 kg da {formatRatio(relativeStrength(150, 75)!)}: levantás el doble de tu peso. Una persona más liviana puede tener menos kilos en la barra y más fuerza relativa.</p>}
    <p className="rk-note">El 1RM estimado es el peso que podrías levantar una vez, calculado con la fórmula de Epley a partir de series de 1 a {MAX_RANKED_REPS} repeticiones. Por ejemplo, 100 kg × 5 equivale a unos {formatKg(estimate1rm(100, 5))} kg.</p>

    {markOpen && <MarkSheet lift={lift} onClose={() => setMarkOpen(false)} onSubmit={async (mark) => {
      const improved = await onPublish(mark);
      setLift(mark.lift);
      setReload((value) => value + 1);
      return improved;
    }} />}
  </div>;
}

function JoinForm({ athlete, onJoin }: { athlete: Athlete | null; onJoin: Props["onJoin"] }): ReactElement {
  const [name, setName] = useState(athlete?.displayName ?? "");
  const [sex, setSex] = useState<AthleteSex | null>(athlete?.sex ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return <form className="rk-join" onSubmit={(event) => {
    event.preventDefault();
    if (name.trim().length === 0 || sex === null) { setError("Completá tu nombre y elegí la tabla."); return; }
    setBusy(true); setError(null);
    void onJoin(name, sex).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "No se pudo sumarte.")).finally(() => setBusy(false));
  }}>
    <h2>Sumate al ranking</h2>
    <label>Nombre visible<input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Como querés aparecer" /></label>
    <fieldset className="rk-sex-pick"><legend>Tabla</legend>
      {(["M", "F"] as const).map((value) => <label key={value} className={sex === value ? "is-on" : undefined}><input type="radio" name="rk-join-sex" checked={sex === value} onChange={() => setSex(value)} />{sexLabel[value]}</label>)}
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="primary-button full-button" disabled={busy}>{busy ? "Sumándote…" : "Sumarme"}</button>
  </form>;
}

function MarkSheet({ lift: initialLift, onClose, onSubmit }: { lift: LiftCode; onClose: () => void; onSubmit: (mark: PendingMark) => Promise<boolean> }): ReactElement {
  const [lift, setLift] = useState(initialLift);
  const [load, setLoad] = useState("");
  const [reps, setReps] = useState("1");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadValue = Number(load.replace(",", "."));
  const repsValue = Number(reps);
  const valid = load.trim().length > 0 && isRankable(loadValue, repsValue);
  const name = LIFTS.find((item) => item.code === lift)!.name;

  return <div className="drawer-layer rk-sheet-layer" role="presentation" onClick={onClose}>
    <section className="rk-sheet" role="dialog" aria-modal="true" aria-labelledby="rk-sheet-title" onClick={(event) => event.stopPropagation()}>
      <div className="drawer-header"><h2 id="rk-sheet-title">Cargar marca</h2><button className="close-button" type="button" onClick={onClose} aria-label="Cerrar">×</button></div>
      <div className="rk-chip-row" role="group" aria-label="Ejercicio">
        {LIFTS.map((item) => <button key={item.code} type="button" className={item.code === lift ? "is-on" : undefined} aria-pressed={item.code === lift} onClick={() => { setLift(item.code); setResult(null); }}>{item.name}</button>)}
      </div>
      <div className="sl-steppers">
        <div className="sl-stepper"><label htmlFor="rk-load">Kilos</label><div className="sl-stepper-row">
          <button type="button" onClick={() => setLoad(formatStep((Number(load.replace(",", ".")) || 0) - 2.5))} aria-label="Restar 2,5 kg"><Icon name="minus" size={18} /></button>
          <input id="rk-load" value={load} onChange={(event) => { setLoad(event.target.value); setError(null); }} inputMode="decimal" placeholder="0" autoComplete="off" />
          <button type="button" onClick={() => setLoad(formatStep((Number(load.replace(",", ".")) || 0) + 2.5))} aria-label="Sumar 2,5 kg"><Icon name="plus" size={18} /></button>
        </div></div>
        <div className="sl-stepper"><label htmlFor="rk-reps">Repeticiones</label><div className="sl-stepper-row">
          <button type="button" onClick={() => setReps(String(Math.max(1, (Number(reps) || 1) - 1)))} aria-label="Restar una repetición"><Icon name="minus" size={18} /></button>
          <input id="rk-reps" value={reps} onChange={(event) => { setReps(event.target.value); setError(null); }} inputMode="numeric" placeholder="1" autoComplete="off" />
          <button type="button" onClick={() => setReps(String(Math.min(MAX_RANKED_REPS, (Number(reps) || 0) + 1)))} aria-label="Sumar una repetición"><Icon name="plus" size={18} /></button>
        </div></div>
      </div>
      <p className="rk-preview" aria-live="polite">{valid ? <>1RM estimado: <b>{formatKg(estimate1rm(loadValue, repsValue))} kg</b></> : `Usá entre 1 y ${MAX_RANKED_REPS} repeticiones.`}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {result && <p className="rk-result" role="status">{result}</p>}
      <button type="button" className="primary-button full-button" disabled={!valid || busy} onClick={() => {
        setBusy(true); setError(null); setResult(null);
        void onSubmit({ lift, loadKg: loadValue, repetitions: repsValue, recordedAt: new Date().toISOString() })
          .then((improved) => setResult(improved ? `¡Nuevo récord en ${name.toLocaleLowerCase("es")}!` : `Guardado. Tu marca anterior en ${name.toLocaleLowerCase("es")} sigue siendo mejor.`))
          .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "No se pudo enviar la marca."))
          .finally(() => setBusy(false));
      }}>{busy ? "Enviando…" : "Enviar al ranking"}</button>
    </section>
  </div>;
}

function formatStep(value: number): string {
  return String(Math.max(0, Math.round(value * 100) / 100)).replace(".", ",");
}

/** "¿Ves algo raro?": reportar un nombre ofensivo o una marca imposible. */
function ReportPanel({ rows, signedIn, online, loadClient }: { rows: LeaderboardRow[]; signedIn: boolean; online: boolean; loadClient: (() => Promise<SupabaseClient>) | null }): ReactElement {
  const others = rows.filter((row) => row.ref !== null && !row.isMe);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState<ReportReason>("name");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function send(): Promise<void> {
    if (loadClient === null || target === "") return;
    setBusy(true); setMessage(null);
    try {
      await reportEntry(await loadClient(), target, reason);
      setMessage({ tone: "ok", text: "Gracias. Si más personas lo reportan, se oculta del ranking." });
      setTarget("");
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "No se pudo enviar el reporte." });
    } finally {
      setBusy(false);
    }
  }

  return <section className="rk-report">
    <button type="button" className="sl-text-button" aria-expanded={open} onClick={() => { setOpen(!open); setMessage(null); }}>¿Ves un nombre ofensivo o una marca imposible? Reportalo</button>
    {open && (!signedIn ? <p className="security-note">Entrá con tu cuenta para reportar.</p> : <div className="rk-report-form">
      <label>Persona<select value={target} onChange={(event) => setTarget(event.target.value)}>
        <option value="">Elegí de la tabla</option>
        {others.map((row) => <option key={row.ref!} value={row.ref!}>{row.position}. {row.displayName} · {formatKg(row.loadKg)} kg × {row.repetitions}</option>)}
      </select></label>
      <fieldset><legend>Motivo</legend>
        <label><input type="radio" name="rk-reason" checked={reason === "name"} onChange={() => setReason("name")} /> Nombre ofensivo</label>
        <label><input type="radio" name="rk-reason" checked={reason === "mark"} onChange={() => setReason("mark")} /> Marca imposible o falsa</label>
      </fieldset>
      <button type="button" className="secondary-button" disabled={busy || target === "" || !online} onClick={() => void send()}>{busy ? "Enviando…" : "Enviar reporte"}</button>
    </div>)}
    {message && <p className={message.tone === "ok" ? "auth-success" : "form-error"} role={message.tone === "ok" ? "status" : "alert"}>{message.text}</p>}
  </section>;
}

function RelativeBoard({ title, rows, missing, error, online, onRetry }: { title: string; rows: RelativeRow[] | null; missing: boolean; error: string | null; online: boolean; onRetry: () => void }): ReactElement {
  const podium = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3) ?? [];
  return <section className="rk-board" aria-labelledby="rk-relative-title" aria-busy={rows === null && error === null}>
    <h2 id="rk-relative-title" className="rk-board-title">{title} · relativa</h2>
    {error ? <div className="rk-empty"><p>{error}</p>{online ? <button type="button" className="secondary-button" onClick={onRetry}>Reintentar</button> : null}</div>
      : rows === null ? <p className="rk-loading" role="status">Cargando ranking…</p>
      : missing ? <div className="rk-empty"><p>La tabla de fuerza relativa se activa con la próxima actualización de la base de datos.</p></div>
      : rows.length === 0 ? <div className="rk-empty"><p>Todavía nadie cargó su peso corporal en esta tabla. La primera puede ser la tuya.</p></div>
      : <>
        <ol className="rk-podium" aria-label="Podio">
          {podium.map((row) => <li key={`${row.position}-${row.displayName}`} className={`rk-step rk-step-${Math.min(row.position, 3)} ${row.isMe ? "is-me" : ""}`}>
            <span className="rk-medal" aria-label={`Puesto ${row.position}`}>{row.position}</span>
            <strong className="rk-name">{row.displayName}{row.isMe ? " (vos)" : ""}</strong>
            <span className="rk-score"><b>{formatRatio(row.ratio)}</b> ×</span>
            <small>1RM {formatKg(row.estimated1rm)} kg</small>
          </li>)}
        </ol>
        {rest.length > 0 && <ol className="rk-list" aria-label="Resto de la tabla">
          {rest.map((row) => <li key={`${row.position}-${row.displayName}`} className={row.isMe ? "is-me" : undefined}>
            <span className="rk-pos">{row.position}</span>
            <span className="rk-list-name"><strong>{row.displayName}{row.isMe ? " (vos)" : ""}</strong><small>1RM {formatKg(row.estimated1rm)} kg</small></span>
            <span className="rk-list-score">{formatRatio(row.ratio)} ×</span>
          </li>)}
        </ol>}
      </>}
  </section>;
}

/** Cargar o cambiar el peso corporal. El peso no se publica: solo el cociente. */
function BodyWeightPanel({ athlete, me, liftName, missing, online, onSave }: { athlete: Athlete | null; me: RelativeRow | undefined; liftName: string; missing: boolean; online: boolean; onSave: (kg: number | null) => Promise<void> }): ReactElement {
  const saved = athlete?.bodyWeightKg ?? null;
  const [editing, setEditing] = useState(saved === null);
  const [value, setValue] = useState(() => { const start = saved ?? nutritionWeight(); return start === null ? "" : String(start).replace(".", ","); });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (missing || athlete?.bodyWeightKg === undefined) return <><h2>Fuerza relativa</h2><p>Muy pronto vas a poder cargar tu peso corporal para entrar en esta tabla.</p></>;
  const kg = Number(value.replace(",", "."));
  const valid = value.trim().length > 0 && kg >= MIN_BODY_WEIGHT_KG && kg <= MAX_BODY_WEIGHT_KG;

  async function submit(next: number | null): Promise<void> {
    setBusy(true); setError(null);
    try { await onSave(next); setEditing(next === null); if (next === null) setValue(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar tu peso."); }
    finally { setBusy(false); }
  }

  if (!editing && saved !== null) return <>
    <h2>{me ? `Estás en el puesto ${me.position}` : "Ya estás en la tabla relativa"}</h2>
    <p>{me ? `En ${liftName.toLocaleLowerCase("es")} levantás ${formatRatio(me.ratio)} veces tu peso (${formatKg(saved)} kg).` : `Tu peso cargado: ${formatKg(saved)} kg. Cuando tengas marca en ${liftName.toLocaleLowerCase("es")}, aparecés acá.`}</p>
    <button type="button" className="secondary-button full-button" onClick={() => setEditing(true)} disabled={!online}>Actualizar mi peso</button>
    <button type="button" className="sl-text-button" onClick={() => void submit(null)} disabled={busy || !online}>Salir de la tabla relativa</button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </>;

  return <form className="rk-join" onSubmit={(event) => { event.preventDefault(); if (valid) void submit(kg); }}>
    <h2>Entrá en la tabla relativa</h2>
    <p className="rk-bw-help">Cargá tu peso corporal actual. No se muestra a nadie: solo se publica el resultado de dividir tu 1RM por tu peso. Igual, quien vea tu marca y tu fuerza relativa podría calcularlo aproximadamente.</p>
    <label>Peso corporal (kg)<input value={value} onChange={(event) => { setValue(event.target.value); setError(null); }} inputMode="decimal" placeholder="Ej. 78,5" autoComplete="off" /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="primary-button full-button" disabled={!valid || busy || !online}>{busy ? "Guardando…" : saved === null ? "Entrar en la tabla" : "Guardar peso"}</button>
    {saved !== null && <button type="button" className="sl-text-button" onClick={() => setEditing(false)}>Cancelar</button>}
  </form>;
}
