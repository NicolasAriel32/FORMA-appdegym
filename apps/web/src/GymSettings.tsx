import { useState } from "react";
import type { ReactElement } from "react";
import type { GymEquipment } from "../../../packages/domain/src/overload.js";
import { defaultGym, formatWeightList, parseWeightList } from "./training.js";

/** "Pesos de mi gimnasio": con esto FORMA solo sugiere pesos que existen de verdad. */
export function GymSettings({ gym, onChange }: { gym: GymEquipment; onChange: (gym: GymEquipment) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  const [dumbbells, setDumbbells] = useState(formatWeightList(gym.dumbbellsKg));
  const [plates, setPlates] = useState(formatWeightList(gym.platesKg));
  const [machine, setMachine] = useState(String(gym.machinePlateKg).replace(".", ","));
  const [message, setMessage] = useState<string | null>(null);

  function save(): void {
    const dumbbellsKg = parseWeightList(dumbbells);
    const platesKg = parseWeightList(plates);
    const machinePlateKg = Number(machine.trim().replace(",", "."));
    if (dumbbellsKg.length === 0 || platesKg.length === 0) { setMessage("Escribí al menos un peso en cada lista, separados con /."); return; }
    if (!Number.isFinite(machinePlateKg) || machinePlateKg <= 0 || machinePlateKg > 50) { setMessage("La placa de las máquinas tiene que pesar entre 0 y 50 kg."); return; }
    const next = { dumbbellsKg, platesKg, machinePlateKg };
    onChange(next);
    setDumbbells(formatWeightList(dumbbellsKg)); setPlates(formatWeightList(platesKg));
    setMessage("Guardado. Las próximas sugerencias usan estos pesos.");
  }

  function reset(): void {
    setDumbbells(formatWeightList(defaultGym.dumbbellsKg)); setPlates(formatWeightList(defaultGym.platesKg)); setMachine(String(defaultGym.machinePlateKg).replace(".", ","));
    onChange(defaultGym); setMessage("Volviste a los pesos de fábrica.");
  }

  return <section className="gym-settings">
    <button type="button" className="gym-settings-toggle" aria-expanded={open} onClick={() => { setOpen(!open); setMessage(null); }}>
      <span><strong>Pesos de mi gimnasio</strong><small>{gym.dumbbellsKg.length} mancuernas · discos de {formatWeightList(gym.platesKg)} kg</small></span>
      <span aria-hidden="true">{open ? "−" : "+"}</span>
    </button>
    {open && <div className="gym-settings-body">
      <p className="security-note">FORMA usa esta lista para sugerirte siempre un peso que exista: la próxima mancuerna, un disco de cada lado o una placa más.</p>
      <label>Mancuernas (kg cada una)<textarea rows={2} value={dumbbells} onChange={(event) => setDumbbells(event.target.value)} /></label>
      <label>Discos para barra y prensa (kg)<input value={plates} onChange={(event) => setPlates(event.target.value)} inputMode="text" /></label>
      <label>Placa de máquinas y poleas (kg)<input value={machine} onChange={(event) => setMachine(event.target.value)} inputMode="decimal" /></label>
      <div className="gym-settings-actions">
        <button type="button" className="primary-button" onClick={save}>Guardar pesos</button>
        <button type="button" className="text-button" onClick={reset}>Restaurar</button>
      </div>
      {message && <p className="muted" role="status">{message}</p>}
    </div>}
  </section>;
}
