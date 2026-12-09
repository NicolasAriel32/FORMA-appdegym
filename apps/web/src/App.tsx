import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { SquatPreview } from "./SquatPreview.js";
import { OfflineMediaCard } from "./OfflineMediaCard.js";
import { Icon, type IconName } from "./Icon.js";
import { RoutineEditor } from "./RoutineEditor.js";
import { SetLogger } from "./SetLogger.js";
import { WorkoutExercisePicker } from "./WorkoutExercisePicker.js";
import { WorkoutRecap, type WorkoutRecapRow } from "./WorkoutRecap.js";
import { changeSessionPlan } from "./workout/session-plan.js";
import { bestMarks, fetchMyAthlete, flushPendingMarks, formatKg, joinLeaderboard, saveBodyWeight, LIFTS, liftForDemonstration, publishMark, queueMarks, type Athlete, type AthleteSex, type PendingMark } from "./platform/leaderboard.js";
const RankingView = lazy(() => import("./RankingView.js").then((module) => ({ default: module.RankingView })));
import { routineImageFor, routineImages } from "./routineImages.js";
import { Onboarding } from "./Onboarding.js";
import { buildStarterPlans, estimateMinutes, historyKey, nextPlanIndex, profileKey, readHistory, readProfile, relativeDay, summarizeWeek, type DeviceSession, type Experience, type Goal, type StoredProfile, type TrainingProfile } from "./firstPlan.js";
import { ExerciseRepetition, exercisePhotoFor } from "./ExerciseRepetition.js";
import { demoExercises, demonstrationFor, muscleGroupFor, muscleGroups, type ExerciseCard, type ExerciseEducation, type MuscleGroup } from "./exerciseCatalog.js";
import { computeProgression, progressionFromXp, type Progression } from "../../../packages/domain/src/progression.js";
import { effectiveSetsThisWeek } from "../../../packages/domain/src/training-zones.js";
import { bestOneRepMax, defaultRestByEffort, formatRest, REST_MAX_SECONDS, REST_MIN_SECONDS, recordSessions, restSecondsFor, restTableFor, suggestNext, type Effort, type GymEquipment, type RepTarget, type RestByEffort } from "../../../packages/domain/src/overload.js";
import { roleFor } from "./exerciseRoles.js";
import { describeRole, roleHint, type RoleInfo } from "../../../packages/domain/src/exercise-role.js";
import { alertRestEnded, notificationPermission, primeRestSound, readRestPrefs, requestNotificationPermission, saveRestPrefs, type AlertPermission } from "./restAlert.js";
import { defaultTargetFor, equipmentFor, equipmentLabel, exerciseLogs, readGym, sanitizeTarget, saveGym, setUnitFor, setVolumeKg, unitShort } from "./training.js";
import { ExerciseProgress } from "./ExerciseProgress.js";
import { MuscleMapView } from "./MuscleMapView.js";
import { mapZoneFor, type MapExercise } from "./workout/muscle-map.js";
import { GymSettings } from "./GymSettings.js";
import { InstallCard } from "./InstallCard.js";
import { BackupCard } from "./BackupCard.js";
import { demoPlanKey, hiddenTemplatesKey } from "./cloudSync.js";
import { useCloudSync, type CloudStatus } from "./useCloudSync.js";
import { clearActiveSession, countSets, readActiveSession, saveActiveSession } from "./activeSession.js";
import type { Demonstration } from "./ExerciseRepetition.js";
import type { FormEvent, ReactElement, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import type { ExerciseId, SessionId, SetId, UserId, WorkoutSession } from "../../../packages/domain/src/workout.js";
import type { SyncOperation } from "../../../packages/sync/src/outbox.js";
import {
  createRoutine,
  createConfiguredBrowserApiBaseUrl,
  fetchCurrentUser,
  fetchPublishedExercises,
  fetchRoutines,
  updateRoutine,
  type ApiExercise,
  type ApiRoutine,
  type ApiUser,
} from "./platform/api-client.js";
import {
  listOutboxOperations,
  listSessionsByOwner,
  openLocalDatabase,
  getWorkoutPlan,
  saveWorkoutPosition,
  saveWorkoutPlanChange,
  activeWorkoutFrom,
  readPublishedCatalog,
  readCachedRoutines,
  saveCachedRoutines,
  savePublishedCatalog,
  type WorkoutPlanSnapshot,
  type LocalDatabase,
} from "./platform/local-db.js";
import { drainOutbox, pullSyncChanges } from "./workout/outbox-sync-service.js";
import {
  loadCurrentSession,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  subscribeToAuthChanges,
  type WebAuthError,
} from "./platform/auth.js";
import { createConfiguredLazyAuthGateway } from "./platform/lazy-auth-gateway.js";
import {
  appendOfflineWorkoutSet,
  removeOfflineWorkoutSet,
  editOfflineWorkoutSet,
  finishOfflineWorkoutSession,
  startOfflineWorkoutSession,
} from "./workout/offline-session-service.js";

const NutritionView = lazy(() => import("./NutritionView.js").then((module) => ({ default: module.NutritionView })));

type AppTab = "home" | "routines" | "train" | "progress" | "exercises";

type RoutineAccent = "violet" | "blue" | "green" | "orange";
type DemoPlan = { id: string; name: string; description: string; exerciseIds: string[]; targets?: Record<string, RepTarget> };

type RoutineSummary = {
  demoPlan?: DemoPlan;
  api: ApiRoutine | null;
  name: string;
  detail: string;
  accent: RoutineAccent;
  progress: number;
  muscleGroup: string;
  note: string;
};
type WorkoutSetInput = { id: string; loadKg: number; repetitions: number; effort?: Effort | undefined };
type WorkoutExercise = WorkoutPlanSnapshot["exercises"][number];

const tabs: Array<{ id: AppTab; label: string; icon: IconName }> = [
  { id: "home", label: "Inicio", icon: "home" },
  { id: "routines", label: "Rutinas", icon: "routines" },
  { id: "train", label: "Entrenar", icon: "train" },
  { id: "progress", label: "Progreso", icon: "progress" },
  { id: "exercises", label: "Ejercicios", icon: "exercises" },
];

const demoRoutines: Array<Omit<RoutineSummary, "api">> = [
  { name: "Piernas · Fuerza", detail: "6 ejercicios · 52 min", accent: "violet", progress: 72, muscleGroup: "Piernas", note: "Tu próxima sesión" },
  { name: "Pecho y espalda", detail: "8 ejercicios · 61 min", accent: "blue", progress: 44, muscleGroup: "Torso", note: "Última vez hace 2 días" },
  { name: "Full body", detail: "7 ejercicios · 48 min", accent: "green", progress: 18, muscleGroup: "Cuerpo completo", note: "Disponible para empezar" },
];
/** Sesión demo de Inicio (Piernas · Fuerza). */
const defaultDemoSession: WorkoutExercise[] = [
  { id: "demo-squat", name: "Sentadilla con barra", muscle: "Cuádriceps · Glúteos", color: "violet" },
  { id: "demo-legpress", name: "Prensa 45°", muscle: "Cuádriceps · Glúteos", color: "violet" },
  { id: "demo-rdl", name: "Peso muerto rumano", muscle: "Isquiosurales · Glúteos", color: "orange" },
  { id: "demo-bench", name: "Press banca plano", muscle: "Pectoral · Tríceps", color: "blue" },
  { id: "demo-row", name: "Remo con barra", muscle: "Espalda · Bíceps", color: "green" },
];
/** Todos los ejercicios con animación: los que se pueden elegir en un plan local. */
const demoWorkoutExercises: WorkoutExercise[] = demoExercises.map(({ id, name, muscle, color }) => ({ id, name, muscle, color }));

/** Grupo que define la foto de un plan propio: piernas, torso o cuerpo completo. */
function planMuscleGroup(exerciseIds: string[]): string {
  const groups = new Set(exerciseIds.flatMap((id) => {
    const exercise = demoWorkoutExercises.find((candidate) => candidate.id === id);
    const group = exercise ? muscleGroupFor(exercise) : undefined;
    return group === undefined ? [] : [group];
  }));
  if (groups.size === 0) return "Tu plan";
  if (groups.size === 1 && groups.has("Piernas")) return "Piernas";
  if (!groups.has("Piernas")) return groups.size === 1 ? [...groups][0]! : "Torso";
  return "Cuerpo completo";
}

/** Tarjeta de un plan guardado en el teléfono. */
function demoPlanCard(demoPlan: DemoPlan): RoutineSummary {
  return {
    api: null, demoPlan, name: demoPlan.name, detail: `${demoPlan.exerciseIds.length} ${demoPlan.exerciseIds.length === 1 ? "ejercicio" : "ejercicios"}`,
    accent: "violet", progress: 0, muscleGroup: planMuscleGroup(demoPlan.exerciseIds), note: "Guardada en este teléfono",
  };
}

function readDemoPlans(): DemoPlan[] {
  const value: unknown = JSON.parse(localStorage.getItem(demoPlanKey) ?? "[]");
  if (!Array.isArray(value)) return [];
  return value.filter((plan): plan is DemoPlan =>
    plan !== null && typeof plan === "object" &&
    typeof plan.id === "string" && typeof plan.name === "string" &&
    typeof plan.description === "string" && Array.isArray(plan.exerciseIds) &&
    plan.exerciseIds.length > 0 &&
    plan.exerciseIds.every((id: unknown) => demoWorkoutExercises.some((exercise) => exercise.id === id)) &&
    new Set(plan.exerciseIds).size === plan.exerciseIds.length);
}

function readHiddenTemplates(): string[] {
  try { const value: unknown = JSON.parse(localStorage.getItem(hiddenTemplatesKey) ?? "[]"); return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; } catch { return []; }
}

function deviceWorkoutId(startedAt: string): string { return `device-workout:${startedAt}`; }

function resumableDeviceDraft(): ReturnType<typeof readActiveSession> {
  const draft = readActiveSession();
  return draft !== null && !readHistory().some(({ id }) => id === deviceWorkoutId(draft.startedAt)) ? draft : null;
}

export default function App(): ReactElement {
  const [online, setOnline] = useState(() => navigator.onLine);
  // Sesión que quedó a medias (el navegador cerró la pestaña): se retoma tal cual.
  const [restored] = useState(() => resumableDeviceDraft());
  const [activeTab, setActiveTab] = useState<AppTab>(restored ? "train" : "home");
  const [nutritionOpen, setNutritionOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [demoSessionStarted, setDemoSessionStarted] = useState(restored !== null);
  const [demoSetsByExercise, setDemoSetsByExercise] = useState<Record<string, WorkoutSetInput[]>>(() => restored?.setsByExercise ?? {});
  const savingSet = useRef(false);
  const workoutLock = useRef(false);
  const [workoutBusy, setWorkoutBusy] = useState<"starting" | "moving" | "finishing" | null>(null);
  const [activeWorkout, setActiveWorkout] = useState<WorkoutSession | null>(null);
  const [workoutExercises, setWorkoutExercises] = useState<WorkoutExercise[]>(() => restored?.exercises ?? defaultDemoSession);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(restored?.exerciseIndex ?? 0);
  const [workoutName, setWorkoutName] = useState(restored?.name ?? demoRoutines[0]!.name);
  const [exerciseQuery, setExerciseQuery] = useState("");
  const [workoutMessage, setWorkoutMessage] = useState<string | null>(() => {
    if (restored === null) return null;
    const done = countSets(restored);
    return `Retomamos tu sesión: ${done} ${done === 1 ? "serie guardada" : "series guardadas"}. Seguí donde la dejaste.`;
  });
  const [supabase] = useState(() => createConfiguredLazyAuthGateway());
  const [apiBaseUrl] = useState(() => createConfiguredBrowserApiBaseUrl());
  const [session, setSession] = useState<Session | null>(null);
  const [verifiedIdentity, setVerifiedIdentity] = useState<{ subject: string; user: ApiUser } | null>(null);
  const serverUser = verifiedIdentity?.subject === session?.user.id ? verifiedIdentity?.user ?? null : null;
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signin");
  const [signUpName, setSignUpName] = useState("");
  const [signUpSex, setSignUpSex] = useState<AthleteSex | null>(null);
  const [athlete, setAthlete] = useState<Athlete | null>(null);
  const [rankingRefresh, setRankingRefresh] = useState(0);
  const [progressSection, setProgressSection] = useState<"mine" | "ranking">("mine");
  const [serverIdentityLoading, setServerIdentityLoading] = useState(false);
  const [serverIdentityMessage, setServerIdentityMessage] = useState<string | null>(null);
  const [ownerDatabase, setOwnerDatabase] = useState<{ ownerId: string; database: LocalDatabase } | null>(null);
  const localDatabase = ownerDatabase?.ownerId === serverUser?.id ? ownerDatabase?.database ?? null : null;
  const [localSessions, setLocalSessions] = useState<WorkoutSession[] | null>(null);
  const [recoveryOperations, setRecoveryOperations] = useState<SyncOperation[]>([]);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [catalogExercises, setCatalogExercises] = useState<ApiExercise[] | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogMessage, setCatalogMessage] = useState<string | null>(null);
  const [routines, setRoutines] = useState<ApiRoutine[] | null>(null);
  const [routinesLoading, setRoutinesLoading] = useState(false);
  const [routineMessage, setRoutineMessage] = useState<string | null>(null);
  const [demoPlans, setDemoPlans] = useState<DemoPlan[]>(() => {
    try { return readDemoPlans(); } catch { return []; }
  });
  const [hiddenTemplates, setHiddenTemplates] = useState<string[]>(() => readHiddenTemplates());
  const [demoEditor, setDemoEditor] = useState(false);
  const [editingDemoPlan, setEditingDemoPlan] = useState<DemoPlan | null>(null);
  const [routineEditorOpen, setRoutineEditorOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<ApiRoutine | null>(null);
  const [routineSaving, setRoutineSaving] = useState(false);
  const [selectedRoutine, setSelectedRoutine] = useState<RoutineSummary | null>(null);
  const [profile, setProfile] = useState<StoredProfile | null>(() => readProfile());
  const [onboardingOpen, setOnboardingOpen] = useState(() => readProfile() === null);
  const [deviceHistory, setDeviceHistory] = useState<DeviceSession[]>(() => readHistory());
  const [gym, setGym] = useState<GymEquipment>(() => readGym());
  const [nutritionRevision, setNutritionRevision] = useState(0);
  // Nube: con cuenta, todo lo del teléfono se guarda también en Supabase y se trae al entrar en otro.
  const cloud = useCloudSync({
    loadClient: supabase?.client ?? null,
    session,
    online,
    onPulled: (summary) => {
      if (summary.pulledSessions > 0) setDeviceHistory(readHistory());
      if (summary.pulledDocs.includes("plans")) { try { setDemoPlans(readDemoPlans()); } catch { /* se queda con lo que había */ } }
      if (summary.pulledDocs.includes("hidden_templates")) setHiddenTemplates(readHiddenTemplates());
      if (summary.pulledDocs.includes("gym")) setGym(readGym());
      if (summary.pulledDocs.includes("profile")) { const pulled = readProfile(); setProfile(pulled); if (pulled !== null) setOnboardingOpen(false); }
      if (summary.pulledDocs.includes("nutrition")) setNutritionRevision((value) => value + 1);
    },
  });
  const cloudSchedule = cloud.schedule;
  const cloudReady = useRef(false);
  // Cada cambio guardado en el teléfono se sube unos segundos después.
  useEffect(() => {
    if (!cloudReady.current) { cloudReady.current = true; return; }
    cloudSchedule();
  }, [demoPlans, hiddenTemplates, gym, profile, deviceHistory, nutritionOpen, cloudSchedule]);
  const goal = profile !== null && "goal" in profile ? profile.goal : null;
  const targetDefaults = (exerciseId: string): RepTarget => defaultTargetFor(goal, exerciseId);
  const demoStartedAt = useRef<string | null>(restored?.startedAt ?? null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  useEffect(() => {
    if (supabase === null) { setAuthLoading(false); return; }
    let active = true;
    void loadCurrentSession(supabase).then((current) => { if (active) setSession(current); }).catch(() => { if (active) setAuthMessage("No se pudo comprobar la sesión actual."); }).finally(() => { if (active) setAuthLoading(false); });
    const unsubscribe = subscribeToAuthChanges(supabase, (next) => { if (active) setSession(next); });
    return () => { active = false; unsubscribe(); };
  }, [supabase]);

  // Perfil del ranking: se lee al iniciar sesión; si la cuenta se creó con nombre y sexo, se suma sola.
  useEffect(() => {
    if (supabase === null || session === null) { setAthlete(null); return; }
    let active = true;
    void (async () => {
      const client = await supabase.client();
      let current = await fetchMyAthlete(client);
      const metadata = session.user.user_metadata as { display_name?: unknown; sex?: unknown };
      if (current === null && typeof metadata.display_name === "string" && (metadata.sex === "M" || metadata.sex === "F")) {
        await joinLeaderboard(client, metadata.display_name, metadata.sex);
        current = await fetchMyAthlete(client);
      }
      if (!active) return;
      setAthlete(current);
      if (current?.enabled && online) {
        const { sent, records } = await flushPendingMarks(client);
        if (active && sent.length > 0) {
          setRankingRefresh((value) => value + 1);
          if (records.length > 0) setWorkoutMessage(`Nuevo récord en el ranking: ${records.map((mark) => LIFTS.find((lift) => lift.code === mark.lift)?.name).join(", ")}.`);
        }
      }
    })().catch(() => { if (active) setAthlete(null); });
    return () => { active = false; };
  }, [supabase, session, online]);

  async function saveRankingBodyWeight(kg: number | null): Promise<void> {
    if (supabase === null) throw new Error("Entrá con tu cuenta para cargar tu peso.");
    const client = await supabase.client();
    await saveBodyWeight(client, kg);
    setAthlete(await fetchMyAthlete(client));
  }

  async function joinRanking(displayName: string, sex: AthleteSex): Promise<void> {
    if (supabase === null) throw new Error("El ranking no está disponible en este entorno.");
    const client = await supabase.client();
    await joinLeaderboard(client, displayName, sex);
    setAthlete(await fetchMyAthlete(client));
    setRankingRefresh((value) => value + 1);
  }

  async function publishRankingMark(mark: PendingMark): Promise<boolean> {
    if (supabase === null) throw new Error("El ranking no está disponible en este entorno.");
    const improved = await publishMark(await supabase.client(), mark);
    setRankingRefresh((value) => value + 1);
    return improved;
  }

  /** Las mejores series de los básicos quedan en cola y se envían si hay cuenta y conexión. */
  async function sendWorkoutMarks(sets: Array<{ exerciseId: string; loadKg: number; repetitions: number }>): Promise<string | null> {
    const marks = bestMarks(sets.map((set) => {
      const exercise = workoutExercises.find((candidate) => candidate.id === set.exerciseId);
      return { lift: liftForDemonstration(exercise ? demonstrationFor(exercise) : undefined), loadKg: set.loadKg, repetitions: set.repetitions };
    }), new Date().toISOString());
    if (marks.length === 0) return null;
    queueMarks(marks);
    const names = marks.map((mark) => `${LIFTS.find((lift) => lift.code === mark.lift)?.name} ${formatKg(mark.loadKg)} kg × ${mark.repetitions}`).join(", ");
    if (supabase === null || session === null || athlete?.enabled !== true) return `Tus marcas (${names}) se van a sumar al ranking cuando entres con tu cuenta.`;
    if (!online) return `Tus marcas (${names}) se envían al ranking cuando vuelva la conexión.`;
    try {
      const { records } = await flushPendingMarks(await supabase.client());
      setRankingRefresh((value) => value + 1);
      return records.length > 0 ? `¡Nuevo récord en el ranking! ${names}.` : `Marcas enviadas al ranking: ${names}.`;
    } catch {
      return `Tus marcas (${names}) quedaron guardadas y se envían más tarde.`;
    }
  }

  useEffect(() => {
    if (session === null || apiBaseUrl === undefined) { setVerifiedIdentity(null); setServerIdentityLoading(false); setServerIdentityMessage(null); return; }
    let active = true; setServerIdentityLoading(true); setServerIdentityMessage(null);
    void fetchCurrentUser({ apiBaseUrl, accessToken: session.access_token }).then((user) => { if (active) setVerifiedIdentity({ subject: session.user.id, user }); }).catch((error) => { if (active) { setVerifiedIdentity(null); setServerIdentityMessage(toApiMessage(error)); } }).finally(() => { if (active) setServerIdentityLoading(false); });
    return () => { active = false; };
  }, [apiBaseUrl, session]);

  useEffect(() => {
    if (serverUser === null) { setOwnerDatabase(null); setLocalSessions(null); setRecoveryOperations([]); setActiveWorkout(null); return; }
    let active = true;
    let openedDatabase: LocalDatabase | undefined;
    void openLocalDatabase(indexedDB, `forma-${serverUser.id}`).then(async (database) => {
      openedDatabase = database;
      const sessions = await listSessionsByOwner(database, serverUser.id);
      const outbox = await listOutboxOperations(database);
      if (!active) { database.close(); return; }
      setOwnerDatabase({ ownerId: serverUser.id, database }); setLocalSessions(sessions); setRecoveryOperations(outbox.filter((operation) => operation.state === "recovery_required" || operation.state === "blocked"));
    }).catch(() => { if (active) setWorkoutMessage("No se pudo abrir el almacenamiento local seguro."); });
    return () => { active = false; openedDatabase?.close(); };
  }, [serverUser]);

  useEffect(() => {
    if (localDatabase === null || demoSessionStarted || activeWorkout !== null || workoutBusy !== null) return;
    const current = activeWorkoutFrom(localSessions ?? []);
    if (!current) return;
    let cancelled = false;
    void getWorkoutPlan(localDatabase, current.id).then((plan) => {
      if (!cancelled && !workoutLock.current) restoreAccountWorkout(current, plan);
    }).catch(() => { if (!cancelled) setWorkoutMessage("No se pudo recuperar el plan de la sesión."); });
    return () => { cancelled = true; };
  }, [localDatabase, localSessions, demoSessionStarted, activeWorkout, workoutBusy]);

  useEffect(() => {
    if (!online || session === null || serverUser === null || apiBaseUrl === undefined || localDatabase === null) return;
    let active = true;
    void drainOutbox({ database: localDatabase, apiBaseUrl, accessToken: session.access_token }).then(async (result) => {
      await pullSyncChanges({ database: localDatabase, scopeId: serverUser.id, apiBaseUrl, accessToken: session.access_token });
      await refreshLocalSessions();
      await refreshSyncAttention();
      if (active && result.confirmed > 0) setWorkoutMessage(`${result.confirmed} operación${result.confirmed === 1 ? "" : "es"} sincronizada${result.confirmed === 1 ? "" : "s"} con el servidor.`);
    }).catch(() => {
      if (active) setWorkoutMessage("La sincronización quedará pendiente y se reintentará al recuperar conexión.");
    });
    return () => { active = false; };
  }, [apiBaseUrl, localDatabase, online, serverUser, session]);

  useEffect(() => {
    if (session === null || apiBaseUrl === undefined || localDatabase === null) {
      setCatalogExercises(null); setCatalogMessage(null); setCatalogLoading(false); return;
    }
    let active = true;
    setCatalogLoading(true); setCatalogMessage(null);
    void (async () => {
      try {
        const cached = await readPublishedCatalog(localDatabase);
        if (!active) return;
        setCatalogExercises(cached);
        if (!online) return;
        const exercises = await fetchPublishedExercises({ apiBaseUrl, accessToken: session.access_token });
        if (!active) return;
        setCatalogExercises(exercises);
        await savePublishedCatalog(localDatabase, exercises);
      } catch (error) {
        if (active) setCatalogMessage(toApiMessage(error));
      } finally {
        if (active) setCatalogLoading(false);
      }
    })();
    return () => { active = false; };
  }, [apiBaseUrl, localDatabase, online, session]);

  useEffect(() => {
    if (session === null || apiBaseUrl === undefined || localDatabase === null) {
      setRoutines(null); setRoutinesLoading(false); return;
    }
    let active = true;
    setRoutinesLoading(true);
    void (async () => {
      try {
        const cached = await readCachedRoutines(localDatabase);
        if (!active) return;
        setRoutines(cached);
        if (!online) return;
        const loaded = await fetchRoutines({ apiBaseUrl, accessToken: session.access_token });
        if (!active) return;
        setRoutines(loaded);
        await saveCachedRoutines(localDatabase, loaded);
      } catch (error) {
        if (active) setRoutineMessage(toApiMessage(error));
      } finally {
        if (active) setRoutinesLoading(false);
      }
    })();
    return () => { active = false; };
  }, [apiBaseUrl, localDatabase, online, session]);

  const displayExercises = useMemo<ExerciseCard[]>(() => {
    if (catalogExercises === null) return demoExercises;
    return catalogExercises.map((exercise, index) => ({ id: exercise.id, name: exercise.name, muscle: exercise.targetMuscles.join(" · ") || exercise.description || "Ejercicio oficial", rank: difficultyLabel(exercise.difficulty), color: ["violet", "blue", "green", "orange"][index % 4] ?? "violet", education: { movementPattern: exercise.movementPattern, targetMuscles: exercise.targetMuscles, secondaryMuscles: exercise.secondaryMuscles, instructions: exercise.instructions, commonMistakes: exercise.commonMistakes, safetyNotes: exercise.safetyNotes, equipment: exercise.equipment, difficulty: difficultyLabel(exercise.difficulty) } }));
  }, [catalogExercises]);
  const filteredExercises = displayExercises.filter((exercise) => { const query = exerciseQuery.trim().toLowerCase(); return query.length === 0 || `${exercise.name} ${exercise.muscle}`.toLowerCase().includes(query); });
  const realWorkoutEnabled = serverUser !== null && localDatabase !== null;
  const clientInstanceId = serverUser === null ? null : getClientInstanceId(serverUser.id);

  async function drainPendingOutbox(): Promise<void> {
    if (!online || session === null || serverUser === null || apiBaseUrl === undefined || localDatabase === null) return;
    try {
      const result = await drainOutbox({ database: localDatabase, apiBaseUrl, accessToken: session.access_token });
      await pullSyncChanges({ database: localDatabase, scopeId: serverUser.id, apiBaseUrl, accessToken: session.access_token });
      await refreshLocalSessions();
      await refreshSyncAttention();
      if (result.confirmed > 0) setWorkoutMessage(`${result.confirmed} operación${result.confirmed === 1 ? "" : "es"} sincronizada${result.confirmed === 1 ? "" : "s"} con el servidor.`);
    } catch {
      setWorkoutMessage("La sincronización quedará pendiente y se reintentará al recuperar conexión.");
    }
  }

  async function refreshLocalSessions(): Promise<void> {
    if (localDatabase === null || serverUser === null) return;
    setLocalSessions(await listSessionsByOwner(localDatabase, serverUser.id));
  }

  async function refreshSyncAttention(): Promise<void> {
    if (localDatabase === null) return;
    const operations = await listOutboxOperations(localDatabase);
    setRecoveryOperations(operations.filter((operation) => operation.state === "recovery_required" || operation.state === "blocked"));
  }

  function resumeWorkout(): void {
    setNutritionOpen(false);
    setSelectedRoutine(null);
    setActiveTab("train");
    window.scrollTo({ top: 0 });
  }

  function restoreAccountWorkout(current: WorkoutSession, plan: WorkoutPlanSnapshot | undefined): void {
    // Para sesiones antiguas sin plan, recuperá los ejercicios que ya tienen series.
    const exercises = plan?.exercises ?? [...new Set(current.sets.map((set) => set.exerciseId))].map((id) => ({
      id, name: "Ejercicio de la sesión", muscle: "", color: "violet",
    }));
    const lastExercise = current.sets.at(-1)?.exerciseId;
    const fallback = Math.max(0, exercises.findIndex((exercise) => exercise.id === lastExercise));
    const savedIndex = plan?.exerciseIndex;
    const index = savedIndex !== undefined && Number.isInteger(savedIndex)
      ? Math.min(Math.max(savedIndex, 0), Math.max(exercises.length - 1, 0)) : fallback;
    setWorkoutExercises(exercises);
    setWorkoutName(plan?.name ?? "Sesión recuperada");
    setCurrentExerciseIndex(index);
    setActiveWorkout(current);
    setWorkoutMessage(`Sesión recuperada: ${current.sets.length} ${current.sets.length === 1 ? "serie guardada" : "series guardadas"}.`);
  }

  function persistDeviceDraft(
    patch: Partial<Parameters<typeof saveActiveSession>[0]> = {},
  ): boolean {
    return saveActiveSession({
      name: workoutName, startedAt: demoStartedAt.current ?? new Date().toISOString(),
      exerciseIndex: currentExerciseIndex, exercises: workoutExercises, setsByExercise: demoSetsByExercise,
      ...patch,
    });
  }

  async function startWorkout(routine: RoutineSummary | null = null): Promise<void> {
    resumeWorkout();
    if (workoutLock.current || activeWorkout !== null || demoSessionStarted) return;
    if (supabase && apiBaseUrl && (authLoading || (session && !realWorkoutEnabled))) {
      setWorkoutMessage("Esperá a que FORMA valide tu cuenta y cargue el almacenamiento local.");
      return;
    }
    const catalogPlan = !routine?.demoPlan && realWorkoutEnabled;
    const plannedExercises = buildWorkoutExercises(routine, catalogExercises, targetDefaults);
    if (catalogPlan && (catalogExercises === null || plannedExercises.length === 0)) {
      setWorkoutMessage("Esperá a que cargue el catálogo oficial para iniciar esta sesión.");
      return;
    }
    workoutLock.current = true; setWorkoutBusy("starting"); setWorkoutMessage(null);
    try {
      if (localDatabase && serverUser) {
        const stored = activeWorkoutFrom(await listSessionsByOwner(localDatabase, serverUser.id));
        if (stored) {
          restoreAccountWorkout(stored, await getWorkoutPlan(localDatabase, stored.id));
          return;
        }
      }
      const exercises = plannedExercises.length > 0 ? plannedExercises : defaultDemoSession;
      const name = routine?.name ?? demoRoutines[0]!.name;
      const timestamp = new Date().toISOString();
      if (!catalogPlan || !serverUser || !localDatabase || !clientInstanceId) {
        // Una segunda pestaña del mismo teléfono se reengancha a la sesión existente.
        const draft = resumableDeviceDraft();
        if (draft) {
          demoStartedAt.current = draft.startedAt;
          setWorkoutExercises(draft.exercises); setWorkoutName(draft.name);
          setCurrentExerciseIndex(draft.exerciseIndex); setDemoSetsByExercise(draft.setsByExercise);
          setDemoSessionStarted(true); setWorkoutMessage("Retomaste la sesión activa de este dispositivo.");
          return;
        }
        demoStartedAt.current = timestamp;
        const saved = persistDeviceDraft({ name, startedAt: timestamp, exercises, exerciseIndex: 0, setsByExercise: {} });
        setWorkoutExercises(exercises); setWorkoutName(name); setCurrentExerciseIndex(0);
        setDemoSetsByExercise({}); setDemoSessionStarted(true);
        if (!saved) setWorkoutMessage("No se pudo guardar en el dispositivo. No cierres FORMA mientras entrenás.");
        return;
      }
      const result = await startOfflineWorkoutSession({ database: localDatabase, ownerId: serverUser.id as UserId, sessionId: crypto.randomUUID() as SessionId, operationId: crypto.randomUUID(), clientInstanceId, createdAt: timestamp, startedAt: timestamp, plan: { name, exercises, exerciseIndex: 0 } });
      setWorkoutExercises(exercises); setWorkoutName(name); setCurrentExerciseIndex(0);
      setActiveWorkout(result.session); setWorkoutMessage("Sesión guardada en el dispositivo. Pendiente de sincronizar.");
      void refreshLocalSessions().then(refreshSyncAttention).catch(() => undefined);
      void drainPendingOutbox();
    } catch (error) {
      setWorkoutMessage(toErrorMessage(error, "No se pudo iniciar la sesión local."));
      void refreshLocalSessions().catch(() => undefined);
    } finally { workoutLock.current = false; setWorkoutBusy(null); }
  }

  async function completeSet(loadKg: number, repetitions: number, effort: Effort): Promise<boolean> {
    if (savingSet.current || workoutLock.current) return false;
    if (!Number.isFinite(loadKg) || loadKg < 0 || !Number.isInteger(repetitions) || repetitions <= 0) {
      setWorkoutMessage("Ingresá una carga válida y una cantidad de repeticiones mayor a cero.");
      return false;
    }
    const currentExercise = workoutExercises[currentExerciseIndex];
    if (currentExercise === undefined) return false;
    if (demoSessionStarted) {
      const sets = { ...demoSetsByExercise, [currentExercise.id]: [...(demoSetsByExercise[currentExercise.id] ?? []), { id: crypto.randomUUID(), loadKg, repetitions, effort }] };
      const saved = persistDeviceDraft({ setsByExercise: sets });
      setDemoSetsByExercise(sets);
      setWorkoutMessage(saved ? "Serie guardada en el dispositivo." : "La serie quedó en memoria, pero no se pudo guardar. No cierres FORMA.");
      return true;
    }
    if (serverUser === null || localDatabase === null || activeWorkout === null || clientInstanceId === null) {
      setWorkoutMessage("No se pudo acceder a la sesión activa. No se registró la serie.");
      return false;
    }
    const exercise = catalogExercises?.find((candidate) => candidate.id === currentExercise?.id && candidate.status === "published");
    if (exercise === undefined) { setWorkoutMessage("Este ejercicio no figura en el catálogo publicado. Podés conservar sus series y avanzar al siguiente."); return false; }
    savingSet.current = true;
    try {
      const timestamp = new Date().toISOString();
      const result = await appendOfflineWorkoutSet({ database: localDatabase, ownerId: serverUser.id as UserId, sessionId: activeWorkout.id, operationId: crypto.randomUUID(), clientInstanceId, setId: crypto.randomUUID() as SetId, exercise: { id: exercise.id as ExerciseId, status: "published" }, exerciseId: exercise.id as ExerciseId, repetitions, loadKg, createdAt: timestamp, effort });
      setActiveWorkout(result.session); setWorkoutMessage("Serie guardada en el dispositivo.");
      void refreshLocalSessions().then(refreshSyncAttention).catch(() => undefined);
      void drainPendingOutbox();
      return true;
    } catch (error) {
      setWorkoutMessage(toErrorMessage(error, "No se pudo guardar la serie."));
      return false;
    } finally {
      savingSet.current = false;
    }
  }

  /** Borra un plan propio del teléfono, o esconde una plantilla (se puede volver a mostrar). */
  function deleteRoutine(card: RoutineSummary): void {
    if (card.demoPlan) {
      const next = demoPlans.filter((plan) => plan.id !== card.demoPlan!.id);
      try { localStorage.setItem(demoPlanKey, JSON.stringify(next)); } catch { /* sin espacio: queda solo en memoria */ }
      setDemoPlans(next);
    } else if (card.api === null) {
      const next = [...new Set([...hiddenTemplates, card.name])];
      try { localStorage.setItem(hiddenTemplatesKey, JSON.stringify(next)); } catch { /* idem */ }
      setHiddenTemplates(next);
    }
    if (selectedRoutine?.name === card.name) setSelectedRoutine(null);
  }

  function restoreTemplates(): void {
    try { localStorage.removeItem(hiddenTemplatesKey); } catch { /* idem */ }
    setHiddenTemplates([]);
  }

  async function removeWorkoutSet(setId: string): Promise<boolean> {
    if (savingSet.current || workoutLock.current) return false;
    if (demoSessionStarted) {
      const sets = Object.fromEntries(Object.entries(demoSetsByExercise).map(([id, entries]) => [id, entries.filter((set) => set.id !== setId)]));
      const saved = persistDeviceDraft({ setsByExercise: sets });
      setDemoSetsByExercise(sets);
      setWorkoutMessage(saved ? "Serie borrada." : "No se pudo guardar este cambio. No cierres FORMA.");
      return true;
    }
    if (serverUser === null || localDatabase === null || activeWorkout === null || clientInstanceId === null) return false;
    savingSet.current = true;
    try {
      const result = await removeOfflineWorkoutSet({ database: localDatabase, ownerId: serverUser.id as UserId, sessionId: activeWorkout.id, operationId: crypto.randomUUID(), clientInstanceId, setId: setId as SetId, removedAt: new Date().toISOString() });
      setActiveWorkout(result.session); setWorkoutMessage("Serie borrada.");
      void refreshLocalSessions().then(refreshSyncAttention).catch(() => undefined);
      void drainPendingOutbox();
      return true;
    } catch (error) {
      setWorkoutMessage(toErrorMessage(error, "No se pudo borrar la serie."));
      return false;
    } finally {
      savingSet.current = false;
    }
  }

  async function finishWorkout(): Promise<boolean> {
    if (workoutLock.current || savingSet.current || (!demoSessionStarted && !activeWorkout)) return false;
    workoutLock.current = true; setWorkoutBusy("finishing");
    try {
      if (demoSessionStarted) {
        const sets = Object.entries(demoSetsByExercise).flatMap(([exerciseId, entries]) => entries.map((set) => ({ ...set, exerciseId })));
        const records = personalRecords(sets, deviceHistory);
        if (sets.length > 0) saveDeviceSession(sets); // Si falla, el borrador queda activo.
        clearActiveSession(); demoStartedAt.current = null;
        setDemoSessionStarted(false); setDemoSetsByExercise({});
        setWorkoutMessage(sets.length > 0 ? `Sesión guardada en este dispositivo (${sets.length} ${sets.length === 1 ? "serie" : "series"}). ${records ?? ""}`.trim() : "Sesión cerrada sin series para guardar.");
        void sendWorkoutMarks(sets).catch(() => undefined);
        return true;
      }
      if (serverUser === null || localDatabase === null || activeWorkout === null || clientInstanceId === null) {
        setWorkoutMessage("No se pudo acceder al almacenamiento de la sesión. No se cerró.");
        return false;
      }
      const result = await finishOfflineWorkoutSession({ database: localDatabase, ownerId: serverUser.id as UserId, sessionId: activeWorkout.id, operationId: crypto.randomUUID(), clientInstanceId, finishedAt: new Date().toISOString() });
      const records = personalRecords(result.session.sets, (localSessions ?? []).filter((candidate) => candidate.id !== result.session.id));
      setLocalSessions((previous) => [result.session, ...(previous ?? []).filter(({ id }) => id !== result.session.id)]);
      setActiveWorkout(null);
      setWorkoutMessage(`Sesión guardada con ${result.session.sets.length} ${result.session.sets.length === 1 ? "serie" : "series"}.${records ? ` ${records}` : ""}`);
      void sendWorkoutMarks(result.session.sets).catch(() => undefined);
      void refreshLocalSessions().then(refreshSyncAttention).catch(() => undefined);
      void drainPendingOutbox();
      return true;
    } catch (error) {
      setWorkoutMessage(demoSessionStarted ? "No se pudo guardar en el historial. Tu sesión sigue abierta; liberá espacio y volvé a intentar." : toErrorMessage(error, "No se pudo finalizar la sesión."));
      return false;
    } finally { workoutLock.current = false; setWorkoutBusy(null); }
  }

  /** "¡Récord personal en Press banca plano!" cuando el 1RM estimado supera todas las sesiones anteriores. */
  function personalRecords(sets: ReadonlyArray<{ exerciseId: string; loadKg: number; repetitions: number }>, previous: ReadonlyArray<WorkoutSession>): string | null {
    // Misma regla que la XP: la sesión de hoy es récord si supera todas las anteriores del ejercicio.
    const today = new Date().toISOString();
    const names = [...new Set(sets.map((set) => set.exerciseId))].flatMap((exerciseId) => {
      const logs = [...exerciseLogs(previous, exerciseId), { finishedAt: today, sets: sets.filter((set) => set.exerciseId === exerciseId) }];
      const unit = setUnitFor({ id: exerciseId, name: workoutExercises.find((exercise) => exercise.id === exerciseId)?.name });
      const record = recordSessions(logs, unit).find((point) => point.finishedAt === today);
      if (record === undefined) return [];
      const name = workoutExercises.find((exercise) => exercise.id === exerciseId)?.name ?? "un ejercicio";
      if (unit === "meters") return [`${name} (${formatKg(record.topLoadKg)} kg por mano)`];
      return [record.topLoadKg === 0 && record.oneRepMax === null ? `${name} (${record.topReps} repeticiones)` : `${name} (1RM estimado ${formatKg(record.value)} kg)`];
    });
    return names.length === 0 ? null : `¡Récord personal en ${names.join(", ")}! +40 XP${names.length > 1 ? " por cada uno" : ""}.`;
  }

  /** Cierra la sesión del teléfono sin guardar nada (por ejemplo, una que quedó abierta de otro día). */
  function discardWorkout(): void {
    if (workoutLock.current || !demoSessionStarted) return;
    clearActiveSession(); demoStartedAt.current = null;
    setDemoSessionStarted(false); setDemoSetsByExercise({});
    setWorkoutMessage("Sesión descartada. No se guardó ninguna serie.");
  }

  /** Guarda en el teléfono una sesión terminada sin cuenta, para Inicio y Progreso. */
  function saveDeviceSession(sets: Array<{ exerciseId: string; loadKg: number; repetitions: number; effort?: Effort | undefined }>): void {
    const finishedAt = new Date().toISOString();
    const entry = {
      id: deviceWorkoutId(demoStartedAt.current ?? finishedAt), ownerId: "device", status: "finished_local", createdAt: demoStartedAt.current ?? finishedAt,
      startedAt: demoStartedAt.current ?? finishedAt, finishedAt, planName: workoutName,
      sets: sets.map((set) => ({ id: crypto.randomUUID(), exerciseId: set.exerciseId, loadKg: set.loadKg, repetitions: set.repetitions, createdAt: finishedAt, ...(set.effort ? { effort: set.effort } : {}) })),
    } as unknown as DeviceSession;
    // Tope alto para no llenar el almacenamiento del navegador: unos 10 años a 4 sesiones por semana.
    const next = [...readHistory().filter(({ id }) => id !== entry.id), entry].slice(-2000);
    localStorage.setItem(historyKey, JSON.stringify(next));
    setDeviceHistory(next);
  }

  /** Guarda las 3 respuestas y reemplaza el plan inicial anterior, si había uno. */
  function completeOnboarding(goal: Goal, experience: Experience, days: number): void {
    const previous = profile !== null && "planIds" in profile ? profile.planIds : [];
    const created = buildStarterPlans(goal, experience, days).map((plan) => ({ id: crypto.randomUUID(), ...plan }));
    const plans = [...created, ...readDemoPlans().filter((plan) => !previous.includes(plan.id))];
    const saved: TrainingProfile = { goal, experience, days, planIds: created.map((plan) => plan.id) };
    try {
      localStorage.setItem(demoPlanKey, JSON.stringify(plans));
      localStorage.setItem(profileKey, JSON.stringify(saved));
    } catch { /* sin espacio: queda solo en memoria */ }
    setDemoPlans(plans); setProfile(saved); setOnboardingOpen(false); setActiveTab("home"); window.scrollTo({ top: 0 });
  }

  function skipOnboarding(): void {
    if (profile === null) {
      try { localStorage.setItem(profileKey, JSON.stringify({ skipped: true })); } catch { /* idem */ }
      setProfile({ skipped: true });
    }
    setOnboardingOpen(false);
  }

  async function editWorkoutSet(setId: string, loadKg: number, repetitions: number): Promise<boolean> {
    if (workoutLock.current || savingSet.current || !Number.isFinite(loadKg) || loadKg < 0 || !Number.isSafeInteger(repetitions) || repetitions <= 0) return false;
    savingSet.current = true;
    try {
      if (demoSessionStarted) {
        if (!Object.values(demoSetsByExercise).some((entries) => entries.some(({ id }) => id === setId))) return false;
        const sets = Object.fromEntries(Object.entries(demoSetsByExercise).map(([id, entries]) => [id, entries.map((set) => set.id === setId ? { ...set, loadKg, repetitions } : set)]));
        if (!persistDeviceDraft({ setsByExercise: sets })) throw new Error("No se pudo guardar la corrección. La serie original sigue intacta.");
        setDemoSetsByExercise(sets);
      } else {
        if (!activeWorkout || !localDatabase || !serverUser || !clientInstanceId) return false;
        const { session: updated } = await editOfflineWorkoutSet({
          database: localDatabase, ownerId: serverUser.id as UserId, sessionId: activeWorkout.id,
          clientInstanceId, setId: setId as SetId, loadKg, repetitions,
        });
        setActiveWorkout(updated);
        void refreshLocalSessions().then(refreshSyncAttention).catch(() => undefined);
        void drainPendingOutbox();
      }
      setWorkoutMessage("Corrección guardada en el dispositivo.");
      return true;
    } catch (error) {
      setWorkoutMessage(toErrorMessage(error, "No se pudo corregir la serie."));
      return false;
    } finally { savingSet.current = false; }
  }

  async function editWorkoutPlan(mode: "add" | "replace", selected: WorkoutExercise): Promise<boolean> {
    if (workoutLock.current || savingSet.current || (!demoSessionStarted && (!activeWorkout || !localDatabase))) return false;
    const next = changeSessionPlan({
      mode, selected, exercises: workoutExercises, index: currentExerciseIndex,
      registered: (id) => setsForExercise(id).length,
      targetFor: (exercise) => sessionTargetOf(exercise, targetDefaults(exercise.id)),
    });
    if (!next) return false;

    workoutLock.current = true;
    setWorkoutBusy("moving");
    try {
      if (demoSessionStarted) {
        if (!persistDeviceDraft({ exercises: next.exercises, exerciseIndex: next.index })) {
          throw new Error("No se pudo guardar el cambio de ejercicios. La sesión sigue intacta.");
        }
      } else if (localDatabase && activeWorkout) {
        await saveWorkoutPlanChange(localDatabase, activeWorkout, workoutExercises, {
          sessionId: activeWorkout.id, name: workoutName, exercises: next.exercises, exerciseIndex: next.index,
        });
      }
      setWorkoutExercises(next.exercises);
      setCurrentExerciseIndex(next.index);
      setWorkoutMessage(mode === "replace" ? `Reemplazo guardado: ${selected.name}.`
        : next.existing ? `${selected.name} ya está en la sesión.` : `Agregaste ${selected.name} a esta sesión.`);
      return true;
    } catch (error) {
      setWorkoutMessage(toErrorMessage(error, "No se pudo guardar el plan de esta sesión."));
      return false;
    } finally { workoutLock.current = false; setWorkoutBusy(null); }
  }

  async function goToExercise(index: number): Promise<void> {
    if (workoutLock.current || savingSet.current || index === currentExerciseIndex || !workoutExercises[index]) return;
    if (demoSessionStarted) {
      const saved = persistDeviceDraft({ exerciseIndex: index });
      setCurrentExerciseIndex(index);
      setWorkoutMessage(saved ? null : "No se pudo guardar el ejercicio seleccionado.");
      return;
    }
    if (!activeWorkout || !localDatabase) return;
    workoutLock.current = true; setWorkoutBusy("moving");
    try {
      await saveWorkoutPosition(localDatabase, { sessionId: activeWorkout.id, name: workoutName, exercises: workoutExercises }, index);
      setWorkoutMessage(null);
    } catch { setWorkoutMessage("Podés seguir, pero no se pudo guardar en qué ejercicio quedaste."); }
    finally { setCurrentExerciseIndex(index); workoutLock.current = false; setWorkoutBusy(null); }
  }

  function openRoutineEditor(routine: ApiRoutine | null = null, demoPlan: DemoPlan | null = null): void {
    setDemoEditor(demoPlan !== null || (routine === null && (session === null || apiBaseUrl === undefined)));
    setEditingDemoPlan(demoPlan);
    setEditingRoutine(routine);
    setRoutineMessage(null);
    setRoutineEditorOpen(true);
  }
  async function saveRoutine(name: string, description: string, exerciseIds: string[], targets: Record<string, RepTarget> = {}): Promise<void> {
    if (demoEditor) {
      if (!name.trim() || exerciseIds.length === 0) return;
      try {
        const kept = Object.fromEntries(exerciseIds.flatMap((id) => targets[id] ? [[id, sanitizeTarget(targets[id], targetDefaults(id), setUnitFor({ id }))]] : []));
        const saved: DemoPlan = { id: editingDemoPlan?.id ?? crypto.randomUUID(), name: name.trim(), description: description.trim(), exerciseIds, ...(Object.keys(kept).length > 0 ? { targets: kept } : {}) };
        const current = readDemoPlans();
        const next = editingDemoPlan === null ? [...current, saved] : current.map((plan) => plan.id === saved.id ? saved : plan);
        localStorage.setItem(demoPlanKey, JSON.stringify(next));
        setDemoPlans(next);
        setRoutineEditorOpen(false);
        setActiveTab("routines");
      } catch {
        setRoutineMessage("No se pudo guardar el plan en este navegador.");
      }
      return;
    }
    if (session === null || apiBaseUrl === undefined || !online) { setRoutineMessage("La edición estructural de rutinas requiere conexión y una sesión online."); return; }
    setRoutineSaving(true); setRoutineMessage(null);
    try {
      const input = { name, description, exerciseIds };
      const saved = editingRoutine === null ? await createRoutine({ apiBaseUrl, accessToken: session.access_token, input }) : await updateRoutine({ apiBaseUrl, accessToken: session.access_token, routineId: editingRoutine.id, input });
      const current = routines ?? [];
      const updated = current.some((routine) => routine.id === saved.id)
        ? current.map((routine) => routine.id === saved.id ? saved : routine)
        : [...current, saved];
      setRoutines(updated);
      setRoutineEditorOpen(false);
      if (localDatabase) {
        await saveCachedRoutines(localDatabase, updated).catch(() =>
          setRoutineMessage("La rutina se guardó en tu cuenta. No se pudo actualizar la copia sin conexión."));
      }
    } catch (error) { setRoutineMessage(toApiMessage(error)); } finally { setRoutineSaving(false); }
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setAuthMessage(null);
    if (supabase === null) { setAuthMessage("La autenticación todavía no está configurada en este entorno."); return; }
    if (!online) { setAuthMessage(accountMode === "signup" ? "Necesitás conexión para crear la cuenta." : "Necesitás conexión para iniciar sesión."); return; }
    if (accountMode === "signup" && signUpSex === null) { setAuthMessage("Elegí en qué tabla del ranking querés aparecer."); return; }
    setAuthBusy(true);
    try {
      if (accountMode === "signup") {
        const created = await signUpWithPassword(supabase, email, password, { displayName: signUpName, sex: signUpSex! }, window.location.origin);
        setPassword("");
        if (created === null) setAuthMessage(`Te mandamos un correo a ${email.trim()}. Tocá el link para activar tu cuenta y vas a entrar directo.`);
        else setSession(created);
      } else {
        const next = await signInWithPassword(supabase, email, password); setSession(next); setPassword("");
      }
    } catch (error) { setAuthMessage(toAuthMessage(error)); } finally { setAuthBusy(false); }
  }
  async function handleSignOut(): Promise<void> { if (supabase === null) return; setAuthMessage(null); setAuthBusy(true); try { await signOut(supabase); setSession(null); } catch (error) { setAuthMessage(toAuthMessage(error)); } finally { setAuthBusy(false); } }

  const openRoutine = (routine: RoutineSummary): void => setSelectedRoutine(routine);
  const selectedRoutineForEdit = selectedRoutine?.api;
  const workoutExercise = workoutExercises[currentExerciseIndex];
  const currentWorkoutExercise = workoutExercise ?? { id: "", name: "Sin ejercicios recuperables", muscle: "", color: "violet" };
  const workoutExerciseDetails = (activeWorkout ? displayExercises : demoExercises)
    .find((exercise) => exercise.id === currentWorkoutExercise.id);
  function setsForExercise(id: string): WorkoutSetInput[] {
    return activeWorkout ? activeWorkout.sets.filter((set) => set.exerciseId === id) : demoSetsByExercise[id] ?? [];
  }
  const exerciseSets = setsForExercise(currentWorkoutExercise.id);
  const recapRows: WorkoutRecapRow[] = workoutExercises.map((exercise) => ({
    id: exercise.id, name: exercise.name, targetSets: sessionTargetOf(exercise, targetDefaults(exercise.id)).sets,
    sets: setsForExercise(exercise.id), unit: setUnitFor(exercise),
  }));
  const planIds = new Set(workoutExercises.map(({ id }) => id));
  const recordedIds = new Set(activeWorkout?.sets.map(({ exerciseId }) => exerciseId) ?? Object.keys(demoSetsByExercise));
  for (const id of recordedIds) {
    if (planIds.has(id)) continue;
    const sets = setsForExercise(id);
    const name = displayExercises.find((entry) => entry.id === id)?.name;
    if (sets.length > 0) recapRows.push({ id, name: name ?? "Ejercicio registrado", targetSets: sets.length, sets, unit: setUnitFor({ id, name }) });
  }
  const completedSets = activeWorkout?.sets.length
    ?? Object.values(demoSetsByExercise).reduce((total, sets) => total + sets.length, 0);
  const sessionInProgress = demoSessionStarted || activeWorkout !== null;
  // Series de la sesión que todavía no se finalizó: el progreso de la semana las muestra en vivo.
  const liveSets: LiveSet[] = activeWorkout !== null
    ? activeWorkout.sets.map(({ exerciseId, effort }) => ({ exerciseId, effort }))
    : demoSessionStarted ? Object.entries(demoSetsByExercise).flatMap(([exerciseId, entries]) => entries.map(({ effort }) => ({ exerciseId, effort }))) : [];
  const historyOnThisDevice = [...(localSessions ?? []), ...deviceHistory];
  const trainingHistory = (activeWorkout !== null ? localSessions ?? [] : deviceHistory).filter((candidate) => candidate.id !== activeWorkout?.id);
  const currentTarget = sessionTargetOf(currentWorkoutExercise, targetDefaults(currentWorkoutExercise.id));
  const currentKind = equipmentFor({ id: currentWorkoutExercise.id, name: currentWorkoutExercise.name, ...(workoutExerciseDetails ? { equipment: workoutExerciseDetails.education.equipment } : {}) });
  const currentLogs = exerciseLogs(trainingHistory, currentWorkoutExercise.id);
  const currentUnit = setUnitFor(currentWorkoutExercise);
  const currentSuggestion = suggestNext(currentLogs, currentTarget, currentKind, gym, currentUnit);
  const currentOneRepMax = currentUnit === "meters" ? null : bestOneRepMax(currentLogs.flatMap((log) => log.sets));
  const currentRole = currentWorkoutExercise.id ? roleFor(currentWorkoutExercise) : undefined;
  const sessionCatalog: WorkoutExercise[] = activeWorkout
    ? (catalogExercises ?? []).filter((exercise) => exercise.status === "published").map((exercise, index) => ({ id: exercise.id, name: exercise.name, muscle: exercise.targetMuscles.join(" · ") || exercise.description || "Ejercicio oficial", color: ["violet", "blue", "green", "orange"][index % 4] ?? "violet" }))
    : demoWorkoutExercises;
  function updateGym(next: GymEquipment): void {
    try { saveGym(next); } catch { /* sin espacio: queda solo en memoria */ }
    setGym(next);
  }
  return <div className="app-shell"><div className="ambient ambient-one" aria-hidden="true" /><div className="ambient ambient-two" aria-hidden="true" /><header className="topbar"><div className="brand-mark" aria-label="FORMA"><span className="brand-symbol">F</span><span>FORMA</span></div><div className="topbar-actions"><span className={`sync-pill ${online ? "is-online" : "is-offline"}`}><span className="sync-dot" aria-hidden="true" />{online ? "Online" : "Offline"}</span><button className="profile-button" type="button" aria-label="Abrir perfil" onClick={() => { supabase?.preload(); setProfileOpen(true); }}>{session?.user.email?.slice(0, 1).toUpperCase() ?? "N"}</button></div></header><main className="app-content">{recoveryOperations.length > 0 ? <SyncRecoveryBanner count={recoveryOperations.length} onOpen={() => setRecoveryOpen(true)} /> : null}{nutritionOpen ? <Suspense fallback={<p className="lazy-loading" role="status">Cargando nutrición…</p>}><NutritionView key={nutritionRevision} onBack={() => setNutritionOpen(false)} /></Suspense> : activeTab === "home" ? <HomeView profile={profile} demoPlans={demoPlans} sessions={historyOnThisDevice} history={deviceHistory} activeWorkoutName={sessionInProgress ? workoutName : null} starting={workoutBusy === "starting"} onResume={resumeWorkout} onStart={(routine) => void startWorkout(routine)} onSetup={() => setOnboardingOpen(true)} onOpenProgress={() => { setActiveTab("progress"); setProgressSection("mine"); window.scrollTo({ top: 0 }); }} onCreate={() => openRoutineEditor()} onOpenRoutine={openRoutine} onOpenNutrition={() => setNutritionOpen(true)} onOpenRanking={() => { setActiveTab("progress"); setProgressSection("ranking"); window.scrollTo({ top: 0 }); }} hiddenTemplates={hiddenTemplates} /> : null}{activeTab === "routines" ? <RoutinesView demoPlans={demoPlans} hiddenTemplates={hiddenTemplates} onDelete={deleteRoutine} onRestoreTemplates={restoreTemplates} routines={routines} loading={routinesLoading} message={routineMessage} catalogExercises={catalogExercises ?? []} onCreate={() => openRoutineEditor()} onEdit={openRoutineEditor} onOpenRoutine={openRoutine} /> : null}{activeTab === "train" ? <TrainView key={activeWorkout?.id ?? (demoSessionStarted ? "demo-activa" : "sin-sesion")} started={sessionInProgress} busy={workoutBusy} exercises={workoutExercises} activeSession={activeWorkout} workoutName={workoutName} currentExercise={currentWorkoutExercise} exerciseDetails={workoutExerciseDetails} nextExercise={workoutExercises[currentExerciseIndex + 1] ?? null} currentExerciseIndex={currentExerciseIndex} totalExercises={workoutExercises.length} exerciseSets={exerciseSets} completedSets={completedSets} target={currentTarget} kind={currentKind} gym={gym} suggestion={currentSuggestion} oneRepMax={currentOneRepMax} role={currentRole} catalog={sessionCatalog} recapRows={recapRows} onEditPlan={editWorkoutPlan} message={workoutMessage} onStart={() => void startWorkout()} onCompleteSet={completeSet} onRemoveSet={removeWorkoutSet} onEditSet={editWorkoutSet} onGoToExercise={(index) => void goToExercise(index)} onFinish={finishWorkout} onDiscard={activeWorkout === null ? discardWorkout : undefined} /> : null}{activeTab === "progress" ? <><div className="segmented-control progress-switch" role="group" aria-label="Sección de progreso"><button type="button" className={progressSection === "mine" ? "is-selected" : undefined} aria-pressed={progressSection === "mine"} onClick={() => setProgressSection("mine")}>Mi progreso</button><button type="button" className={progressSection === "ranking" ? "is-selected" : undefined} aria-pressed={progressSection === "ranking"} onClick={() => setProgressSection("ranking")}>Ranking</button></div>{progressSection === "mine" ? <ProgressView sessions={historyOnThisDevice} liveSets={liveSets} exerciseNames={exerciseNameMap(displayExercises)} /> : <Suspense fallback={<p className="lazy-loading" role="status">Cargando ranking…</p>}><RankingView key={session?.user.id ?? "guest"} loadClient={supabase?.client ?? null} signedIn={session !== null} athlete={athlete} online={online} refreshKey={rankingRefresh} onCreateAccount={() => { setAccountMode("signup"); setAuthMessage(null); supabase?.preload(); setProfileOpen(true); }} onSignIn={() => { setAccountMode("signin"); setAuthMessage(null); supabase?.preload(); setProfileOpen(true); }} onJoin={joinRanking} onPublish={publishRankingMark} onSaveBodyWeight={saveRankingBodyWeight} /></Suspense>}</> : null}{activeTab === "exercises" ? <ExercisesView query={exerciseQuery} onQueryChange={setExerciseQuery} exercises={filteredExercises} loading={catalogLoading} message={catalogMessage} source={catalogExercises === null ? "demo" : "api"} /> : null}</main>{onboardingOpen ? <Onboarding initial={profile !== null && "goal" in profile ? profile : null} onDone={completeOnboarding} onSkip={skipOnboarding} /> : null}<nav className="bottom-nav" aria-label="Navegación principal">{tabs.map((tab) => <button className={`nav-item ${activeTab === tab.id ? "is-active" : ""} ${tab.id === "train" ? "train-nav-item" : ""}`} type="button" key={tab.id} onClick={() => { setNutritionOpen(false); setActiveTab(tab.id); }}><span className={tab.id === "train" ? "train-nav-icon" : "nav-icon"}><Icon name={tab.icon} size={tab.id === "train" ? 21 : 19} /></span><span>{tab.label}</span></button>)}</nav>{profileOpen ? <ProfileDrawer session={session} serverUser={serverUser} authLoading={authLoading} authBusy={authBusy} authMessage={authMessage} serverIdentityLoading={serverIdentityLoading} serverIdentityMessage={serverIdentityMessage} email={email} password={password} supabaseConfigured={supabase !== null} online={online} mode={accountMode} signUpName={signUpName} signUpSex={signUpSex} athlete={athlete} gym={gym} cloud={cloud.status} onCloudSync={cloud.syncNow} onCloudAdopt={cloud.adopt} onGymChange={updateGym} onModeChange={(mode) => { setAccountMode(mode); setAuthMessage(null); }} onSignUpNameChange={setSignUpName} onSignUpSexChange={setSignUpSex} onOpenRanking={() => { setProfileOpen(false); setNutritionOpen(false); setActiveTab("progress"); setProgressSection("ranking"); }} onClose={() => setProfileOpen(false)} onSubmit={(event) => void handleSubmit(event)} onEmailChange={setEmail} onPasswordChange={setPassword} onSignOut={() => void handleSignOut()} /> : null}{selectedRoutine ? <RoutineDetail routine={selectedRoutine} targetDefaults={targetDefaults} catalogExercises={catalogExercises ?? []} activeWorkoutName={sessionInProgress ? workoutName : null} starting={workoutBusy === "starting"} onClose={() => setSelectedRoutine(null)} onStart={() => { setSelectedRoutine(null); void startWorkout(selectedRoutine); }} onEdit={selectedRoutine.demoPlan ? () => { setSelectedRoutine(null); openRoutineEditor(null, selectedRoutine.demoPlan); } : selectedRoutineForEdit === undefined || selectedRoutineForEdit === null ? undefined : () => { setSelectedRoutine(null); openRoutineEditor(selectedRoutineForEdit); }} /> : null}{routineEditorOpen ? <RoutineEditor roleOf={roleFor} mode={demoEditor ? "demo" : editingRoutine === null ? "create" : "edit"} initialName={editingDemoPlan?.name ?? editingRoutine?.name ?? ""} initialDescription={editingDemoPlan?.description ?? editingRoutine?.description ?? ""} initialTargets={Object.fromEntries(Object.entries(editingDemoPlan?.targets ?? {}).map(([id, target]) => [id, sanitizeTarget(target, targetDefaults(id))]))} targetDefaults={targetDefaults} initialExerciseIds={editingDemoPlan?.exerciseIds ?? editingRoutine?.exercises.filter((item) => item.status === "active").sort((a, b) => a.position - b.position).map((item) => item.exerciseId) ?? []} message={routineMessage} exercises={demoEditor ? demoWorkoutExercises.map((exercise) => ({ id: exercise.id, name: exercise.name, description: exercise.muscle })) : (catalogExercises ?? []).filter((exercise) => exercise.status === "published").map((exercise) => ({ id: exercise.id, name: exercise.name, description: exercise.targetMuscles.join(", ") || exercise.description || "Ejercicio oficial" }))} saving={routineSaving} online={online} onClose={() => setRoutineEditorOpen(false)} onSave={(name, description, exerciseIds, targets) => void saveRoutine(name, description, exerciseIds, targets)} /> : null}{recoveryOpen ? <SyncRecoveryDetails operations={recoveryOperations} onClose={() => setRecoveryOpen(false)} /> : null}</div>;
}

type HomeProps = {
  profile: StoredProfile | null; demoPlans: DemoPlan[]; sessions: WorkoutSession[]; history: DeviceSession[]; hiddenTemplates: string[];
  activeWorkoutName: string | null; starting: boolean; onResume: () => void;
  onStart: (routine: RoutineSummary) => void; onSetup: () => void; onOpenProgress: () => void; onCreate: () => void;
  onOpenRoutine: (routine: RoutineSummary) => void; onOpenNutrition: () => void; onOpenRanking: () => void;
};

function HomeView({ profile, demoPlans, sessions, history, hiddenTemplates, activeWorkoutName, starting, onResume, onStart, onSetup, onOpenProgress, onCreate, onOpenRoutine, onOpenNutrition, onOpenRanking }: HomeProps): ReactElement {
  const configured = profile !== null && "goal" in profile ? profile : null;
  const starter = configured ? configured.planIds.flatMap((id) => demoPlans.filter((plan) => plan.id === id)) : [];
  const plans = (starter.length > 0 ? starter : demoPlans).map(demoPlanCard);
  const templates = demoRoutines.filter((routine) => !hiddenTemplates.includes(routine.name)).map((routine) => ({ api: null, ...routine }));
  const nextIndex = nextPlanIndex(plans.map((plan) => plan.name), history);
  const today: RoutineSummary | undefined = plans[nextIndex] ?? templates[0];
  const week = summarizeWeek(sessions);
  const streak = computeProgression(sessions).activeWeeksStreak;
  const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
  const kicker = starter.length > 0 ? "HOY TE TOCA" : plans.length > 0 ? "TU PRÓXIMA SESIÓN" : "PLANTILLA PARA EMPEZAR";
  const exerciseCount = today?.demoPlan?.exerciseIds.length ?? Number.parseInt(today?.detail ?? "", 10);
  const minutes = today?.demoPlan ? `~${estimateMinutes(exerciseCount)} min` : today?.detail.split("·")[1]?.trim();
  const photo = today ? routineImageFor(today) : undefined;
  const focus = today ? (/pierna/i.test(today.muscleGroup) ? "PIERNAS" : /completo/i.test(today.muscleGroup) ? "CUERPO COMPLETO" : "TORSO") : "";
  const [first, ...rest] = (today?.name ?? "").split(" · ");
  return <div className="screen-stack">
    <section className="home-greeting">
      <p className="eyebrow">MI ENTRENAMIENTO</p>
      {configured ? <button className="text-button" type="button" onClick={onSetup}>Ajustar mi plan <Icon name="chevron" size={14} /></button> : null}
    </section>
    <InstallCard />
    {activeWorkoutName !== null ? <section className="quick-start-row">
      <div><span className="card-kicker">SESIÓN ACTIVA</span><strong>{activeWorkoutName}</strong></div>
      <button className="primary-button" type="button" onClick={onResume}>Retomar entrenamiento</button>
    </section> : today ? <section className="featured-workout home-hero">
      <div className="featured-glow" aria-hidden="true" />
      <div className="featured-copy">
        <span className="card-kicker">{kicker}</span>
        <h2>{first}{rest.length > 0 ? <><br /><span>{rest.join(" · ")}</span></> : null}</h2>
        <p><Icon name="clock" size={15} /> {exerciseCount} ejercicios{minutes ? <> <span className="bullet">•</span> {minutes}</> : null}</p>
        {configured ? <div className="featured-progress"><span><i style={{ width: `${Math.min(100, Math.round((week.sessions / configured.days) * 100))}%` }} /></span><small>{week.sessions} de {configured.days} sesiones esta semana</small></div> : null}
        <button className="primary-button" type="button" disabled={starting} onClick={() => onStart(today)}>{starting ? "Iniciando…" : "Empezar sesión"} <Icon name="arrow" size={17} /></button>
      </div>
      {photo ? <div className="muscle-orb has-photo" role="img" aria-label={`Entrenamiento: ${today.name}`}><img className="orb-photo" src={photo.thumb} alt="" width={360} height={360} decoding="async" /><div className="orb-ring orb-ring-one" aria-hidden="true" /><span className="orb-caption" aria-hidden="true"><b>{focus}</b></span></div> : null}
    </section> : null}
    {configured === null ? <section className="home-setup-card"><div><strong>Armá tu plan en 3 preguntas</strong><small>Objetivo, experiencia y días por semana.</small></div><button className="primary-button" type="button" onClick={onSetup}>Empezar</button></section> : null}
    {week.last ? <section className="quick-start-row"><div><span className="card-kicker">ÚLTIMA SESIÓN</span><strong>{week.last.planName ?? "Sesión registrada"}</strong><small>Completada {relativeDay(week.last.finishedAt)} · {week.last.sets} {week.last.sets === 1 ? "serie" : "series"}</small></div><button className="ghost-button" type="button" onClick={onOpenProgress}>Ver progreso <Icon name="chevron" size={15} /></button></section> : null}
    <section><div className="section-heading"><div><p className="eyebrow">RESUMEN</p><h2>Tu semana</h2></div>{week.total > 0 ? <button className="text-button" type="button" onClick={onOpenProgress}>Ver todo <Icon name="chevron" size={15} /></button> : null}</div>
      {week.total === 0
        ? <div className="home-empty-week"><strong>Todavía no registraste sesiones.</strong>Cuando termines la primera, acá vas a ver cuántas hiciste esta semana, los kilos que moviste y tu racha.</div>
        : <div className="metric-grid"><MetricCard label="Sesiones" value={String(week.sessions)} detail={configured ? `de ${configured.days} esta semana` : "esta semana"} accent="violet" /><MetricCard label="Volumen" value={number.format(week.volumeKg)} detail="kg esta semana" accent="blue" /><MetricCard label="Racha" value={String(streak)} detail={streak === 1 ? "semana seguida" : "semanas seguidas"} accent="orange" /></div>}
    </section>
    <button className="ranking-teaser" type="button" onClick={onOpenRanking}><span className="ranking-teaser-photos" aria-hidden="true">{(["squat", "bench", "conventional", "ohp"] as const).map((key) => <img key={key} src={exercisePhotoFor(key)} alt="" width={240} height={240} loading="lazy" />)}</span><span className="ranking-teaser-copy"><strong>Ranking de pesos pesados</strong><small>Sentadilla, banca, peso muerto y press militar. ¿Dónde estás vos?</small></span><Icon name="chevron" size={18} /></button>
    <section className="nutrition-preview-card"><div><p className="eyebrow">NUTRICIÓN</p><h2>También cuenta lo que comés.</h2><p>Definí tus metas y llevá un registro simple de tus macros.</p></div><button className="secondary-button" type="button" onClick={onOpenNutrition}>Ver mi nutrición <Icon name="arrow" size={16} /></button></section>
    <section><div className="section-heading"><div><p className="eyebrow">TUS RUTINAS</p><h2>{plans.length > 0 ? "Tu plan" : "Para empezar"}</h2></div><button className="icon-button" type="button" aria-label="Agregar rutina" onClick={onCreate}><Icon name="plus" size={18} /></button></div><div className="routine-preview-list">{(plans.length > 0 ? plans : templates).slice(0, 3).map((routine) => <RoutinePreview key={routine.demoPlan?.id ?? routine.name} routine={routine} onOpen={() => onOpenRoutine(routine)} />)}</div></section>
  </div>;
}

function RoutinesView({ demoPlans, hiddenTemplates, onDelete, onRestoreTemplates, routines, loading, message, catalogExercises, onCreate, onEdit, onOpenRoutine }: { demoPlans: DemoPlan[]; hiddenTemplates: string[]; onDelete: (routine: RoutineSummary) => void; onRestoreTemplates: () => void; routines: ApiRoutine[] | null; loading: boolean; message: string | null; catalogExercises: ApiExercise[]; onCreate: () => void; onEdit: (routine: ApiRoutine) => void; onOpenRoutine: (routine: RoutineSummary) => void }): ReactElement {
  const real = routines !== null;
  const localCards: RoutineSummary[] = demoPlans.map(demoPlanCard);
  const cards: RoutineSummary[] = [...localCards, ...(real ? routines.map((api, index) => ({ api, name: api.name, detail: `${api.exercises.length} ejercicios · revisión ${api.revision}`, accent: (["violet", "blue", "green", "orange"] as RoutineAccent[])[index % 4] ?? "violet", progress: 0, muscleGroup: "Plan personal", note: "Estructura lista para entrenar" })) : demoRoutines.filter((demo) => !hiddenTemplates.includes(demo.name)).map((demo) => ({ api: null, ...demo })))];
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  return <div className="screen-stack"><section className="screen-header-row"><div><p className="eyebrow">PLANIFICACIÓN</p><h1>Mis rutinas</h1><p className="screen-subtitle">Elegí una sesión, revisá el plan y entrená sin perder el foco.</p></div><button className="round-action" type="button" aria-label="Crear rutina" onClick={onCreate}><Icon name="plus" size={20} /></button></section><div className="segmented-control" role="tablist" aria-label="Tipos de rutina"><button className="is-selected" type="button" role="tab" aria-selected="true">Mis rutinas</button><button type="button" role="tab" aria-selected="false">Programas</button></div>{loading ? <p className="status-line" role="status">Cargando rutinas online…</p> : null}{message ? <p className="form-error" role="alert">{message}</p> : null}<div className="routine-card-list">{cards.map((card, index) => <div className={`routine-card-wrap routine-card-${card.accent}`} key={card.demoPlan?.id ?? card.api?.id ?? card.name}><button className="routine-card" type="button" onClick={() => onOpenRoutine(card)}><span className="routine-card-top"><span>{card.demoPlan ? "TU RUTINA" : index === 0 ? "HOY" : "PLANTILLA"}</span></span><span className={`routine-card-art ${routineImageFor(card) ? "has-photo" : ""}`}>{routineImageFor(card) ? <img src={routineImageFor(card)!.hero} alt="" width={1200} height={800} loading="lazy" decoding="async" /> : null}<span>{card.muscleGroup}</span>{routineImageFor(card) ? null : <Icon name="train" size={25} />}</span><span className="routine-card-title">{card.name}</span><span className="routine-card-detail">{card.detail}</span><span className="routine-progress"><span style={{ width: `${card.progress}%` }} /></span><span className="routine-card-footer"><span>{card.progress > 0 ? `${card.progress}% completado` : "Lista para entrenar"}</span><span>{card.note}</span></span></button>{(() => {
        const key = card.demoPlan?.id ?? card.api?.id ?? card.name;
        const deletable = card.api === null;
        return <>
          <button className="routine-card-menu" type="button" aria-label={`Opciones de ${card.name}`} aria-expanded={menuFor === key} onClick={() => { setMenuFor(menuFor === key ? null : key); setConfirmFor(null); }}><Icon name="more" size={20} /></button>
          {menuFor === key && confirmFor !== key && <div className="routine-card-actions">
            {card.api !== null ? <button type="button" onClick={() => { setMenuFor(null); if (card.api !== null) onEdit(card.api); }}>Editar estructura</button> : null}
            {card.demoPlan ? <button type="button" onClick={() => { setMenuFor(null); onOpenRoutine(card); }}>Ver y editar</button> : null}
            {deletable ? <button type="button" className="is-danger" onClick={() => setConfirmFor(key)}><Icon name="trash" size={16} /> Eliminar</button> : null}
          </div>}
          {confirmFor === key && <div className="routine-card-confirm" role="alertdialog" aria-label={`Eliminar ${card.name}`}>
            <p>{card.demoPlan ? `¿Eliminar "${card.name}"? No se puede deshacer.` : `¿Quitar la plantilla "${card.name}"? Podés volver a mostrarla cuando quieras.`}</p>
            <div><button type="button" className="is-danger" onClick={() => { setConfirmFor(null); setMenuFor(null); onDelete(card); }}>Eliminar</button><button type="button" onClick={() => { setConfirmFor(null); setMenuFor(null); }}>Cancelar</button></div>
          </div>}
        </>;
      })()}</div>)}</div>{!real && hiddenTemplates.length > 0 ? <button className="text-button restore-templates" type="button" onClick={onRestoreTemplates}>Mostrar plantillas ocultas ({hiddenTemplates.length})</button> : null}{real && routines.length === 0 ? <div className="empty-workout-card compact-empty"><p className="eyebrow">SIN RUTINAS</p><h2>Creá tu primera rutina.</h2><p>La estructura se edita online y queda protegida por tu identidad.</p><button className="primary-button" type="button" onClick={onCreate}>Crear rutina <Icon name="plus" size={17} /></button></div> : null}<small className="screen-footnote">{real ? `${catalogExercises.length} ejercicios oficiales disponibles para editar.` : "Tus planes y entrenamientos se guardan en este teléfono."}</small></div>;
}

function TrainView({ started, busy, exercises, activeSession, workoutName, currentExercise, exerciseDetails, nextExercise, currentExerciseIndex, totalExercises, exerciseSets, completedSets, target, kind, gym, suggestion, oneRepMax, role, catalog, recapRows, onEditPlan, message, onStart, onCompleteSet, onRemoveSet, onEditSet, onGoToExercise, onFinish, onDiscard }: { started: boolean; busy: "starting" | "moving" | "finishing" | null; exercises: WorkoutExercise[]; activeSession: WorkoutSession | null; workoutName: string; currentExercise: WorkoutExercise; exerciseDetails: ExerciseCard | undefined; nextExercise: WorkoutExercise | null; currentExerciseIndex: number; totalExercises: number; exerciseSets: WorkoutSetInput[]; completedSets: number; target: RepTarget; kind: ReturnType<typeof equipmentFor>; gym: GymEquipment; suggestion: ReturnType<typeof suggestNext>; oneRepMax: number | null; role: RoleInfo | undefined; catalog: WorkoutExercise[]; recapRows: WorkoutRecapRow[]; onEditPlan: (mode: "add" | "replace", exercise: WorkoutExercise) => Promise<boolean>; message: string | null; onStart: () => void; onCompleteSet: (loadKg: number, repetitions: number, effort: Effort) => Promise<boolean>; onRemoveSet: (setId: string) => Promise<boolean>; onEditSet: (setId: string, loadKg: number, repetitions: number) => Promise<boolean>; onGoToExercise: (index: number) => void; onFinish: () => Promise<boolean>; onDiscard: (() => void) | undefined }): ReactElement {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const workoutVideoRef = useRef<HTMLVideoElement>(null);
  const resumeWorkoutVideo = useRef(false);
  const [restPrefs, setRestPrefs] = useState<RestByEffort>(() => readRestPrefs());
  const [restSeconds, setRestSeconds] = useState(0);
  const [restDeadline, setRestDeadline] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(0);
  const [restEffort, setRestEffort] = useState<Effort | null>(null);
  const [alerts, setAlerts] = useState<AlertPermission>(() => notificationPermission());
  const restRunning = restDeadline !== null;
  // Lo que dice el aviso cuando termina el descanso; se actualiza en cada render.
  const restMessage = useRef({ title: "Descanso terminado", body: "" });
  const pendingSets = Math.max(target.sets - exerciseSets.length, 0);
  restMessage.current = pendingSets > 0 || nextExercise === null
    ? { title: "¡Descanso terminado!", body: `${currentExercise.name}: vamos con la serie ${exerciseSets.length + 1}.` }
    : { title: "¡Descanso terminado!", body: `Seguí con ${nextExercise.name}.` };
  const [setPending, setSetPending] = useState(false);
  const [pickerMode, setPickerMode] = useState<"add" | "replace" | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  const accessory = role?.role === "accessory";
  const restTable = restTableFor(restPrefs, accessory);
  useEffect(() => {
    if (restDeadline === null) return;
    const deadline = restDeadline;
    function refreshRest() {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRestSeconds(remaining);
      if (remaining === 0) {
        setRestDeadline(null);
        setRestEffort(null);
        alertRestEnded(restMessage.current.title, restMessage.current.body);
      }
    }
    const timer = window.setInterval(refreshRest, 200);
    document.addEventListener("visibilitychange", refreshRest);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshRest);
    };
  }, [restDeadline]);

  function startRest(seconds: number, effort: Effort | null = null): void {
    setRestSeconds(seconds);
    setRestTotal(seconds);
    setRestEffort(effort);
    setRestDeadline(Date.now() + seconds * 1000);
  }

  function adjustRest(deltaSeconds: number): void {
    if (restDeadline === null) return;
    const remaining = Math.max(0, Math.ceil((restDeadline - Date.now()) / 1000) + deltaSeconds);
    if (remaining === 0) { skipRest(); return; }
    setRestSeconds(remaining);
    setRestTotal((total) => Math.max(total, remaining));
    setRestDeadline(Date.now() + remaining * 1000);
  }

  function skipRest(): void {
    setRestDeadline(null);
    setRestEffort(null);
  }

  function changeRestPrefs(next: RestByEffort): void {
    setRestPrefs(next);
    saveRestPrefs(next);
  }

  async function enableAlerts(): Promise<void> {
    setAlerts(await requestNotificationPermission());
  }

  function navigate(index: number): void {
    if (setPending || busy !== null || index === currentExerciseIndex) return;
    skipRest();
    onGoToExercise(index);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const actual = activeSession !== null;

  const demonstration = demonstrationFor(currentExercise);
  if (!started) return <div className="screen-stack"><section className="screen-header-row"><div><p className="eyebrow">MODO ENTRENAMIENTO</p><h1>Entrenar</h1><p className="screen-subtitle">Tu sesión queda guardada localmente mientras entrenás.</p></div><span className="offline-badge"><Icon name="bolt" size={14} /> Offline ready</span></section>{message ? <p className="status-line" role="status">{message}</p> : null}<section className="empty-workout-card has-photo"><div className="empty-workout-photo"><img src={routineImages.legs.hero} alt="" width={1200} height={800} decoding="async" /></div><p className="eyebrow">LISTO PARA EMPEZAR</p><h2>Tu próxima sesión está acá.</h2><p>Iniciá una rutina y registrá cada serie sin depender de la conexión.</p><button className="primary-button" type="button" disabled={busy !== null} onClick={onStart}>Comenzar Piernas <Icon name="arrow" size={17} /></button></section><section className="training-principles"><span><Icon name="bolt" size={16} /><b>Offline first</b><small>Guardado inmediato</small></span><span><Icon name="clock" size={16} /><b>Descanso</b><small>Controlá tu ritmo</small></span><span><Icon name="check" size={16} /><b>Progreso</b><small>Serie por serie</small></span></section></div>;
  return <div className="screen-stack workout-screen"><section className="active-workout-header"><div><span className="live-label"><span className="live-dot" /> SESIÓN ACTIVA</span><h1>{workoutName.split(" · ")[0]} <span>{workoutName.includes(" · ") ? `· ${workoutName.split(" · ").slice(1).join(" · ")}` : ""}</span></h1><p className="screen-subtitle">{actual ? "Sesión de tu cuenta" : "Sesión de este dispositivo"} <span className="bullet">•</span> {completedSets} {completedSets === 1 ? "serie" : "series"}</p></div><WorkoutStopwatch /></section>{message ? <p className="status-line" role="status">{message}</p> : null}{exercises.length > 0 && <nav className="workout-exercise-nav" aria-label="Cambiar de ejercicio">
    <button className="ghost-button" type="button" disabled={currentExerciseIndex === 0 || setPending || busy !== null} onClick={() => navigate(currentExerciseIndex - 1)}>Anterior</button>
    <select aria-label="Ejercicio actual" value={currentExerciseIndex} disabled={setPending || busy !== null} onChange={(event) => navigate(Number(event.currentTarget.value))}>
      {exercises.map((exercise, index) => <option key={exercise.id} value={index}>{index + 1}/{totalExercises} · {exercise.name}</option>)}
    </select>
    <button className="ghost-button" type="button" disabled={nextExercise === null || setPending || busy !== null} onClick={() => navigate(currentExerciseIndex + 1)}>Siguiente</button>
  </nav>}
    <div className="workout-session-tools" aria-label="Editar esta sesión">
      <button className="secondary-button" type="button" disabled={setPending || busy !== null} onClick={() => setPickerMode("add")}>Agregar ejercicio</button>
      {currentExercise.id && <button className="secondary-button" type="button" disabled={setPending || busy !== null} onClick={() => setPickerMode("replace")}>Reemplazar ejercicio</button>}
    </div>
    {pickerMode && <WorkoutExercisePicker mode={pickerMode} current={currentExercise} options={catalog} plannedIds={new Set(exercises.map(({ id }) => id))}
      recorded={exerciseSets.length} busy={busy !== null} onClose={() => setPickerMode(null)} onPick={async (exercise) => {
        const saved = await onEditPlan(pickerMode, exercise);
        if (saved) { skipRest(); setPickerMode(null); window.scrollTo({ top: 0 }); }
        return saved;
      }} />}
    {recapOpen && <WorkoutRecap rows={recapRows} busy={busy !== null} onBack={() => setRecapOpen(false)}
      onSelect={(id) => {
        const index = exercises.findIndex((exercise) => exercise.id === id);
        if (index < 0) return;
        setRecapOpen(false);
        navigate(index);
      }}
      onConfirm={() => { void onFinish().then((saved) => { if (!saved) setRecapOpen(false); }); }} />}
    <section className="exercise-log-card">{demonstration ?
    <ExerciseRepetition key={`video-${currentExercise.id}`} demonstration={demonstration} videoRef={workoutVideoRef} compact /> :
    <div className={`exercise-visual exercise-visual-${currentExercise.color}`}><div className="exercise-visual-orbit" aria-hidden="true" /><span className="exercise-visual-kicker">EJERCICIO {String(currentExerciseIndex + 1).padStart(2, "0")} / {String(totalExercises).padStart(2, "0")}</span><Icon name="train" size={36} /><span className="exercise-visual-muscle">{currentExercise.muscle}</span></div>}<div className="exercise-log-heading"><div><span className="exercise-index">{String(currentExerciseIndex + 1).padStart(2, "0")}</span><div><h2>{currentExercise.name}</h2><p>{actual ? "Catálogo oficial" : currentExercise.muscle}</p>{role && <span className={`role-chip is-${role.role}`}>{describeRole(role)}</span>}</div></div><span className="exercise-status">{exerciseSets.length} {exerciseSets.length === 1 ? "serie" : "series"}</span></div>{exerciseDetails && <WorkoutTechnique key={`technique-${exerciseDetails.id}`} education={exerciseDetails.education} onOpen={() => {
      const video = workoutVideoRef.current;
      resumeWorkoutVideo.current = video !== null && !video.paused;
      video?.pause();
      setDetailsOpen(true);
    }} />}{exerciseDetails && detailsOpen && <ExerciseDetails exercise={exerciseDetails} onClose={() => {
      setDetailsOpen(false);
      if (resumeWorkoutVideo.current) void workoutVideoRef.current?.play().catch(() => undefined);
      resumeWorkoutVideo.current = false;
    }} />}
    <SetLogger key={`log-${currentExercise.id}`} exerciseId={currentExercise.id} target={currentExercise.id ? target : { ...target, sets: 0 }} kind={kind} unit={setUnitFor(currentExercise)} gym={gym} suggestion={suggestion} oneRepMax={oneRepMax} sets={exerciseSets} disabled={!currentExercise.id || busy !== null} rest={{ running: restRunning, seconds: restSeconds, total: restTotal, effort: restEffort, onAdjust: adjustRest, onSkip: skipRest, alerts, onEnableAlerts: () => void enableAlerts() }} restByEffort={restTable} onComplete={async (loadKg, repetitions, effort) => {
      setSetPending(true);
      try {
        primeRestSound();
        const saved = await onCompleteSet(loadKg, repetitions, effort);
        if (saved) startRest(restSecondsFor(effort, restPrefs, accessory), effort);
        return saved;
      } finally {
        setSetPending(false);
      }
    }} onRemove={async (setId) => {
      setSetPending(true);
      try { return await onRemoveSet(setId); }
      finally { setSetPending(false); }
    }} onEdit={async (setId, weight, repetitions) => {
      setSetPending(true);
      try { return await onEditSet(setId, weight, repetitions); }
      finally { setSetPending(false); }
    }} next={currentExerciseIndex < totalExercises - 1 && nextExercise !== null ? { name: nextExercise.name, onGo: () => navigate(currentExerciseIndex + 1) } : undefined} />
    {!restRunning && <WorkoutRest prefs={restPrefs} accessory={accessory} alerts={alerts} onChange={changeRestPrefs} onStart={(effort) => { primeRestSound(); startRest(restSecondsFor(effort, restPrefs, accessory), effort); }} onEnableAlerts={() => void enableAlerts()} />}
    <button className="secondary-button finish-button" type="button" disabled={setPending || busy !== null} onClick={() => setRecapOpen(true)}>Revisar y finalizar</button>
    {onDiscard && <button className={`text-button discard-button ${confirmDiscard ? "is-confirming" : ""}`} type="button" disabled={setPending || busy !== null} onClick={() => { if (confirmDiscard) onDiscard(); else setConfirmDiscard(true); }} onBlur={() => setConfirmDiscard(false)}>{confirmDiscard ? "¿Seguro? Tocá de nuevo para descartar sin guardar" : "Descartar sesión"}</button>}</section>{currentExerciseIndex < totalExercises - 1 && nextExercise !== null ? <button className="next-exercise-card" type="button" disabled={setPending || busy !== null} onClick={() => navigate(currentExerciseIndex + 1)}><span className="card-kicker">SIGUIENTE EJERCICIO</span><div><h2>{nextExercise.name}</h2><p>Podés pasar ahora y volver después.</p></div><Icon name="chevron" size={18} /></button> : <section className="next-exercise-card is-complete"><span className="card-kicker">FIN DE LA LISTA</span><div><h2>Último ejercicio de la sesión</h2><p>Podés volver a cualquier ejercicio antes de finalizar.</p></div></section>}</div>;
}

function formatWorkoutTime(seconds: number): string {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

const restRows: ReadonlyArray<{ effort: Effort; label: string; hint: string }> = [
  { effort: "easy", label: "Sobraban", hint: "3+ en reserva" },
  { effort: "ok", label: "Justo", hint: "1 o 2 en reserva" },
  { effort: "hard", label: "Al límite", hint: "no salía otra" },
];

/** Descanso automático: el tiempo sale de cómo marcaste la serie. Cerrado ocupa una sola fila. */
function WorkoutRest({ prefs, accessory, alerts, onChange, onStart, onEnableAlerts }: {
  prefs: RestByEffort; accessory: boolean; alerts: AlertPermission; onChange: (next: RestByEffort) => void; onStart: (effort: Effort) => void; onEnableAlerts: () => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const changed = restRows.some((row) => prefs[row.effort] !== defaultRestByEffort[row.effort]);
  const table = restTableFor(prefs, accessory);

  function step(effort: Effort, delta: number): void {
    onChange({ ...prefs, [effort]: Math.min(REST_MAX_SECONDS, Math.max(REST_MIN_SECONDS, prefs[effort] + delta)) });
  }

  return <section className={`rest-card rest-auto ${open ? "is-open" : ""}`} aria-label="Descanso entre series">
    <button className="rest-auto-toggle" type="button" aria-expanded={open} aria-controls="workout-rest-settings" onClick={() => setOpen(!open)}>
      <span className="rest-icon" aria-hidden="true"><Icon name="clock" size={18} /></span>
      <span className="rest-auto-copy"><span className="card-kicker">DESCANSO AUTOMÁTICO{accessory ? " · ACCESORIO" : ""}</span><span className="rest-auto-values">{restRows.map((row) => <span key={row.effort}><i className={`sl-effort-dot is-${row.effort}`} aria-hidden="true" />{formatRest(table[row.effort])}</span>)}</span></span>
      <Icon name={open ? "up" : "down"} size={16} />
    </button>
    <div className="rest-settings" id="workout-rest-settings" hidden={!open}>
      <p className="rest-auto-help">Al guardar una serie, el descanso arranca solo según cómo te salió. Cuanto más cerca del límite, más tiempo necesitás para rendir igual en la siguiente.{accessory ? ` Este ejercicio es accesorio: descansa un 30 % menos (${restRows.map((row) => formatRest(table[row.effort])).join(" · ")}).` : " En los accesorios descansa un 30 % menos."}</p>
      {restRows.map((row) => <div className="rest-auto-row" key={row.effort}>
        <span><i className={`sl-effort-dot is-${row.effort}`} aria-hidden="true" /><strong>{row.label}</strong><small>{row.hint}</small></span>
        <div className="rest-auto-stepper">
          <button type="button" onClick={() => step(row.effort, -15)} disabled={prefs[row.effort] <= REST_MIN_SECONDS} aria-label={`Restar 15 segundos a ${row.label}`}><Icon name="minus" size={15} /></button>
          <output aria-live="polite">{formatRest(prefs[row.effort])}</output>
          <button type="button" onClick={() => step(row.effort, 15)} disabled={prefs[row.effort] >= REST_MAX_SECONDS} aria-label={`Sumar 15 segundos a ${row.label}`}><Icon name="plus" size={15} /></button>
        </div>
        <button type="button" className="rest-auto-start" onClick={() => onStart(row.effort)} aria-label={`Iniciar descanso de ${formatRest(table[row.effort])}`}>
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 2.5v11L13 8z" /></svg>
        </button>
      </div>)}
      <div className="rest-auto-footer">
        {alerts === "default" && <button type="button" className="rest-toggle" onClick={onEnableAlerts}>Activar aviso al terminar</button>}
        {alerts === "granted" && <span className="rest-auto-note">Aviso activado: vibra y notifica aunque salgas de la app.</span>}
        {alerts === "denied" && <span className="rest-auto-note">Las notificaciones están bloqueadas para FORMA en el navegador. Igual vibra con la app abierta.</span>}
        {alerts === "unsupported" && <span className="rest-auto-note">Este navegador no permite notificaciones. Instalá FORMA en la pantalla de inicio para recibirlas.</span>}
        {changed && <button type="button" className="sl-text-button" onClick={() => onChange(defaultRestByEffort)}>Volver a 2:00 · 3:30 · 5:00</button>}
      </div>
    </div>
  </section>;
}

function WorkoutStopwatch(): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [clock, setClock] = useState(0);

  useEffect(() => {
    if (startedAt === null) return;
    const update = () => setClock(Date.now());
    const timer = window.setInterval(update, 200);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [startedAt]);

  const seconds = Math.floor((elapsed + (startedAt === null ? 0 : Math.max(0, clock - startedAt))) / 1000);
  return <>
    <button className="round-action stopwatch-trigger" type="button" aria-label="Abrir cronómetro" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Icon name="clock" size={21} /></button>
    <dialog ref={dialog} className="workout-stopwatch" aria-label="Cronómetro">
      <div className="stopwatch-heading"><h2>Cronómetro</h2><button className="close-button" type="button" aria-label="Cerrar cronómetro" onClick={() => dialog.current?.close()}>×</button></div>
      <strong role="timer">{formatWorkoutTime(seconds)}</strong>
      <div className="stopwatch-actions">
        <button className="primary-button" type="button" onClick={() => {
          const now = Date.now();
          if (startedAt === null) {
            setClock(now);
            setStartedAt(now);
          } else {
            setElapsed(elapsed + Math.max(0, now - startedAt));
            setStartedAt(null);
          }
        }}>{startedAt === null ? elapsed > 0 ? "Continuar" : "Iniciar" : "Pausar"}</button>
        <button className="secondary-button" type="button" onClick={() => { setStartedAt(null); setElapsed(0); }}>Reiniciar</button>
      </div>
    </dialog>
  </>;
}

function RoutineDetail({ routine, targetDefaults, catalogExercises, activeWorkoutName, starting, onClose, onStart, onEdit }: { activeWorkoutName: string | null; starting: boolean; routine: RoutineSummary; targetDefaults: (exerciseId: string) => RepTarget; catalogExercises: ApiExercise[]; onClose: () => void; onStart: () => void; onEdit: (() => void) | undefined }): ReactElement {
  const heroImage = routineImageFor(routine);
  const activeExercises = routine.api?.exercises.filter((item) => item.status === "active").sort((a, b) => a.position - b.position) ?? [];
  const planned = routine.demoPlan ? buildWorkoutExercises(routine, null, targetDefaults) : [];
  const names = routine.demoPlan ? planned.map((exercise) => exercise.name) : activeExercises.length > 0 ? activeExercises.map((item) => catalogExercises.find((exercise) => exercise.id === item.exerciseId)?.name ?? "Ejercicio oficial") : ["Sentadilla con barra", "Prensa inclinada", "Peso muerto rumano", "Extensión de piernas"];
  return <div className="drawer-layer" role="presentation" onClick={onClose}><section className={`routine-detail routine-detail-${routine.accent}`} role="dialog" aria-modal="true" aria-labelledby="routine-detail-title" onClick={(event) => event.stopPropagation()}><div className={`routine-detail-hero ${heroImage ? "has-photo" : ""}`}>{heroImage ? <img className="routine-detail-photo" src={heroImage.hero} alt="" width={1200} height={800} decoding="async" /> : null}<button className="close-button routine-detail-close" type="button" onClick={onClose} aria-label="Cerrar detalle">×</button>{heroImage ? <span className="routine-detail-chip">{routine.muscleGroup}</span> : <div className="routine-detail-art"><Icon name="train" size={39} /><span>{routine.muscleGroup}</span></div>}<span className="card-kicker">{routine.note.toUpperCase()}</span><h2 id="routine-detail-title">{routine.name}</h2><p>{routine.detail}</p></div><div className="routine-detail-body"><div className="routine-detail-stats"><span><strong>{names.length}</strong><small>ejercicios</small></span>{!routine.demoPlan && <span><strong>52</strong><small>minutos</small></span>}<span><strong>{routine.progress || "—"}</strong><small>{routine.progress ? "% completado" : "progreso"}</small></span></div><div className="section-heading compact"><div><p className="eyebrow">ESTRUCTURA</p><h3>Tu sesión</h3></div><span className="detail-session-note">{routine.progress > 0 ? "En progreso" : "Lista"}</span></div><div className="routine-exercise-list">{(routine.demoPlan ? names : names.slice(0, 6)).map((name, index) => <div className="routine-exercise-row" key={`${name}-${index}`}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{name}</strong><small>{routine.demoPlan ? planLine(planned[index], targetDefaults) : index === 0 ? "Principal · 4 series" : "Accesorio · 3 series"}</small></div><Icon name="chevron" size={16} /></div>)}</div><div className="routine-detail-actions">{activeWorkoutName !== null && <p>Ya estás entrenando: {activeWorkoutName}.</p>}<button className="primary-button full-button" type="button" disabled={starting} onClick={onStart}>{activeWorkoutName !== null ? "Retomar entrenamiento" : starting ? "Iniciando…" : "Comenzar sesión"} <Icon name="arrow" size={17} /></button>{onEdit ? <button className="secondary-button full-button" type="button" onClick={onEdit}>Editar estructura</button> : null}</div>{routine.demoPlan?.description && <p>{routine.demoPlan.description}</p>}<p className="security-note">{routine.demoPlan ? "Plan de prueba guardado en este dispositivo." : "La estructura de la rutina se modifica online. El registro de cada serie se guarda localmente durante el entrenamiento."}</p></div></section></div>;
}

function ExercisesView({ query, onQueryChange, exercises, loading, message, source }: { query: string; onQueryChange: (value: string) => void; exercises: ExerciseCard[]; loading: boolean; message: string | null; source: "demo" | "api" }): ReactElement { const [selected, setSelected] = useState<ExerciseCard | null>(null); const [group, setGroup] = useState<MuscleGroup | "Todos">("Todos"); const shown = group === "Todos" ? exercises : exercises.filter((exercise) => muscleGroupFor(exercise) === group); return <div className="screen-stack"><section className="screen-header-row"><div><p className="eyebrow">BIBLIOTECA OFICIAL</p><h1>Ejercicios</h1><p className="screen-subtitle">Técnica, objetivos y errores frecuentes en una sola ficha.</p></div><button className="round-action" type="button" aria-label="Agregar ejercicio"><Icon name="plus" size={20} /></button></section><div className="catalog-meta"><span className={source === "api" ? "live-label" : "demo-label"}>{source === "api" ? "Catálogo online" : "Datos demo"}</span>{loading ? <span className="muted">Actualizando…</span> : null}</div>{message ? <p className="form-error" role="alert">{message}</p> : null}<label className="search-field"><Icon name="search" size={18} /><input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Buscar ejercicio o músculo" /></label><div className="filter-row" role="group" aria-label="Filtrar por grupo muscular">{(["Todos", ...muscleGroups] as const).map((item) => <button key={item} className={`filter-chip ${group === item ? "is-selected" : ""}`} type="button" aria-pressed={group === item} onClick={() => setGroup(item)}>{item}</button>)}</div><div className="exercise-library-list">{shown.map((exercise) => <button className="library-exercise" type="button" key={exercise.id} onClick={() => setSelected(exercise)}>{exercisePhotoFor(demonstrationFor(exercise)) ? <img className="exercise-avatar exercise-photo" src={exercisePhotoFor(demonstrationFor(exercise))} alt="" width={240} height={240} loading="lazy" decoding="async" /> : <span className={`exercise-avatar avatar-${exercise.color}`}><Icon name="train" size={20} /></span>}<span className="library-exercise-copy"><strong>{exercise.name}</strong><small>{exercise.muscle}</small>{(() => { const role = roleFor(exercise); return role && <span className={`role-chip is-${role.role}`}>{describeRole(role)}</span>; })()}</span><span className="exercise-rank">{exercise.rank}<Icon name="chevron" size={15} /></span></button>)}</div>{shown.length === 0 ? <p className="empty-search">No encontramos ejercicios con ese filtro. Probá con otro grupo o borrá la búsqueda.</p> : null}{selected ? <ExerciseDetails exercise={selected} onClose={() => setSelected(null)} /> : null}</div>; }

/** Guía rápida plegada: una sola fila hasta que la abrís, así la pantalla no se alarga. */
function WorkoutTechnique({ education, onOpen }: { education: ExerciseEducation; onOpen: () => void }): ReactElement {
  const [open, setOpen] = useState(false);
  const instructions = education.instructions.trim();
  const summary = instructions.match(/^.+?[.!?](?:\s+.+?[.!?])?(?=\s|$)/u)?.[0] ?? instructions;

  return <section className={`workout-technique-panel ${open ? "is-open" : ""}`} aria-label="Guía rápida del ejercicio">
    <div className="workout-technique-bar">
      <button type="button" className="workout-technique-toggle" aria-expanded={open} aria-controls="workout-technique-body" onClick={() => setOpen(!open)}>Cómo hacerlo <Icon name={open ? "up" : "down"} size={14} /></button>
      <button className="secondary-button workout-technique" type="button" onClick={onOpen}>Ver técnica</button>
    </div>
    <div id="workout-technique-body" hidden={!open}>
      <p>{summary}</p>
      {education.commonMistakes.length > 0 && <details>
        <summary>Errores frecuentes</summary>
        <ul>{education.commonMistakes.map((item, index) => <li key={index}>{item}</li>)}</ul>
      </details>}
    </div>
  </section>;
}

function ExerciseDetails({ exercise, onClose }: { exercise: ExerciseCard; onClose: () => void }): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const info = exercise.education;
  const demonstration = demonstrationFor(exercise);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog
    ref={dialogRef}
    className="exercise-details"
    aria-labelledby="exercise-detail-title"
    onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}
  >
    <header className="drawer-header exercise-details-header">
      <div><p className="eyebrow">{info.difficulty} · {info.equipment}</p><h2 id="exercise-detail-title">{exercise.name}</h2></div>
      <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar ficha">×</button>
    </header>
    {demonstration === "squat" && <SquatPreview />}
    {demonstration && demonstration !== "squat" && <section className="squat-preview" aria-label={`Demostración de ${exercise.name.toLocaleLowerCase("es")}`}>
      <p className="exercise-detail-kicker">ANIMACIÓN 3D · SE REPRODUCE AUTOMÁTICAMENTE</p>
      <ExerciseRepetition demonstration={demonstration} showViewControls muscles={[...info.targetMuscles, ...info.secondaryMuscles]} />
    </section>}
    {(() => { const role = roleFor(exercise); return role && <DetailSection title="Tipo de ejercicio"><p><span className={`role-chip is-${role.role}`}>{describeRole(role)}</span></p><p>{role.role === "accessory" && role.focus === "grip" ? "Acarreo pesado que cansa el agarre y el core. Va al final de la sesión, para no llegar con las manos cansadas a los básicos." : roleHint[role.role]}</p></DetailSection>; })()}
    <DetailSection title="Ejecución técnica"><p>{info.instructions}</p></DetailSection>
    <DetailSection title="Músculos principales"><div className="tag-list">{info.targetMuscles.map((item) => <span key={item}>{item}</span>)}</div></DetailSection>
    <DetailSection title="Músculos secundarios"><div className="tag-list muted-tags">{info.secondaryMuscles.map((item) => <span key={item}>{item}</span>)}</div></DetailSection>
    <DetailSection title="Errores frecuentes"><ul>{info.commonMistakes.map((item) => <li key={item}>{item}</li>)}</ul></DetailSection>
    <DetailSection title="Seguridad"><ul className="safety-list">{info.safetyNotes.map((item) => <li key={item}>{item}</li>)}</ul></DetailSection>
    <p className="security-note">La ficha es educativa y no reemplaza una evaluación individual.</p>
  </dialog>;
}

function DetailSection({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return <section className="detail-section"><h3 className="eyebrow">{title}</h3>{children}</section>;
}

type ProfileDrawerProps = { session: Session | null; serverUser: ApiUser | null; authLoading: boolean; authBusy: boolean; authMessage: string | null; serverIdentityLoading: boolean; serverIdentityMessage: string | null; email: string; password: string; supabaseConfigured: boolean; online: boolean; mode: "signin" | "signup"; signUpName: string; signUpSex: AthleteSex | null; athlete: Athlete | null; gym: GymEquipment; cloud: CloudStatus; onCloudSync: () => void; onCloudAdopt: () => void; onGymChange: (gym: GymEquipment) => void; onModeChange: (mode: "signin" | "signup") => void; onSignUpNameChange: (value: string) => void; onSignUpSexChange: (value: AthleteSex) => void; onOpenRanking: () => void; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onEmailChange: (value: string) => void; onPasswordChange: (value: string) => void; onSignOut: () => void };
function ProfileDrawer({ session, serverUser, authLoading, authBusy, authMessage, serverIdentityLoading, serverIdentityMessage, email, password, supabaseConfigured, online, mode, signUpName, signUpSex, athlete, gym, cloud, onCloudSync, onCloudAdopt, onGymChange, onModeChange, onSignUpNameChange, onSignUpSexChange, onOpenRanking, onClose, onSubmit, onEmailChange, onPasswordChange, onSignOut }: ProfileDrawerProps): ReactElement {
  const signup = mode === "signup";
  const displayName = athlete?.displayName ?? (typeof session?.user.user_metadata.display_name === "string" ? session.user.user_metadata.display_name : null);
  return <div className="drawer-layer" role="presentation" onClick={onClose}><div className="profile-drawer" role="dialog" aria-modal="true" aria-labelledby="profile-title" onClick={(event) => event.stopPropagation()}>
    <div className="drawer-header"><div><p className="eyebrow">CUENTA</p><h2 id="profile-title">Tu perfil</h2></div><button className="close-button" type="button" onClick={onClose} aria-label="Cerrar perfil">×</button></div>
    {authLoading ? <p className="muted">Comprobando sesión…</p> : null}
    {!authLoading && session !== null ? <div className="profile-authenticated">
      <div className="profile-large-avatar">{(displayName ?? session.user.email ?? "F").slice(0, 1).toUpperCase()}</div>
      <h3>{displayName ?? session.user.email ?? "Atleta FORMA"}</h3>
      <p className="muted">{session.user.email}</p>
      {serverIdentityLoading ? <p className="muted">Validando identidad interna…</p> : null}
      {serverUser !== null ? <p className="server-identity">Identidad FORMA validada · {serverUser.role}</p> : null}
      {serverIdentityMessage !== null ? <p className="form-error" role="alert">{serverIdentityMessage}</p> : null}
      <div className="profile-ranking">
        <p>{athlete?.enabled ? `Aparecés en el ranking como ${athlete.displayName}, en la tabla de ${athlete.sex === "F" ? "mujeres" : "hombres"}.` : "Todavía no aparecés en el ranking."}</p>
        <button className="secondary-button" type="button" onClick={onOpenRanking}>{athlete?.enabled ? "Ver ranking" : "Sumarme al ranking"}</button>
      </div>
      <CloudSyncCard status={cloud} online={online} onSync={onCloudSync} onAdopt={onCloudAdopt} />
      <button className="secondary-button" type="button" onClick={onSignOut} disabled={authBusy}><Icon name="logout" size={16} /> {authBusy ? "Cerrando…" : "Cerrar sesión"}</button>
    </div> : null}
    {!authLoading && session === null ? <form className="drawer-auth-form" onSubmit={onSubmit}>
      <div className="auth-intro"><h3>{signup ? "Creá tu cuenta" : "Entrá a FORMA"}</h3><p className="muted">{signup ? "Con tu cuenta, tus entrenamientos y rutinas quedan guardados en la nube y tus mejores marcas entran al ranking." : "Entrá para recuperar tus entrenamientos en este teléfono y ver tu lugar en el ranking."}</p></div>
      <div className="segmented-control auth-mode" role="group" aria-label="Tipo de acceso">
        <button type="button" className={!signup ? "is-selected" : undefined} aria-pressed={!signup} onClick={() => onModeChange("signin")}>Entrar</button>
        <button type="button" className={signup ? "is-selected" : undefined} aria-pressed={signup} onClick={() => onModeChange("signup")}>Crear cuenta</button>
      </div>
      {signup ? <>
        <label>Nombre visible en el ranking<input autoComplete="nickname" value={signUpName} onChange={(event) => onSignUpNameChange(event.target.value)} maxLength={40} required /></label>
        <fieldset className="rk-sex-pick"><legend>Tabla del ranking</legend>
          {(["M", "F"] as const).map((value) => <label key={value} className={signUpSex === value ? "is-on" : undefined}><input type="radio" name="signup-sex" checked={signUpSex === value} onChange={() => onSignUpSexChange(value)} />{value === "M" ? "Hombres" : "Mujeres"}</label>)}
        </fieldset>
      </> : null}
      <label>Correo<input type="email" autoComplete="email" value={email} onChange={(event) => onEmailChange(event.target.value)} required /></label>
      <label>Contraseña<input type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} value={password} onChange={(event) => onPasswordChange(event.target.value)} required />{signup ? <small className="field-hint">Al menos 8 caracteres.</small> : null}</label>
      <button className="primary-button full-button" type="submit" disabled={authBusy || !supabaseConfigured || !online}>{authBusy ? (signup ? "Creando cuenta…" : "Entrando…") : signup ? "Crear cuenta" : "Entrar"}</button>
      {!supabaseConfigured ? <p className="security-note">Configurá las variables VITE_SUPABASE_* para habilitar este entorno.</p> : !online ? <p className="security-note">Necesitás conexión para entrar o crear tu cuenta.</p> : null}
      {authMessage !== null ? <p className={/correo a/.test(authMessage) ? "auth-success" : "form-error"} role={/correo a/.test(authMessage) ? "status" : "alert"}>{authMessage}</p> : null}
    </form> : null}
    <BackupCard cloudActive={session !== null && cloud.state !== "other-account" && cloud.state !== "unavailable"} />
    <GymSettings gym={gym} onChange={onGymChange} />
    <OfflineMediaCard online={online} />
    <div className="drawer-footer"><span>FORMA</span><span>v0.2</span></div>
  </div></div>;
}

/** Perfil → estado del guardado en la nube. */
function CloudSyncCard({ status, online, onSync, onAdopt }: { status: CloudStatus; online: boolean; onSync: () => void; onAdopt: () => void }): ReactElement | null {
  if (status.state === "signed-out") return null;
  const last = "lastSyncAt" in status && status.lastSyncAt ? `Último guardado: ${relativeDay(status.lastSyncAt)}, ${new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" }).format(new Date(status.lastSyncAt))}.` : null;
  let tone: "ok" | "busy" | "warn" = "ok";
  let text: string;
  if (status.state === "ok") text = "Tus entrenamientos, rutinas y nutrición están guardados en tu cuenta.";
  else if (status.state === "syncing") { tone = "busy"; text = "Guardando en tu cuenta…"; }
  else if (status.state === "offline" || !online) { tone = "warn"; text = "Sin conexión. Lo nuevo queda en el teléfono y se guarda en tu cuenta cuando vuelva internet."; }
  else if (status.state === "error") { tone = "warn"; text = `${status.message} Tus datos siguen en el teléfono.`; }
  else if (status.state === "unavailable") { tone = "warn"; text = "El guardado en la nube todavía no está habilitado. Por ahora tus datos quedan en este teléfono."; }
  else { tone = "warn"; text = `Los datos de este teléfono están unidos a otra cuenta${status.linkedEmail ? ` (${status.linkedEmail})` : ""}. Para no mezclar entrenamientos, no se guardan en esta.`; }
  return <section className={`cloud-card is-${tone}`} aria-labelledby="cloud-title" aria-live="polite">
    <h3 id="cloud-title"><span className="cloud-dot" aria-hidden="true" />Guardado en la nube</h3>
    <p className="security-note">{text}</p>
    {last && status.state !== "other-account" ? <p className="backup-last">{last}</p> : null}
    {status.state === "other-account"
      ? <button type="button" className="secondary-button" onClick={onAdopt} disabled={!online}>Sumar los datos de este teléfono a esta cuenta</button>
      : status.state === "error" || status.state === "ok" ? <button type="button" className="secondary-button" onClick={onSync} disabled={!online}>Guardar ahora</button> : null}
  </section>;
}

function SyncRecoveryBanner({ count, onOpen }: { count: number; onOpen: () => void }): ReactElement {
  return <section className="sync-recovery-banner" role="alert"><div><span className="recovery-icon">!</span><div><strong>Hay operaciones que necesitan revisión</strong><p>{count} operación{count === 1 ? "" : "es"} quedó conservada sin sobrescritura automática.</p></div></div><button type="button" onClick={onOpen}>Ver detalles</button></section>;
}

function SyncRecoveryDetails({ operations, onClose }: { operations: SyncOperation[]; onClose: () => void }): ReactElement {
  return <div className="drawer-layer" role="presentation" onClick={onClose}><section className="recovery-drawer" role="dialog" aria-modal="true" aria-labelledby="recovery-title" onClick={(event) => event.stopPropagation()}><div className="drawer-header"><div><p className="eyebrow">SINCRONIZACIÓN</p><h2 id="recovery-title">Revisión necesaria</h2></div><button className="close-button" type="button" onClick={onClose} aria-label="Cerrar detalles">×</button></div><p className="security-note recovery-lead">FORMA conservó tus operaciones locales. No se aplicó una sobrescritura incompatible ni se eliminó información pendiente.</p><div className="recovery-operation-list">{operations.map((operation) => <article className="recovery-operation" key={operation.operationId}><div><strong>{operation.aggregateType === "workout_session" ? "Sesión de entrenamiento" : "Operación local"}</strong><small>{operation.state === "recovery_required" ? "Conflicto pendiente de decisión" : "Operación bloqueada"}</small></div><span>{new Date(operation.createdAt).toLocaleDateString("es-AR")}</span><code>{operation.operationId.slice(0, 8)}…</code></article>)}</div><p className="security-note">La resolución requiere una decisión explícita y no se automatiza en esta versión.</p><button className="secondary-button full-button" type="button" onClick={onClose}>Cerrar</button></section></div>;
}


function RoutinePreview({ routine, onOpen }: { routine: RoutineSummary; onOpen: () => void }): ReactElement { return <button className={`routine-preview routine-preview-${routine.accent}`} type="button" onClick={onOpen}>{routineImageFor(routine) ? <img className="routine-preview-photo" src={routineImageFor(routine)!.thumb} alt="" width={360} height={360} loading="lazy" decoding="async" /> : <span className="routine-preview-icon"><Icon name="bolt" size={18} /></span>}<span><strong>{routine.name}</strong><small>{routine.detail}</small></span><Icon name="chevron" size={17} /></button>; }
/** Series efectivas por grupo muscular desde el lunes (material: al fallo o con 1–2 en reserva). */
type LiveSet = { exerciseId: string; effort?: Effort | undefined };

function EffectiveSetsCard({ counts, live }: { counts: ReturnType<typeof effectiveSetsThisWeek>; live: number }): ReactElement {
  const [helpOpen, setHelpOpen] = useState(false);
  const rows = [...muscleGroups, ...(counts.some((count) => count.group === "Otros") ? ["Otros"] : [])].map((group) => counts.find((count) => count.group === group) ?? { group, effective: 0, easy: 0, unmarked: 0 });
  const total = rows.reduce((sum, row) => sum + row.effective, 0);
  const max = Math.max(...rows.map((row) => row.effective), 1);
  return <section className="chart-card effective-card" aria-labelledby="effective-title">
    <div className="section-heading compact"><div><p className="eyebrow">ESTA SEMANA · DESDE EL LUNES</p><h2 id="effective-title">Series efectivas</h2></div><strong className="effective-total">{total}</strong></div>
    <ul className="effective-rows">{rows.map((row) => <li key={row.group} className={row.effective === 0 ? "is-empty" : undefined}>
      <span className="effective-group">{row.group}</span>
      <span className="effective-bar" aria-hidden="true"><span style={{ width: `${row.effective === 0 ? 0 : Math.max((row.effective / max) * 100, 6)}%` }} /></span>
      <span className="effective-count"><strong>{row.effective}</strong>{row.easy + row.unmarked > 0 ? <small> +{row.easy + row.unmarked}</small> : null}</span>
    </li>)}</ul>
    {live > 0 && <p className="effective-live"><span className="live-dot" aria-hidden="true" /> Incluye {live === 1 ? "1 serie" : `${live} series`} de la sesión en curso</p>}
    <button type="button" className="sl-coach-why" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>¿Qué cuenta como efectiva? <Icon name={helpOpen ? "up" : "down"} size={13} /></button>
    {helpOpen && <p className="effective-help">Una serie es efectiva cuando terminás al fallo o cerca: con 1 o 2 repeticiones en reserva como máximo. En FORMA son las que marcás <b>Justo</b> o <b>Al límite</b>. El número chico (+) son las series que no llegaron: las de <b>Sobraban</b> y las que no tienen marca. Ver qué grupo queda en cero te ayuda a equilibrar la semana.</p>}
  </section>;
}

function ProgressView({ sessions, liveSets = [], exerciseNames: directory }: { sessions: (WorkoutSession & { planName?: string })[] | null; liveSets?: LiveSet[]; exerciseNames: ExerciseDirectory }): ReactElement {
  const { names: exerciseNames, zones } = directory;
  const [mapOpen, setMapOpen] = useState(false);
  if (mapOpen) return <MuscleMapView sessions={sessions ?? []} exercises={zones} onBack={() => {
    setMapOpen(false);
    window.scrollTo({ top: 0 });
  }} />;
  const demo = sessions === null;
  const finished = sessions?.filter((session) => session.status === "finished_local" || session.status === "finished_confirmed") ?? [];
  const recent = finished.filter((session) => session.finishedAt !== null && Date.now() - Date.parse(session.finishedAt) <= 30 * 24 * 60 * 60 * 1000);
  const volume = recent.reduce((total, session) => total + session.sets.reduce((sessionTotal, set) => sessionTotal + setVolumeKg(set), 0), 0);
  const bestSet = finished.flatMap((session) => session.sets).filter((set) => setUnitFor({ id: set.exerciseId }) === "reps").reduce<Omit<WorkoutSetInput, "id"> | null>((best, set) => best === null || set.loadKg > best.loadKg ? { loadKg: set.loadKg, repetitions: set.repetitions } : best, null);
  const weeklyVolumes = buildWeeklyVolumes(finished);
  const maxWeeklyVolume = Math.max(...weeklyVolumes, 1);
  const formatKg = (value: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(value);
  const counted = liveSets.length > 0 ? [...finished, { finishedAt: new Date().toISOString(), sets: liveSets }] : finished;
  const weekCounts = effectiveSetsThisWeek(counted, (exerciseId) => muscleGroupFor({ id: exerciseId, name: exerciseNames[exerciseId] ?? "" }));
  return <div className="screen-stack"><section className="screen-header-row"><div><p className="eyebrow">DATOS DE ENTRENAMIENTO</p><h1>Tu progreso</h1><p className="screen-subtitle">La constancia se ve cuando la medís.</p></div><div className={demo ? "demo-label" : "live-label"}>{demo ? "Datos demo" : "Calculado local"}</div></section>
    <button className="muscle-map-launch" type="button" onClick={() => { setMapOpen(true); window.scrollTo({ top: 0 }); }}>
      <span><strong>Mapa muscular</strong><small>Explorá las series efectivas de cada zona.</small></span><span aria-hidden="true">›</span>
    </button><LevelCard progression={demo ? progressionFromXp(1180, 3) : computeProgression(sessions, Date.now(), (id) => setUnitFor({ id }))} demo={demo} /><section className="progress-hero-card"><div><span className="card-kicker">VOLUMEN TOTAL · ÚLTIMOS 30 DÍAS</span><strong>{demo ? "48.620" : formatKg(volume)} <small>kg</small></strong><p className="positive-change">{demo ? "↗ 18,4% vs. período anterior" : `${recent.length} sesión${recent.length === 1 ? "" : "es"} finalizada${recent.length === 1 ? "" : "s"}`}</p></div><div className="chart-orb"><span>{demo ? "+18%" : `${finished.length} ses.`}</span></div></section>{demo ? null : <EffectiveSetsCard counts={weekCounts} live={liveSets.length} />}<section className="chart-card"><div className="section-heading compact"><div><p className="eyebrow">EVOLUCIÓN</p><h2>Volumen semanal</h2></div><span className="chart-legend"><i /> kg</span></div><div className="bar-chart" role="img" aria-label="Gráfico de volumen semanal">{weeklyVolumes.map((weeklyVolume, index) => <span className={index === weeklyVolumes.length - 1 ? "is-current" : ""} style={{ height: demo ? `${[38, 52, 46, 70, 64, 88, 76][index]}%` : `${Math.max((weeklyVolume / maxWeeklyVolume) * 100, weeklyVolume > 0 ? 8 : 3)}%` }} key={index} />)}</div><div className="chart-labels"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span></div></section><div className="metric-grid progress-metrics"><MetricCard label="Mejor marca" value={demo ? "100 kg" : bestSet === null ? "—" : `${formatKg(bestSet.loadKg)} kg`} detail={demo ? "Sentadilla" : bestSet === null ? "Sin series todavía" : `${bestSet.repetitions} repeticiones`} accent="violet" /><MetricCard label="Sesiones" value={demo ? "16" : String(finished.length)} detail={demo ? "este mes" : "finalizadas"} accent="blue" /></div>{demo ? null : <><ExerciseProgress sessions={sessions} exerciseNames={exerciseNames} />
    {finished.length > 0 && <section aria-label="Entrenamientos guardados">
      <div className="section-heading compact"><h2>Entrenamientos guardados</h2></div>
      {[...finished].sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? "")).slice(0, 5).map((entry) => <div className="quick-start-row" key={entry.id}>
        <div><strong>{entry.planName ?? "Entrenamiento"}</strong><small>{relativeDay(entry.finishedAt ?? entry.createdAt)} · {entry.sets.length} {entry.sets.length === 1 ? "serie" : "series"}</small></div>
        <small>{entry.ownerId === "device" ? "En este dispositivo" : entry.status === "finished_confirmed" ? "Sincronizado" : "Guardado localmente"}</small>
      </div>)}
    </section>}</>}</div>;
}

function LevelCard({ progression, demo }: { progression: Progression; demo: boolean }): ReactElement {
  const number = new Intl.NumberFormat("es-AR");
  const remaining = progression.nextLevelXp === null ? 0 : progression.nextLevelXp - progression.xp;
  return <section className={`level-card level-${progression.level.toLowerCase()}`} aria-label={`Nivel ${progression.level}, ${progression.xp} XP`}>
    <div className="level-badge" aria-hidden="true"><span>{progression.level.slice(0, 1)}</span></div>
    <div className="level-copy">
      <span className="card-kicker">TU NIVEL{demo ? " · DEMO" : ""}</span>
      <strong>{progression.level}</strong>
      <small>{number.format(progression.xp)} XP{progression.activeWeeksStreak > 0 ? ` · racha de ${progression.activeWeeksStreak} semana${progression.activeWeeksStreak === 1 ? "" : "s"}` : ""}{progression.records > 0 ? ` · ${progression.records} récord${progression.records === 1 ? "" : "s"}` : ""}</small>
      <div className="level-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progression.progressPercent} aria-label="Progreso al próximo nivel"><i style={{ width: `${progression.progressPercent}%` }} /></div>
      <small className="level-next">{progression.nextLevel === null ? "Llegaste al nivel máximo." : `Te faltan ${number.format(remaining)} XP para ${progression.nextLevel}.`}</small>
    </div>
  </section>;
}

function buildWeeklyVolumes(sessions: WorkoutSession[]): number[] {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const volumes = Array.from({ length: 7 }, () => 0);
  for (const session of sessions) {
    if (session.finishedAt === null) continue;
    const ageDays = Math.floor((now - Date.parse(session.finishedAt)) / day);
    const bucket = 6 - Math.floor(ageDays / 7);
    if (bucket < 0 || bucket >= volumes.length) continue;
    volumes[bucket] = (volumes[bucket] ?? 0) + session.sets.reduce((total, set) => total + setVolumeKg(set), 0);
  }
  return volumes;
}
function MetricCard({ label, value, detail, accent }: { label: string; value: string; detail: string; accent: string }): ReactElement { return <article className={`metric-card metric-${accent}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>; }
function getClientInstanceId(ownerId: string): string { const key = `forma.client-instance.${ownerId}`; try { const existing = localStorage.getItem(key); if (existing !== null && existing.length > 0) return existing; const created = crypto.randomUUID(); localStorage.setItem(key, created); return created; } catch { return `memory-${ownerId}`; } }
/** Series y rango de un ejercicio de la sesión; lo que falte sale del objetivo del perfil. */
function targetOf(exercise: WorkoutExercise, base: RepTarget): RepTarget {
  return sanitizeTarget({ sets: exercise.targetSets ?? base.sets, repMin: exercise.repMin ?? base.repMin, repMax: exercise.repMax ?? base.repMax }, base, setUnitFor(exercise));
}
function sessionTargetOf(exercise: WorkoutExercise, base: RepTarget): RepTarget {
  const target = targetOf(exercise, base);
  // Al reunir dos ejercicios de una misma sesión, se conserva el total, no el límite del editor de rutinas.
  return exercise.targetSets !== undefined && Number.isSafeInteger(exercise.targetSets) && exercise.targetSets > 10
    ? { ...target, sets: exercise.targetSets } : target;
}
function planLine(exercise: WorkoutExercise | undefined, defaults: (exerciseId: string) => RepTarget): string {
  if (exercise === undefined) return "";
  const target = targetOf(exercise, defaults(exercise.id));
  return `${target.sets} × ${target.repMin}–${target.repMax} ${unitShort(setUnitFor(exercise))} · ${equipmentLabel[equipmentFor(exercise)]}`;
}
type ExerciseDirectory = { names: Record<string, string>; zones: ReadonlyMap<string, MapExercise> };

function exerciseNameMap(exercises: ReadonlyArray<{ id: string; name: string; muscle?: string }>): ExerciseDirectory {
  const complete = [...demoWorkoutExercises, ...exercises];
  return {
    names: Object.fromEntries(complete.map(({ id, name }) => [id, name])),
    zones: new Map(complete.map((exercise) => [exercise.id, { name: exercise.name, zone: mapZoneFor(exercise) }])),
  };
}
function buildWorkoutExercises(routine: RoutineSummary | null, catalogExercises: ApiExercise[] | null, defaults: (exerciseId: string) => RepTarget = (exerciseId) => defaultTargetFor(null, exerciseId)): WorkoutExercise[] {
  if (routine?.demoPlan) {
    const targets = routine.demoPlan.targets ?? {};
    return routine.demoPlan.exerciseIds.flatMap((id) => demoWorkoutExercises.filter((exercise) => exercise.id === id)).map((exercise) => {
      const target = sanitizeTarget(targets[exercise.id], defaults(exercise.id), setUnitFor(exercise));
      return { ...exercise, targetSets: target.sets, repMin: target.repMin, repMax: target.repMax };
    });
  }
  if (routine?.api !== null && routine?.api !== undefined) {
    if (catalogExercises === null || routine.api.exercises.some((item) =>
      item.status === "active" && !catalogExercises.some((exercise) => exercise.id === item.exerciseId && exercise.status === "published"))) return [];
    return routine.api.exercises
      .filter((item) => item.status === "active")
      .sort((left, right) => left.position - right.position)
      .flatMap((item, index) => {
        const exercise = catalogExercises.find((candidate) => candidate.id === item.exerciseId && candidate.status === "published");
        return exercise === undefined ? [] : [{ id: exercise.id, name: exercise.name, targetSets: item.targetSets, muscle: exercise.targetMuscles.join(" · ") || exercise.description || "Ejercicio oficial", color: ["violet", "blue", "green", "orange"][index % 4] ?? "violet" }];
      });
  }
  if (catalogExercises !== null) {
    return catalogExercises
      .filter((exercise) => exercise.status === "published")
      .slice(0, 4)
      .map((exercise, index) => ({ id: exercise.id, name: exercise.name, muscle: exercise.targetMuscles.join(" · ") || exercise.description || "Ejercicio oficial", color: ["violet", "blue", "green", "orange"][index % 4] ?? "violet" }));
  }
  return defaultDemoSession;
}
function difficultyLabel(value: ApiExercise["difficulty"]): string { return value === "beginner" ? "Principiante" : value === "advanced" ? "Avanzado" : "Intermedio"; }
function toAuthMessage(error: unknown): string { if (error !== null && typeof error === "object" && "message" in error) { const message = (error as WebAuthError).message; if (typeof message === "string" && message.length > 0) return message; } return "No se pudo completar la operación de autenticación."; }
function toApiMessage(error: unknown): string { if (error !== null && typeof error === "object" && "message" in error) { const message = (error as { message?: unknown }).message; if (typeof message === "string" && message.length > 0) return message; } return "No se pudo completar la solicitud online."; }
function toErrorMessage(error: unknown, fallback: string): string { return error instanceof Error && error.message.length > 0 ? error.message : fallback; }
