"use client";
import {
  elementalSet,
  starterSets,
  starterEchoes,
} from "@/domain/echo-starter";
import { characterRecord } from "@/data/lab-projection";
import { useMemo, useState } from "react";
import { sonatas, weapons, mainEchoes } from "@/data/lab-catalog";
import { isExperimental, weaponSourceId } from "@/data/lab-projection";
import { permanentWeaponStat } from "@/data/permanent-weapon-stats";
import { equipEchoes, equippedEchoId } from "@/domain/equipped-echo";
import {
  gearPreview,
  scalarStats,
  type EquipmentPolicy,
} from "@/domain/lab-gear";
import {
  resolvePersonalLoadout,
  simulateRotationLab,
} from "@/domain/personal-dps-lab";
import { resolvePersonalSonataLoadout } from "@/domain/personal-sonata-loadout";
import {
  elements,
  damageBonusTypes,
  type FinalStats,
  type UserBuild,
} from "@/domain/models";
import { getBrowserCharacterBoxSnapshot } from "@/storage/character-box-storage";
import { initialRotation, saveLabSettings } from "@/storage/lab-settings";
import {
  useLabSettings,
  number,
  elementName,
  NumberField,
} from "@/features/lab/controls";
import { Metric } from "@/features/lab/report";
import { EchoLoadoutChoice } from "./echo-loadout-choice";
import s from "@/features/lab/lab.module.css";

const scalarLabels = {
  hp: "PV",
  attack: "ATQ",
  defense: "DÉF",
  critRate: "Taux CRIT (%)",
  critDamage: "Dégâts CRIT (%)",
  energyRegen: "Recharge (%)",
  healingBonus: "Soins (%)",
  tuneBreakBoost: "Rupture (%)",
};
const types = {
  basicAttack: "Normale",
  heavyAttack: "Lourde",
  resonanceSkill: "Compétence",
  resonanceLiberation: "Libération",
  introSkill: "Intro",
  echoSkill: "Écho",
};
type Stat =
  | (typeof scalarStats)[number]
  | (typeof elements)[number]
  | (typeof damageBonusTypes)[number];
