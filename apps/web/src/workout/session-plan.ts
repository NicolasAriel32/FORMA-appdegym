import type { RepTarget } from "../../../../packages/domain/src/overload.js";
import type { StoredExercise } from "../activeSession.js";

type PlanChange = {
  mode: "add" | "replace";
  exercises: readonly StoredExercise[];
  index: number;
  selected: StoredExercise;
  registered: (id: string) => number;
  targetFor: (exercise: StoredExercise) => RepTarget;
};

export type SessionPlanChange = { exercises: StoredExercise[]; index: number; existing: boolean };

function withTarget(exercise: StoredExercise, target: RepTarget): StoredExercise {
  return { ...exercise, targetSets: target.sets, repMin: target.repMin, repMax: target.repMax };
}

/** Una entrada por ejercicio: las series existentes siguen asociadas al ejercicio real. */
export function changeSessionPlan({ mode, exercises, index, selected, registered, targetFor }: PlanChange): SessionPlanChange | null {
  const plan = [...exercises];
  const existingAt = plan.findIndex(({ id }) => id === selected.id);
  if (mode === "add") {
    if (existingAt >= 0) return { exercises: plan, index: existingAt, existing: true };
    return { exercises: [...plan, withTarget(selected, targetFor(selected))], index: plan.length, existing: false };
  }

  const current = plan[index];
  if (!current || current.id === selected.id) return null;
  const logged = registered(current.id);
  const priorTarget = targetFor(current);
  const remaining = Math.max(0, priorTarget.sets - logged);
  const existing = existingAt >= 0 ? plan[existingAt] : undefined;
  const selectedTarget = targetFor(existing ?? selected);
  const remainingTarget = remaining > 0 ? { ...priorTarget, sets: remaining } : selectedTarget;
  const replacement = existing
    ? withTarget(existing, { ...selectedTarget, sets: selectedTarget.sets + remaining })
    : withTarget(selected, remainingTarget);

  const result: StoredExercise[] = [];
  let replacementIndex = -1;
  for (const [position, exercise] of plan.entries()) {
    if (position === existingAt) continue; // Unifica con su entrada anterior sin perder sus propias series.
    if (position !== index) { result.push(exercise); continue; }
    if (logged > 0) result.push(withTarget(current, { ...priorTarget, sets: logged }));
    replacementIndex = result.length;
    result.push(replacement);
  }
  return { exercises: result, index: replacementIndex, existing: existing !== undefined };
}
