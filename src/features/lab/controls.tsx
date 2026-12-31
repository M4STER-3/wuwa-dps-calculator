"use client";
import { useSyncExternalStore } from "react";
import { elements, type Element, type UserBuild } from "@/domain/models";
import {
  rotationScenariosFor,
  selectPersonalRotationScenario,
} from "@/domain/personal-rotation-selection";
import { scenarioEligibility } from "@/data/rotation-references";
import { DEFAULT_LAB_TARGET, type LabTarget } from "@/domain/personal-dps-lab";
import {
  getLabSettings,
  initialSettings,
  pickRotation,
  saveLabSettings,
  settingsAreTemporary,
  subscribeLabSettings,
} from "@/storage/lab-settings";
import s from "./lab.module.css";

export const number = (x: number, digits = 0) =>
  x.toLocaleString("fr-FR", { maximumFractionDigits: digits });
export const seconds = (value: number) => number(value, 3) + " s";
export const elementName: Record<Element, string> = {
  aero: "Aéro",
  fusion: "Fusion",
  electro: "Électro",
  glacio: "Glacio",
  spectro: "Spectro",
  havoc: "Havoc",
};
export const variantName = (name: string) =>
  name
    .replace(
      / · Partiel$| · precise reference$| · theoretical personal loop$/i,
      "",
    )
    .replace(/^.*? · /, "")
    .replace(/\bOpener\b/g, "Ouverture")
    .replace(/\bLoop\b/g, "Boucle")
    .replace("full burst theoretical loop", "Rafale complète")
    .replace("full Ring Chainsaw theoretical loop", "Ring Chainsaw complète")
    .replace("support personal theoretical loop", "Soutien")
    .replace("Standard Rotation", "Rotation standard")
    .replace("Basic Rotation", "Attaques de base")
    .replace("Core Rotation", "Rotation principale")
    .replace("Burst Rotation", "Rafale")
    .replace("Hybrid", "Hybride");

export const useLabSettings = () =>
  useSyncExternalStore(
    subscribeLabSettings,
    getLabSettings,
    () => initialSettings,
  );

