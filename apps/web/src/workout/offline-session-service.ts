import {
  addSet,
  removeSet,
  createPreparedSession,
  finishSessionLocally,
  startSession,
  type ExerciseId,
  type SessionId,
  type SetId,
  type UserId,
  type WorkoutSet,
  type WorkoutSession,
  type OfficialExercise,
} from "../../../../packages/domain/src/workout.js";
import {
  createPendingOperation,
  type SyncOperation,
} from "../../../../packages/sync/src/outbox.js";
import {
  persistSessionAndOperation,
  getSession,
  listOutboxOperations,
  type LocalDatabase,
  type WorkoutPlanSnapshot,
} from "../platform/local-db.js";

export type OfflineSessionStartInput = {
  database: LocalDatabase;
  ownerId: UserId;
  sessionId: SessionId;
  operationId: string;
  clientInstanceId: string;
  createdAt: string;
  startedAt: string;
  plan?: Omit<WorkoutPlanSnapshot, "sessionId">;
};

export type OfflineSessionStartResult = {
  session: WorkoutSession;
  operation: SyncOperation;
};

export async function startOfflineWorkoutSession({
  database,
  ownerId,
  sessionId,
  operationId,
  clientInstanceId,
  createdAt,
  startedAt,
  plan,
}: OfflineSessionStartInput): Promise<OfflineSessionStartResult> {
  const session = startSession(
    createPreparedSession(sessionId, ownerId, createdAt),
    ownerId,
    startedAt,
  );
  const operation = createPendingOperation({
    operationId,
    clientInstanceId,
    aggregateType: "workout_session",
    aggregateId: session.id,
    sequence: 0,
    baseRevision: 0,
    contractVersion: "workout-session-v1",
    payload: {
      kind: "workout_session_started",
      startEvidence: "local_time_unverified",
      session,
    },
    createdAt: startedAt,
  });

  await persistSessionAndOperation(database, session, operation, { expectedSession: null, requireNoActiveWorkout: true, ...(plan ? { plan: { ...plan, sessionId } } : {}) });
  return { session, operation };
}

export type OfflineWorkoutSetInput = {
  database: LocalDatabase;
  ownerId: UserId;
  sessionId: SessionId;
  operationId: string;
  clientInstanceId: string;
  setId: SetId;
  exercise: OfficialExercise;
  exerciseId: ExerciseId;
  repetitions: number;
  loadKg: number;
  createdAt: string;
  effort?: "easy" | "ok" | "hard";
};

export async function appendOfflineWorkoutSet({
  database,
  ownerId,
  sessionId,
  operationId,
  clientInstanceId,
  setId,
  exercise,
  exerciseId,
  repetitions,
  loadKg,
  createdAt,
  effort,
}: OfflineWorkoutSetInput): Promise<OfflineSessionStartResult> {
  const current = await getSession(database, sessionId);
  if (current === undefined) throw new Error("local workout session was not found");
  // El esfuerzo queda en el teléfono: el contrato de sincronización workout-session-v1 no lo incluye.
  const set: WorkoutSet = { id: setId, exerciseId, repetitions, loadKg, createdAt };
  const session = addSet(current, ownerId, exercise, effort === undefined ? set : { ...set, effort });
  const operation = createPendingOperation({
    operationId,
    clientInstanceId,
    aggregateType: "workout_session",
    aggregateId: session.id,
    sequence: await nextSequence(database, session.id),
    baseRevision: 0,
    contractVersion: "workout-session-v1",
    payload: { kind: "workout_set_added", sessionId: session.id, set },
    createdAt,
  });
  await persistSessionAndOperation(database, session, operation, { expectedSession: current });
  return { session, operation };
}

export type RemoveOfflineWorkoutSetInput = {
  database: LocalDatabase;
  ownerId: UserId;
  sessionId: SessionId;
  operationId: string;
  clientInstanceId: string;
  setId: SetId;
  removedAt: string;
};

export async function removeOfflineWorkoutSet({
  database,
  ownerId,
  sessionId,
  operationId,
  clientInstanceId,
  setId,
  removedAt,
}: RemoveOfflineWorkoutSetInput): Promise<OfflineSessionStartResult> {
  const current = await getSession(database, sessionId);
  if (current === undefined) throw new Error("local workout session was not found");
  const session = removeSet(current, ownerId, setId);
  const operation = createPendingOperation({
    operationId,
    clientInstanceId,
    aggregateType: "workout_session",
    aggregateId: session.id,
    sequence: await nextSequence(database, session.id),
    baseRevision: 0,
    contractVersion: "workout-session-v1",
    payload: { kind: "workout_set_removed", sessionId: session.id, setId },
    createdAt: removedAt,
  });
  await persistSessionAndOperation(database, session, operation, { expectedSession: current });
  return { session, operation };
}

