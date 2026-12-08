import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { indexedDB } from "fake-indexeddb";
import {
  applySyncChanges,
  getOutboxOperation,
  getSession,
  getWorkoutPlan,
  saveWorkoutPlanChange,
  saveWorkoutPosition,
  listSessionsByOwner,
  listOutboxOperations,
  openLocalDatabase,
  persistSessionAndOperation,
} from "../src/platform/local-db.js";
import { appendOfflineWorkoutSet, editOfflineWorkoutSet, finishOfflineWorkoutSession, removeOfflineWorkoutSet, startOfflineWorkoutSession } from "../src/workout/offline-session-service.js";
import type { ExerciseId, SessionId, SetId, UserId } from "../../../packages/domain/src/workout.js";

test("starting a workout offline persists the session and outbox together", async () => {
  const database = await openLocalDatabase(indexedDB, `forma-test-${randomUUID()}`);
  try {
    const plan = { name: "Plan de fuerza", exercises: [{ id: "exercise-2", name: "Remo", muscle: "Espalda", color: "green", targetSets: 4 }] };
    const result = await startOfflineWorkoutSession({
      database,
      ownerId: "user-1" as UserId,
      sessionId: "session-1" as SessionId,
      operationId: "operation-1",
      clientInstanceId: "client-1",
      createdAt: "2026-11-03T10:00:00.000Z",
      startedAt: "2026-11-03T10:01:00.000Z",
      plan,
    });

    assert.equal(result.session.status, "in_progress");
    assert.equal(result.operation.state, "pending");
    assert.equal(result.operation.payload.startEvidence, "local_time_unverified");
    assert.deepEqual(await getSession(database, "session-1"), result.session);
    assert.deepEqual(await getOutboxOperation(database, "operation-1"), result.operation);
    assert.deepEqual(await getWorkoutPlan(database, result.session.id), { ...plan, sessionId: result.session.id });
  } finally {
    database.close();
  }
});

test("offline set and finish commands preserve aggregate ordering", async () => {
  const database = await openLocalDatabase(indexedDB, `forma-test-${randomUUID()}`);
  try {
    await startOfflineWorkoutSession({
      database,
      ownerId: "user-1" as UserId,
      sessionId: "session-1" as SessionId,
      operationId: "operation-1",
      clientInstanceId: "client-1",
      createdAt: "2026-11-03T10:00:00.000Z",
      startedAt: "2026-11-03T10:01:00.000Z",
    });
    const exerciseId = "exercise-1" as ExerciseId;
    await appendOfflineWorkoutSet({
      database,
      ownerId: "user-1" as UserId,
      sessionId: "session-1" as SessionId,
      operationId: "operation-2",
      clientInstanceId: "client-1",
      setId: "set-1" as SetId,
      exercise: { id: exerciseId, status: "published" },
      exerciseId,
      repetitions: 8,
      loadKg: 80,
      createdAt: "2026-11-03T10:02:00.000Z",
    });
    const finished = await finishOfflineWorkoutSession({
      database,
      ownerId: "user-1" as UserId,
      sessionId: "session-1" as SessionId,
      operationId: "operation-3",
      clientInstanceId: "client-1",
      finishedAt: "2026-11-03T10:03:00.000Z",
    });
    assert.equal(finished.session.status, "finished_local");
    assert.deepEqual((await listOutboxOperations(database)).map((operation) => operation.sequence), [0, 1, 2]);
    assert.equal((await getSession(database, "session-1"))?.sets.length, 1);
  } finally {
    database.close();
  }
});


