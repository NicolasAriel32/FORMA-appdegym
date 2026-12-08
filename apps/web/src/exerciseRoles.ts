// Tipo (básico, secundario, accesorio) y patrón de cada ejercicio del catálogo de FORMA.
// Sigue el material "Ejercicios básicos, secundarios, accesorios y de potencia" (ISFD 18).
import type { Demonstration } from "./ExerciseRepetition.js";
import { demonstrationFor } from "./exerciseCatalog.js";
import { describeRole, type RoleInfo } from "../../../packages/domain/src/exercise-role.js";

export const roleByDemonstration: Record<Demonstration, RoleInfo> = {
  // Rodilla dominante: sentadilla y sus secundarios.
  squat: { role: "basic", pattern: "knee" },
  legpress: { role: "secondary", pattern: "knee" },
  bulgarian: { role: "secondary", pattern: "knee" },
  lunge: { role: "secondary", pattern: "knee" },
  dblsquat: { role: "secondary", pattern: "knee" },
  sissy: { role: "secondary", pattern: "knee" },
  // Cadera dominante: peso muerto y sus secundarios.
  conventional: { role: "basic", pattern: "hip" },
  deadlift: { role: "secondary", pattern: "hip" },
  // Empuje horizontal y vertical.
  bench: { role: "basic", pattern: "hpush" },
  incline: { role: "secondary", pattern: "hpush" },
  ohp: { role: "basic", pattern: "vpush" },
  // Tracción vertical y horizontal (el básico del material es el remo acostado; el remo con barra es su secundario).
  pullup: { role: "basic", pattern: "vpull" },
  pulldown: { role: "secondary", pattern: "vpull" },
  row: { role: "secondary", pattern: "hpull" },
  dbrow: { role: "secondary", pattern: "hpull" },
  cablerow: { role: "secondary", pattern: "hpull" },
  // Accesorios, agrupados por el músculo que aíslan.
  legext: { role: "accessory", focus: "quads", pattern: "knee" },
  legcurl: { role: "accessory", focus: "hamstrings", pattern: "hip" },
  hipthrust: { role: "accessory", focus: "glutes", pattern: "hip" },
  pecdeck: { role: "accessory", focus: "chest", pattern: "hpush" },
  lateral: { role: "accessory", focus: "side-delts" },
  facepull: { role: "accessory", focus: "rear-delts" },
  bbcurl: { role: "accessory", focus: "biceps" },
  dbcurl: { role: "accessory", focus: "biceps" },
  hammer: { role: "accessory", focus: "biceps" },
  skull: { role: "accessory", focus: "triceps" },
  pushdown: { role: "accessory", focus: "triceps" },
};

/** Ejercicios que todavía no tienen animación: su tipo va por id. */
const roleById: Record<string, RoleInfo> = {
  // Acarreo: cansa el agarre y el core, por eso va al final, con los accesorios.
  "demo-farmer": { role: "accessory", focus: "grip" },
};

/** Tipo de un ejercicio por su id demo o por su nombre (sirve también para el catálogo online). */
export function roleFor(exercise: { id: string; name: string }): RoleInfo | undefined {
  const byId = roleById[exercise.id];
  if (byId !== undefined) return byId;
  const key = demonstrationFor(exercise);
  return key === undefined ? undefined : roleByDemonstration[key];
}

export function roleLabelFor(exercise: { id: string; name: string }): string | undefined {
  const info = roleFor(exercise);
  return info === undefined ? undefined : describeRole(info);
}