export type EditOfflineWorkoutSetInput = {
  database: LocalDatabase;
  ownerId: UserId;
  sessionId: SessionId;
  clientInstanceId: string;
  setId: SetId;
  loadKg: number;
  repetitions: number;
};

/** Edita la serie visible sin retirarla antes de que el reemplazo sea duradero. */
export async function editOfflineWorkoutSet({
  database, ownerId, sessionId, clientInstanceId, setId, loadKg, repetitions,
}: EditOfflineWorkoutSetInput): Promise<{ session: WorkoutSession }> {
  const current = await getSession(database, sessionId);
  if (current === undefined) throw new Error("No se encontró la sesión local.");
  // La validación de dominio impide editar otra sesión o una que no esté en curso.
  removeSet(current, ownerId, setId);
  if (!Number.isFinite(loadKg) || loadKg < 0 || !Number.isSafeInteger(repetitions) || repetitions <= 0) {
    throw new Error("Ingresá un peso válido y una cantidad de repeticiones mayor a cero.");
  }
  const original = current.sets.find((set) => set.id === setId)!;
  if (original.loadKg === loadKg && original.repetitions === repetitions) return { session: current };
  const { effort, ...originalOnServer } = original;
  const replacement = { ...originalOnServer, id: crypto.randomUUID() as SetId, loadKg, repetitions };
  const locallyEdited = effort === undefined ? replacement : { ...replacement, effort };
  const session = { ...current, sets: current.sets.map((set) => set.id === setId ? locallyEdited : set) };
  const sequence = await nextSequence(database, session.id);
  const createdAt = new Date().toISOString();
  const operationBase = {
    clientInstanceId, aggregateType: "workout_session", aggregateId: session.id,
    baseRevision: 0, contractVersion: "workout-session-v1", createdAt,
  } as const;
  // Las dos operaciones quedan en una sola transacción IndexedDB; el servidor recibe
  // primero el reemplazo. Si no se acepta, la secuencia impide borrar la serie anterior.
  const addReplacement = createPendingOperation({
    ...operationBase, operationId: crypto.randomUUID(), sequence,
    payload: { kind: "workout_set_added", sessionId: session.id, set: replacement },
  });
  const removeOriginal = createPendingOperation({
    ...operationBase, operationId: crypto.randomUUID(), sequence: sequence + 1,
    payload: { kind: "workout_set_removed", sessionId: session.id, setId },
  });
  await persistSessionAndOperation(database, session, addReplacement, {
    expectedSession: current, operationsAfter: [removeOriginal],
  });
  return { session };
}

export type FinishOfflineWorkoutSessionInput = {
  database: LocalDatabase;
  ownerId: UserId;
  sessionId: SessionId;
  operationId: string;
  clientInstanceId: string;
  finishedAt: string;
};

export async function finishOfflineWorkoutSession({
  database,
  ownerId,
  sessionId,
  operationId,
  clientInstanceId,
  finishedAt,
}: FinishOfflineWorkoutSessionInput): Promise<OfflineSessionStartResult> {
  const current = await getSession(database, sessionId);
  if (current === undefined) throw new Error("local workout session was not found");
  const session = finishSessionLocally(current, ownerId, finishedAt);
  const operation = createPendingOperation({
    operationId,
    clientInstanceId,
    aggregateType: "workout_session",
    aggregateId: session.id,
    sequence: await nextSequence(database, session.id),
    baseRevision: 0,
    contractVersion: "workout-session-v1",
    payload: { kind: "workout_session_finished", sessionId: session.id, finishedAt },
    createdAt: finishedAt,
  });
  await persistSessionAndOperation(database, session, operation, { expectedSession: current });
  return { session, operation };
}

async function nextSequence(database: LocalDatabase, aggregateId: string): Promise<number> {
  const operations = await listOutboxOperations(database);
  return operations
    .filter((operation) => operation.aggregateId === aggregateId)
    .reduce((max, operation) => Math.max(max, operation.sequence + 1), 0);
}