test("concurrent set commands cannot overwrite a committed set", async () => {
  const database = await openLocalDatabase(indexedDB, `forma-test-${randomUUID()}`);
  const ownerId = "user-1" as UserId;
  const sessionId = "session-1" as SessionId;
  const exerciseId = "exercise-1" as ExerciseId;
  const createdAt = "2026-11-03T10:00:00.000Z";
  try {
    const start = { database, ownerId, sessionId, operationId: "start", clientInstanceId: "client-1", createdAt, startedAt: createdAt };
    await startOfflineWorkoutSession(start);
    const input = { database, ownerId, sessionId, clientInstanceId: "client-1", exerciseId, exercise: { id: exerciseId, status: "published" as const }, repetitions: 8, loadKg: 80, createdAt };
    const results = await Promise.allSettled([
      appendOfflineWorkoutSet({ ...input, operationId: "append-1", setId: "set-1" as SetId }),
      appendOfflineWorkoutSet({ ...input, operationId: "append-2", setId: "set-2" as SetId }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    await startOfflineWorkoutSession(start);
    assert.equal((await getSession(database, sessionId))?.sets.length, 1);
    assert.deepEqual((await listOutboxOperations(database)).map((operation) => operation.sequence).sort(), [0, 1]);
  } finally {
    database.close();
  }
});

test("removing a set offline deletes it locally and queues the removal in order", async () => {
  const database = await openLocalDatabase(indexedDB, `forma-test-${randomUUID()}`);
  try {
    const ownerId = "user-1" as UserId;
    const sessionId = "session-1" as SessionId;
    const exerciseId = "exercise-1" as ExerciseId;
    await startOfflineWorkoutSession({ database, ownerId, sessionId, operationId: "operation-1", clientInstanceId: "client-1", createdAt: "2026-11-03T10:00:00.000Z", startedAt: "2026-11-03T10:01:00.000Z" });
    await appendOfflineWorkoutSet({ database, ownerId, sessionId, operationId: "operation-2", clientInstanceId: "client-1", setId: "set-1" as SetId, exercise: { id: exerciseId, status: "published" }, exerciseId, repetitions: 8, loadKg: 80, createdAt: "2026-11-03T10:02:00.000Z" });
    const removed = await removeOfflineWorkoutSet({ database, ownerId, sessionId, operationId: "operation-3", clientInstanceId: "client-1", setId: "set-1" as SetId, removedAt: "2026-11-03T10:03:00.000Z" });
    assert.equal(removed.session.sets.length, 0);
    assert.deepEqual(removed.operation.payload, { kind: "workout_set_removed", sessionId, setId: "set-1" });
    assert.deepEqual((await listOutboxOperations(database)).map((operation) => operation.sequence), [0, 1, 2]);
    assert.equal((await getSession(database, "session-1"))?.sets.length, 0);
    await assert.rejects(() => removeOfflineWorkoutSet({ database, ownerId, sessionId, operationId: "operation-4", clientInstanceId: "client-1", setId: "set-1" as SetId, removedAt: "2026-11-03T10:04:00.000Z" }));
  } finally {
    database.close();
  }
});

test("dos pestañas no crean dos sesiones activas para la misma cuenta", async () => {
  const name = `forma-test-${randomUUID()}`;
  const firstTab = await openLocalDatabase(indexedDB, name);
  const secondTab = await openLocalDatabase(indexedDB, name);
  const time = "2026-12-08T10:00:00Z";
  const ownerId = "user-1" as UserId;
  const start = { ownerId, clientInstanceId: "test", createdAt: time, startedAt: time };
  try {
    const results = await Promise.allSettled([
      startOfflineWorkoutSession({ ...start, database: firstTab, sessionId: "a" as SessionId, operationId: "start-a" }),
      startOfflineWorkoutSession({ ...start, database: secondTab, sessionId: "b" as SessionId, operationId: "start-b" }),
    ]);
    assert.equal(results.filter((value) => value.status === "fulfilled").length, 1);
    const active = (await listSessionsByOwner(firstTab, ownerId))[0]!;
    assert.equal(active.status, "in_progress");
    assert.equal((await listOutboxOperations(firstTab)).length, 1);
    await finishOfflineWorkoutSession({ database: firstTab, ownerId, clientInstanceId: "test", sessionId: active.id, operationId: "finish", finishedAt: time });
    const next = await startOfflineWorkoutSession({ ...start, database: secondTab, sessionId: "c" as SessionId, operationId: "start-c" });
    assert.equal(next.session.status, "in_progress");
  } finally { firstTab.close(); secondTab.close(); }
});

test("saltar y volver conserva la posición tras reabrir, sin tocar series ni sincronización", async () => {
  const name = `forma-test-${randomUUID()}`;
  const database = await openLocalDatabase(indexedDB, name);
  const sessionId = "workout" as SessionId;
  const ownerId = "user" as UserId;
  const time = "2026-12-08T10:00:00Z";
  const plan = { name: "Brazos", exercises: [
    { id: "press", name: "Press francés", muscle: "Tríceps", color: "orange" },
    { id: "curl", name: "Curl de bíceps", muscle: "Bíceps", color: "blue" },
  ] };
  try {
    await startOfflineWorkoutSession({ database, sessionId, ownerId, createdAt: time, startedAt: time, operationId: "start", clientInstanceId: "test", plan });
    await saveWorkoutPosition(database, { ...plan, sessionId }, 1);
    await saveWorkoutPosition(database, { ...plan, sessionId }, 0);
  } finally { database.close(); }
  const reopened = await openLocalDatabase(indexedDB, name);
  try {
    assert.deepEqual(await getWorkoutPlan(reopened, sessionId), { ...plan, sessionId, exerciseIndex: 0 });
    assert.equal((await getSession(reopened, sessionId))?.sets.length, 0);
    assert.equal((await listOutboxOperations(reopened)).length, 1);
  } finally { reopened.close(); }
});

async function setupEditableSession() {
  const database = await openLocalDatabase(indexedDB, `forma-edit-${randomUUID()}`);
  const ownerId = "user" as UserId;
  const sessionId = "session-to-edit" as SessionId;
  const exerciseId = "exercise" as ExerciseId;
  const clientInstanceId = "test";
  const createdAt = "2026-12-08T10:00:00.000Z";
  const startedAt = createdAt;
  const edit = { database, ownerId, sessionId, clientInstanceId, setId: "first" as SetId, repetitions: 9, loadKg: 40 };
  await startOfflineWorkoutSession({ ...edit, operationId: "start", createdAt, startedAt });
  const input = { ...edit, exerciseId, exercise: { id: exerciseId, status: "published" as const } };
  await appendOfflineWorkoutSet({ ...input, operationId: "first-op", repetitions: 8, loadKg: 30, effort: "hard", createdAt });
  await appendOfflineWorkoutSet({ ...input, operationId: "second-op", setId: "second" as SetId, repetitions: 7, loadKg: 32, effort: "ok", createdAt: "2026-12-08T10:02:00.000Z" });
  return { database, edit, createdAt, ownerId, sessionId };
}

test("editar una serie conserva esfuerzo, fecha y posición; sincroniza antes de quitar la original", async () => {
  const { database, edit, createdAt, ownerId, sessionId } = await setupEditableSession();
  try {
    const { session } = await editOfflineWorkoutSet(edit);
    const revised = session.sets[0]!;
    assert.notEqual(revised.id, edit.setId);
    assert.equal(revised.loadKg, 40);
    assert.equal(revised.repetitions, 9);
    assert.equal(revised.createdAt, createdAt);
    assert.equal(revised.effort, "hard");
    assert.equal(session.sets[1]!.id, "second");
    assert.deepEqual(await getSession(database, sessionId), session);

    const pending = (await listOutboxOperations(database)).sort((a, b) => a.sequence - b.sequence);
    assert.deepEqual(pending.map(({ sequence, payload }) => [sequence, payload.kind]), [
      [0, "workout_session_started"], [1, "workout_set_added"], [2, "workout_set_added"],
      [3, "workout_set_added"], [4, "workout_set_removed"],
    ]);
    assert.equal((pending[3]!.payload.set as Record<string, unknown>).effort, undefined);
    assert.equal(pending[4]!.payload.setId, edit.setId);
    await editOfflineWorkoutSet({ ...edit, setId: revised.id });
    assert.equal((await listOutboxOperations(database)).length, 5, "los cambios sin diferencias no generan operaciones");
    // Reproduce los ecos remotos, que no incluyen el esfuerzo y pueden traer la serie original.
    await applySyncChanges(database, {
      scopeId: ownerId, fromCursor: null, nextCursor: "5",
      changes: pending.map((op, i) => ({
        cursor: String(i + 1), changeId: op.operationId, aggregateType: op.aggregateType,
        aggregateId: op.aggregateId, revision: i + 1,
        payload: i > 0 ? op.payload : { kind: "workout_session_started", sessionId, ownerId, createdAt, startedAt: createdAt },
      })),
    });
    assert.deepEqual(await getSession(database, sessionId), session);
  } finally { database.close(); }
});

test("editar rechaza cuentas ajenas, valores inválidos y carreras sin perder la serie", async () => {
  const { database, edit, sessionId } = await setupEditableSession();
  try {
    const before = await getSession(database, sessionId);
    await assert.rejects(editOfflineWorkoutSet({ ...edit, ownerId: "other" as UserId }));
    await assert.rejects(editOfflineWorkoutSet({ ...edit, repetitions: -1 }));
    await assert.rejects(editOfflineWorkoutSet({ ...edit, loadKg: Infinity }));
    assert.deepEqual(await getSession(database, sessionId), before);

    const edits = await Promise.allSettled([editOfflineWorkoutSet(edit), editOfflineWorkoutSet({ ...edit, loadKg: 42 })]);
    assert.equal(edits.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await getSession(database, sessionId))?.sets.length, 2);
    assert.equal((await listOutboxOperations(database)).length, 5);
  } finally { database.close(); }
});

test("si falla la segunda escritura del lote de edición, se revierte todo el lote", async () => {
  const { database, sessionId } = await setupEditableSession();
  try {
    const before = (await getSession(database, sessionId))!;
    const operations = await listOutboxOperations(database);
    const existing = operations[0]!;
    const first = { ...existing, operationId: "new-batch", sequence: 3 };
    const collision = { ...existing, sequence: 4 };
    await assert.rejects(persistSessionAndOperation(database, { ...before, sets: [] }, first, { expectedSession: before, operationsAfter: [collision] }));
    assert.deepEqual(await getSession(database, sessionId), before);
    assert.equal(await getOutboxOperation(database, first.operationId), undefined);
  } finally { database.close(); }
});

test("editar el plan guarda los ejercicios y la posición juntos; una edición vieja no sobrescribe el cambio", async () => {
  const name = `forma-test-${randomUUID()}`;
  const database = await openLocalDatabase(indexedDB, name);
  const sessionId = "active" as SessionId;
  const ownerId = "user" as UserId;
  const time = "2026-12-08T10:00:00Z";
  const press = { id: "press", name: "Press francés", muscle: "Tríceps", color: "orange" };
  const curl = { id: "curl", name: "Curl", muscle: "Bíceps", color: "blue" };
  const plan = { name: "Brazos", exercises: [press] };
  const updated = { ...plan, sessionId, exercises: [press, curl], exerciseIndex: 1 };
  try {
    const { session } = await startOfflineWorkoutSession({ database, sessionId, ownerId, createdAt: time, startedAt: time, operationId: "start", clientInstanceId: "test", plan });
    await saveWorkoutPlanChange(database, session, plan.exercises, updated);
    await assert.rejects(saveWorkoutPlanChange(database, session, plan.exercises, { ...updated, exercises: [curl], exerciseIndex: 0 }), /plan cambió/);
    assert.deepEqual(await getSession(database, sessionId), session);
    assert.equal((await listOutboxOperations(database)).length, 1);
  } finally { database.close(); }
  const reopened = await openLocalDatabase(indexedDB, name);
  try {
    assert.deepEqual(await getWorkoutPlan(reopened, sessionId), updated);
  } finally { reopened.close(); }
});