type Corrections = Partial<Record<Stat, number>>;
function adjust(base: FinalStats, diff: Corrections) {
  const stats = {
    ...base,
    elementalDamageBonus: { ...base.elementalDamageBonus },
    damageTypeBonus: { ...base.damageTypeBonus },
  };
  for (const k of scalarStats) stats[k] = diff[k] ?? base[k];
  for (const k of elements)
    stats.elementalDamageBonus[k] = diff[k] ?? base.elementalDamageBonus[k];
  for (const k of damageBonusTypes)
    stats.damageTypeBonus[k] = diff[k] ?? base.damageTypeBonus[k];
  return stats;
}
export function useBuildWorkshop(
  saved: UserBuild,
  onSave: (b: UserBuild) => void,
) {
  const [draft, setDraft] = useState(saved);
  const [mode, setMode] = useState<EquipmentPolicy>();
  const [overrides, setOverrides] = useState<Corrections>({});
  const [message, setMessage] = useState("");
  const [pendingEcho, setPendingEcho] = useState(false);
  const ambiguous =
    !saved.echoLoadout &&
    draft.echoLoadout &&
    !isExperimental(saved.resonatorId);
  const policy = mode ?? (ambiguous ? "manual" : "delta");
  const { target, rotations } = useLabSettings();
  const script = rotations[saved.id] ?? initialRotation;
  const preview = useMemo(() => {
    try {
      const next = gearPreview(saved, draft, policy);
      return {
        build: { ...next, finalStats: adjust(next.finalStats, overrides) },
        error: undefined,
      };
    } catch {
      return {
        build: draft,
        error:
          "Impossible de retirer l’ancien équipement des valeurs enregistrées. Repars de la base ou conserve tes statistiques.",
      };
    }
  }, [saved, draft, policy, overrides]);
  const { build, error } = preview;
  const dirty = JSON.stringify(build) !== JSON.stringify(saved);
  function update(change: Partial<UserBuild>) {
    setDraft((b) => ({ ...b, ...change }));
    setMessage("");
  }
  function save() {
    if (pendingEcho || error || !dirty) return;
    const latest = getBrowserCharacterBoxSnapshot().builds.find(
      (b) => b.id === saved.id,
    );
    if (!latest || latest.updatedAt !== saved.updatedAt) {
      setMessage(
        "La fiche a changé dans un autre onglet. Rouvre-la avant d’enregistrer.",
      );
      return;
    }
    try {
      onSave({ ...build, updatedAt: new Date().toISOString() });
      saveLabSettings({ selectedBuildId: build.id });
    } catch {
      setMessage(
        "La fiche n’a pas pu être enregistrée. Vérifie les valeurs et l’espace de stockage.",
      );
    }
  }
  function checkClose() {
    return (
      (!dirty && !pendingEcho) ||
      window.confirm("Fermer sans enregistrer tes modifications ?")
    );
  }
  function apply(echoLoadout: UserBuild["echoLoadout"]) {
    setDraft((b) => equipEchoes(b, echoLoadout));
    setPendingEcho(false);
    setMessage("");
  }
  const comparison = useMemo(() => {
    function dps(b: UserBuild) {
      try {
        return simulateRotationLab(
          resolvePersonalLoadout(b),
          b.finalStats,
          target,
          undefined,
          script,
        )?.personalDps.expected;
      } catch {
        return;
      }
    }
    const before = dps(saved);
    return { before, after: error ? undefined : dirty ? dps(build) : before };
  }, [saved, dirty, build, error, target, script]);
  return {
    saved,
    build,
    policy,
    setMode,
    overrides,
    setOverrides,
    error,
    message,
    checkClose,
    save,
    dirty,
    update,
    apply,
    ambiguous,
    comparison,
    pendingEcho,
    setPendingEcho,
  };
}
type Workshop = ReturnType<typeof useBuildWorkshop>;
export function EchoEquipment({
  workshop: w,
  open = false,
}: {
  workshop: Workshop;
  open?: boolean;
}) {
  const { build } = w;
  const active = mainEchoes.find((x) => x.id === equippedEchoId(build));
  const sets = resolvePersonalSonataLoadout(build, sonatas);
  const tiers = sets.resolution?.activeSonatas.map(
    (a) =>
      a.sonata.name.replace(" (5-piece)", "") +
      " · " +
      a.pieceCount +
      " pièces",
  );
  return (
    <div className={s.stack}>
      <QuickEchoes workshop={w} />
      <EchoLoadoutChoice
        key={build.id}
        value={build.echoLoadout}
        onChange={w.apply}
        onDirty={w.setPendingEcho}
        initiallyOpen={open}
      />
      <div className={s.rowBetween}>
        <span className={s.hint}>
          Écho principal ·{" "}
          <b>
            {active?.name ??
              (equippedEchoId(build) ? "Compétence non modélisée" : "Aucun")}
          </b>
          {active && !active.action ? " · Aucun dégât direct intégré" : ""}
        </span>
        {build.mainEchoId && !build.echoLoadout && (
          <button
            className={s.textButton}
            type="button"
            onClick={() => w.apply(undefined)}
          >
            Retirer l’équipement du modèle
          </button>
        )}
      </div>
      {tiers && tiers.length > 0 && (
        <div className={s.row}>
          {tiers.map((t) => (
            <span className={s.success} key={t}>
              {t}
            </span>
          ))}
        </div>
      )}
      {sets.diagnostics.length > 0 && (
        <div className={s.warning}>
          Au moins un ensemble ne peut pas être appliqué en combat.
        </div>
      )}
    </div>
  );
}
export function EquipmentReview({ workshop: w }: { workshop: Workshop }) {
  const {
    saved,
    build,
    comparison: { before, after },
    policy,
    error,
    overrides,
    setOverrides,
  } = w;
  const weapon = weapons.find((a) => a.id === build.weapon.weaponId);
  const stat = permanentWeaponStat(
    weaponSourceId(build.weapon.weaponId),
    build.weapon.rank,
  );
  const entered = Object.keys(overrides).length;
  const stats = build.finalStats;
  const edit = (key: Stat, value: number) =>
    setOverrides((old) => ({ ...old, [key]: value }));
  const percent =
    before && after !== undefined ? 100 * (after / before - 1) : undefined;
  return (
    <div className={s.stack}>
      <div className={s.row} role="group" aria-label="Calcul de la fiche">
        {(["delta", "calculated", "manual"] as const).map((id, i) => (
          <button
            type="button"
            key={id}
            className={s.chip}
            aria-pressed={policy === id}
            onClick={() => w.setMode(id)}
          >
            {
              ["Ajuster ma fiche", "Repartir de la base", "Conserver ma fiche"][
                i
              ]
            }
          </button>
        ))}
      </div>
      <p className={s.hint}>
        {policy === "delta"
          ? "Les nouvelles valeurs remplacent les contributions connues de l’ancien équipement. Les ajustements personnels restent fixes."
          : policy === "calculated"
            ? "Base après ascension, arme, passifs permanents documentés et statistiques des Échos. Les nœuds de talent restent à renseigner."
            : "Les valeurs enregistrées restent inchangées. Utilise cette option si ta fiche inclut déjà le nouvel équipement."}{" "}
        Les bonus d’ensemble et les effets de combat sont appliqués par le
        simulateur. Ne les ajoute pas aux valeurs ci-dessous.
      </p>
      {w.ambiguous && (
        <p className={s.warning}>
          Ce modèle n’avait pas d’Échos détaillés. Ses statistiques peuvent déjà
          inclure des Échos. Vérifie la méthode de calcul avant d’enregistrer.
        </p>
      )}
      {error && (
        <p role="alert" className={s.warning}>
          {error}
        </p>
      )}
      {stat && policy !== "manual" && (
        <p className={s.hint}>
          {weapon?.name} · R{build.weapon.rank} ·{" "}
          {scalarLabels[stat.stat].replace(" (%)", "")} +
          {number(stat.amount, 2)} % sur la base de l’équipement.
        </p>
      )}
      {!weapon?.effects?.length && (
        <p className={s.hint}>
          Les effets conditionnels de cette arme ne sont pas simulés.
        </p>
      )}
      <div className={s.metrics} aria-live="polite">
        <Metric name="DPS enregistré">
          {before !== undefined ? number(before) : "—"}
        </Metric>
        <Metric name="DPS estimé">
          {after !== undefined ? number(after) : "—"}
        </Metric>
        <Metric name="Écart">
          {percent === undefined
            ? "—"
            : (percent > 0 ? "+" : "") + number(percent, 2) + " %"}
        </Metric>
        <Metric name="ATQ">{number(stats.attack)}</Metric>
      </div>
      {w.dirty && (
        <div className={s.row}>
          {scalarStats
            .filter((k) => Math.abs(stats[k] - saved.finalStats[k]) > 0.0001)
            .map((k) => (
              <span key={k} className={s.hint}>
                {scalarLabels[k]} · {number(saved.finalStats[k], 2)} →{" "}
                <b>{number(stats[k], 2)}</b>
              </span>
            ))}
        </div>
      )}
      <details className={s.card}>
        <summary>
          Statistiques permanentes
          {entered
            ? " · " + entered + (entered === 1 ? " modifiée" : " modifiées")
            : ""}
        </summary>
        <div className={s.fields}>
          {scalarStats.map((k) => (
            <NumberField
              key={k}
              label={scalarLabels[k]}
              min={0}
              max={1e7}
              value={stats[k]}
              onChange={(v) => edit(k, v)}
            />
          ))}
        </div>
        <h3>Bonus élémentaires (%)</h3>
        <div className={s.fields}>
          {elements.map((k) => (
            <NumberField
              key={k}
              label={elementName[k]}
              min={0}
              max={10000}
              value={stats.elementalDamageBonus[k]}
              onChange={(v) => edit(k, v)}
            />
          ))}
        </div>
        <h3>Bonus de dégâts (%)</h3>
        <div className={s.fields}>
          {damageBonusTypes.map((k) => (
            <NumberField
              key={k}
              label={types[k]}
              min={0}
              max={10000}
              value={stats.damageTypeBonus[k]}
              onChange={(v) => edit(k, v)}
            />
          ))}
        </div>
        {entered > 0 && (
          <div className={s.rowBetween}>
            <p className={s.hint}>
              Tes saisies ont priorité sur les trois méthodes.
            </p>
            <button
              className={s.textButton}
              type="button"
              onClick={() => setOverrides({})}
            >
              Annuler les saisies
            </button>
          </div>
        )}
      </details>
      {w.message && (
        <p role="alert" className={s.warning}>
          {w.message}
        </p>
      )}
      {w.pendingEcho && (
        <p className={s.warning}>
          Valide ou annule la sélection d’Échos avant d’enregistrer.
        </p>
      )}
    </div>
  );
}
export function SaveWorkshop({ workshop: w }: { workshop: Workshop }) {
  return (
    <button
      type="button"
      className={s.primary}
      disabled={!!w.error || !w.dirty || w.pendingEcho}
      onClick={w.save}
    >
      Enregistrer le build
    </button>
  );
}