export function NumberField({
  value,
  min,
  max,
  onChange,
  step = "any",
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number | "any";
  label: string;
  onChange: (n: number) => void;
}) {
  return (
    <label className={s.field}>
      {label}
      <input
        type="number"
        key={value}
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        defaultValue={Number(value.toFixed(5))}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          if (el.validity.valid && Number.isFinite(el.valueAsNumber)) {
            if (el.valueAsNumber !== Number(value.toFixed(5)))
              onChange(el.valueAsNumber);
          } else el.value = String(Number(value.toFixed(5)));
        }}
      />
    </label>
  );
}
export function TargetPicker() {
  const { target } = useLabSettings();
  const set = (change: Partial<LabTarget>) =>
    saveLabSettings({ target: { ...getLabSettings().target, ...change } });
  const res = elements.map((e) => (target.elementalResistance[e] ?? 0) * 100);
  return (
    <details className={s.target}>
      <summary>
        <span>Cible partagée</span>
        <span>
          Niv. {target.level} · {target.tuneEnemyClass} ·{" "}
          {new Set(res).size === 1
            ? number(res[0], 2) + " % de RÉS"
            : "RÉS par élément"}
        </span>
      </summary>
      <div className={s.body}>
        <div className={s.fields}>
          <NumberField
            label="Niveau"
            min={1}
            max={200}
            value={target.level}
            step={1}
            onChange={(level) => set({ level })}
          />
          <label className={s.field}>
            Classe Tune
            <select
              value={target.tuneEnemyClass}
              onChange={(e) =>
                set({
                  tuneEnemyClass: e.target.value as LabTarget["tuneEnemyClass"],
                })
              }
            >
              {["1C", "3C", "4C"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <NumberField
            label="PV de la cible (%)"
            min={0}
            max={100}
            value={(target.targetHpRatio ?? 1) * 100}
            onChange={(v) => set({ targetHpRatio: v / 100 })}
          />
          <NumberField
            label="PV des alliés (%)"
            min={0}
            max={100}
            value={(target.actorHpRatio ?? 1) * 100}
            onChange={(v) => set({ actorHpRatio: v / 100 })}
          />
          {elements.map((e, i) => (
            <NumberField
              key={e}
              label={elementName[e] + " (%)"}
              value={res[i]}
              min={-100}
              max={300}
              onChange={(v) =>
                set({
                  elementalResistance: {
                    ...getLabSettings().target.elementalResistance,
                    [e]: v / 100,
                  },
                })
              }
            />
          ))}
          <NumberField
            label="Physique (%)"
            min={-100}
            max={300}
            value={target.physicalResistance * 100}
            onChange={(v) => set({ physicalResistance: v / 100 })}
          />
        </div>
        <p>
          Les pourcentages de PV restent fixes pendant le calcul. Ils servent à
          tester les bonus sous un seuil de vie.
        </p>
        <div className={s.row}>
          {[0, 10, 20, 40].map((n) => (
            <button
              type="button"
              className={s.chip}
              key={n}
              onClick={() =>
                set({
                  physicalResistance: n / 100,
                  elementalResistance: Object.fromEntries(
                    elements.map((e) => [e, n / 100]),
                  ),
                })
              }
            >
              Tout à {n} %
            </button>
          ))}
          <button
            type="button"
            className={s.textButton}
            onClick={() => saveLabSettings({ target: DEFAULT_LAB_TARGET })}
          >
            Réinitialiser
          </button>
        </div>
        <p className={s.hint}>
          La cible est commune au DPS personnel et au DPS d’équipe. Les
          résistances sont en pourcentage.
        </p>
      </div>
    </details>
  );
}
export function VariantPicker({
  build,
  compact = false,
  teamVariant,
}: {
  build: UserBuild;
  compact?: boolean;
  teamVariant?: { value?: string; onChange: (value: string) => void };
}) {
  const options = useLabSettings().rotations[build.id];
  const current = selectPersonalRotationScenario(
    build.resonatorId,
    undefined,
    options,
    build.sequence,
  );
  const variants = rotationScenariosFor(build.resonatorId);
  if (!current) return null;
  const eligible = rotationScenariosFor(build.resonatorId, build.sequence);
  const pinned = eligible.find((r) => r.id === teamVariant?.value);
  const note = scenarioEligibility[current.id]?.note;
  return (
    <div className={s.variant}>
      <label className={s.field}>
        Rotation
        <select
          value={teamVariant ? (pinned?.id ?? "") : current.id}
          onChange={(e) =>
            teamVariant
              ? teamVariant.onChange(e.target.value)
              : pickRotation(build.id, e.target.value)
          }
        >
          {teamVariant && (
            <option value="">
              Fiche ·{" "}
              {options?.customActions?.length
                ? "Libre"
                : variantName(current.name)}
            </option>
          )}
          {variants.map((v) => (
            <option key={v.id} value={v.id} disabled={!eligible.includes(v)}>
              {!teamVariant &&
              options?.scenarioId === v.id &&
              options?.customActions?.length
                ? "Libre · "
                : ""}
              {variantName(v.name)}
            </option>
          ))}
        </select>
      </label>
      {note && !compact && <p className={s.hint}>{note}</p>}
      {!pinned &&
        ((teamVariant?.value && !pinned) ||
          (options?.scenarioId && options.scenarioId !== current.id)) && (
          <p className={s.warning}>
            Variante indisponible à cette séquence. La rotation proposée est
            utilisée.
          </p>
        )}
      {settingsAreTemporary() && (
        <p role="status" className={s.warning}>
          Stockage indisponible. Réglages temporaires.
        </p>
      )}
    </div>
  );
}
