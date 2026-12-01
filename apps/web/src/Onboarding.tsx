import { useState } from "react";
import type { ReactElement } from "react";
import { Icon } from "./Icon.js";
import { buildStarterPlans, dayOptions, estimateMinutes, experienceOptions, goalOptions, type Experience, type Goal } from "./firstPlan.js";
import "./onboarding.css";

type Props = {
  initial: { goal: Goal; experience: Experience; days: number } | null;
  onDone: (goal: Goal, experience: Experience, days: number) => void;
  onSkip: () => void;
};

/** Tres preguntas, una por pantalla, y un resumen del plan antes de entrar. */
export function Onboarding({ initial, onDone, onSkip }: Props): ReactElement {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal | null>(initial?.goal ?? null);
  const [experience, setExperience] = useState<Experience | null>(initial?.experience ?? null);
  const [days, setDays] = useState<number | null>(initial?.days ?? null);
  const plans = goal && experience && days ? buildStarterPlans(goal, experience, days) : [];
  const next = () => setStep((value) => value + 1);

  return <div className="onboarding-layer" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
    <div className="onboarding">
      <header className="onboarding-top">
        {step > 0 ? <button className="onboarding-back" type="button" onClick={() => setStep((value) => value - 1)} aria-label="Volver"><Icon name="chevron" size={18} /></button> : <span className="brand-symbol" aria-hidden="true">F</span>}
        <div className="onboarding-dots" aria-label={`Paso ${Math.min(step + 1, 4)} de 4`}>{[0, 1, 2, 3].map((index) => <i key={index} className={index <= step ? "is-on" : ""} />)}</div>
        <button className="onboarding-skip" type="button" onClick={onSkip}>{initial ? "Cancelar" : "Ahora no"}</button>
      </header>

      {step === 0 ? <section className="onboarding-step">
        <p className="eyebrow">ARMEMOS TU PLAN · 1 DE 3</p>
        <h1 id="onboarding-title">¿Qué querés lograr?</h1>
        <p className="screen-subtitle">Con 3 respuestas te armamos la rutina para empezar hoy.</p>
        <div className="onboarding-options">{goalOptions.map((option) =>
          <button key={option.value} type="button" className={`onboarding-option${goal === option.value ? " is-selected" : ""}`} aria-pressed={goal === option.value} onClick={() => { setGoal(option.value); next(); }}>
            <strong>{option.label}</strong><small>{option.detail}</small>
          </button>)}
        </div>
      </section> : null}

      {step === 1 ? <section className="onboarding-step">
        <p className="eyebrow">ARMEMOS TU PLAN · 2 DE 3</p>
        <h1 id="onboarding-title">¿Cuánto venís entrenando?</h1>
        <p className="screen-subtitle">Si estás empezando, el plan usa más máquinas, que son más fáciles de aprender.</p>
        <div className="onboarding-options">{experienceOptions.map((option) =>
          <button key={option.value} type="button" className={`onboarding-option${experience === option.value ? " is-selected" : ""}`} aria-pressed={experience === option.value} onClick={() => { setExperience(option.value); next(); }}>
            <strong>{option.label}</strong><small>{option.detail}</small>
          </button>)}
        </div>
      </section> : null}

      {step === 2 ? <section className="onboarding-step">
        <p className="eyebrow">ARMEMOS TU PLAN · 3 DE 3</p>
        <h1 id="onboarding-title">¿Cuántos días por semana podés ir?</h1>
        <p className="screen-subtitle">Elegí los que puedas sostener. Mejor pocos y seguidos que muchos y cortados.</p>
        <div className="onboarding-days">{dayOptions.map((value) =>
          <button key={value} type="button" className={`onboarding-day${days === value ? " is-selected" : ""}`} aria-pressed={days === value} onClick={() => { setDays(value); next(); }}>
            <strong>{value}</strong><small>días</small>
          </button>)}
        </div>
      </section> : null}

      {step === 3 && goal && experience && days ? <section className="onboarding-step">
        <p className="eyebrow">TU PLAN ESTÁ LISTO</p>
        <h1 id="onboarding-title">{days} días por semana</h1>
        <p className="screen-subtitle">{plans.length === 1 ? "Hacés la misma rutina de cuerpo completo cada vez que vas." : "Alternás tren inferior y tren superior: un día cada uno."} {plans[0]!.description}</p>
        <div className="onboarding-plans">{plans.map((plan, index) =>
          <article key={plan.name} className="onboarding-plan">
            <span className="card-kicker">{plans.length === 1 ? "CADA DÍA" : `DÍA ${String.fromCharCode(65 + index)}`}</span>
            <strong>{plan.name}</strong>
            <small>{plan.exerciseIds.length} ejercicios · ~{estimateMinutes(plan.exerciseIds.length)} min</small>
          </article>)}
        </div>
        <button className="primary-button full-button" type="button" onClick={() => onDone(goal, experience, days)}>Ver mi inicio <Icon name="arrow" size={16} /></button>
        <small className="onboarding-note">Podés cambiar el objetivo o los días cuando quieras desde Inicio.</small>
      </section> : null}
    </div>
  </div>;
}