function QuickEchoes({ workshop: w }: { workshop: Workshop }) {
  const r = characterRecord(w.build.resonatorId);
  const element = r?.element ?? "spectro";
  const [set, choose] = useState("sonata-set:" + elementalSet[element]);
  const [main, setMain] = useState<
    "crit-rate" | "crit-damage" | "healing-bonus"
  >("crit-rate");
  const [scale, setScale] = useState<"hp" | "attack" | "defense">(
    ["shorekeeper", "cartethyia", "baizhi"].includes(w.build.resonatorId)
      ? "hp"
      : ["yuanwu", "taoqi", "mornye"].includes(w.build.resonatorId)
        ? "defense"
        : "attack",
  );
  const [energy, setEnergy] = useState(false);
  const [fail, setFail] = useState(false);
  function apply() {
    if (
      w.build.echoLoadout?.echoes.length &&
      !window.confirm(
        "Remplacer les cinq emplacements dans ton aperçu ? Tu pourras annuler avant l’enregistrement.",
      )
    )
      return;
    try {
      w.apply(starterEchoes(set, element, scale, main, energy));
      setFail(false);
    } catch {
      setFail(true);
    }
  }
  return (
    <details className={s.card}>
      <summary>Préparer un ensemble 4‑3‑3‑1‑1</summary>
      <p className={s.hint}>
        Cinq pièces différentes de niveau 25, sans sous-statistiques. Tu peux
        ensuite modifier chaque pièce. Certains ensembles atteignent leur
        dernier bonus dès la troisième pièce.
      </p>
      <div className={s.fields}>
        <label className={s.field}>
          Ensemble
          <select value={set} onChange={(e) => choose(e.target.value)}>
            {starterSets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Coût 4
          <select
            value={main}
            onChange={(e) => setMain(e.target.value as typeof main)}
          >
            <option value="crit-rate">Taux CRIT</option>
            <option value="crit-damage">Dégâts CRIT</option>
            <option value="healing-bonus">Soins</option>
          </select>
        </label>
        <label className={s.field}>
          Coût 3
          <select
            value={energy ? "er" : "element"}
            onChange={(e) => setEnergy(e.target.value === "er")}
          >
            <option value="element">{elementName[element]}</option>
            <option value="er">Recharge</option>
          </select>
        </label>
        <label className={s.field}>
          Coût 1
          <select
            value={scale}
            onChange={(e) => setScale(e.target.value as typeof scale)}
          >
            <option value="attack">ATQ</option>
            <option value="defense">DÉF</option>
            <option value="hp">PV</option>
          </select>
        </label>
      </div>
      <div className={s.row}>
        <button
          type="button"
          className={s.button}
          disabled={w.pendingEcho}
          onClick={apply}
        >
          Essayer l’ensemble
        </button>
      </div>
      {fail && (
        <p role="alert" className={s.warning}>
          Sélection incompatible.
        </p>
      )}
    </details>
  );
}
