import { useEffect, useMemo, useState } from "react";
import type { Effort } from "../../../../packages/domain/src/overload.js";
import { alertRestEnded } from "../restAlert.js";
import { readRunningRest, restRemaining, writeRunningRest, type RunningRest } from "./in-progress-input.js";

export function useWorkoutRest(scope: string | null) {
  const persisted = useMemo(() => readRunningRest(scope), [scope]);
  const [updated, setUpdated] = useState<{ scope: string; rest: RunningRest | null } | null>(null);
  const [now, setNow] = useState(Date.now);
  const rest = scope === null ? null : updated?.scope === scope ? updated.rest : persisted;

  function save(next: RunningRest | null): void {
    if (scope === null) return;
    writeRunningRest(scope, next);
    setUpdated({ scope, rest: next });
    setNow(Date.now());
  }

  useEffect(() => {
    if (rest === null || scope === null) return;
    let ended = false;
    const refresh = () => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (ended || restRemaining(rest, timestamp) > 0) return;
      ended = true;
      writeRunningRest(scope, null);
      setUpdated({ scope, rest: null });
      alertRestEnded("¡Descanso terminado!", "Ya podés seguir con tu entrenamiento.");
    };
    refresh();
    const timer = window.setInterval(refresh, 200);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [scope, rest]);

  return {
    running: rest !== null,
    seconds: rest ? restRemaining(rest, now) : 0,
    total: rest?.total ?? 0,
    effort: rest?.effort ?? null,
    start(seconds: number, effort: Effort | null) {
      save({ deadline: Date.now() + seconds * 1000, total: seconds, effort });
    },
    adjust(delta: number) {
      if (rest === null) return;
      const remaining = restRemaining(rest) + delta;
      save(remaining <= 0 ? null : {
        deadline: rest.deadline + delta * 1000, total: Math.max(rest.total, remaining), effort: rest.effort,
      });
    },
    skip() { save(null); },
  };
}
