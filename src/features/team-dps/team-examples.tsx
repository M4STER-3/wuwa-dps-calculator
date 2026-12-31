"use client";
import { useState, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { teamExamples } from "@/data/team-examples";
import { resonators } from "@/data/lab-catalog";
import {
  prepareExample,
  preparedFromLink,
  referenceFromLink,
} from "@/domain/team-examples";
import { prepareTeam, assessTeam } from "@/domain/team-lab";
import { replayWithEchoes } from "@/domain/recharge-gear";
import { relayCounts } from "@/domain/concerto-preparation";
import { rotationScenariosFor } from "@/domain/personal-rotation-selection";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import type { UserBuild } from "@/domain/models";
import { number, variantName, useLabSettings } from "@/features/lab/controls";
import { nameOf, samples } from "@/features/lab/samples";
import s from "@/features/lab/lab.module.css";

const options = [
  ...new Map(samples.map((x) => [x.resonatorId, nameOf(x)])).entries(),
].sort(([, a], [, b]) => a.localeCompare(b, "fr"));
const names = Object.fromEntries(options);

function PreparedButton({
  example,
  finish,
  load,
}: {
  example: NonNullable<ReturnType<typeof prepareExample>>;
  finish: boolean;
  load: (draft: TeamRotationDraft) => void;
}) {
  const { target, rotations, history } = useLabSettings();
  const test = useMemo(() => {
    try {
      const { builds, draft } = example;
      const base = prepareTeam(
        builds,
        { ...draft, prepareHandoffs: true, finishChains: finish },
        rotations,
        history,
        target,
      );
      const result = assessTeam(base, target);
      if (result) return replayWithEchoes(base, result, target, true);
    } catch {
      // Unsupported equipment or a custom timing can invalidate the budget.
    }
  }, [example, finish, rotations, history, target]);
  if (!test)
    return (
      <p className={s.warning}>
        Impossible de préparer cet essai. Ouvre la composition initiale pour
        examiner les actions et l’équipement.
      </p>
    );
  const { replay, trialDraft, suggestions } = test;
  const paid =
    relayCounts(replay.cycle1).earned + relayCounts(replay.cycle2).earned;
  const changes = suggestions.reduce(
    (n, x) => n + (x.proposal?.changes.length ?? 0),
    0,
  );
  const dps = replay.twoCycleDps;
  return (
    <div className={s.inset}>
      <div className={s.rowBetween}>
        <div>
          <strong>
            {dps !== undefined
              ? number(dps) + " DPS sur deux passages"
              : "Deuxième passage incomplet"}
          </strong>
          <p className={s.hint}>
            {paid}/6 relais acquis ·{" "}
            {changes
              ? changes + " pièce" + (changes > 1 ? "s" : "") + " à changer"
              : "Échos inchangés"}
          </p>
        </div>
        <button
          type="button"
          className={s.primary}
          onClick={() => load(trialDraft)}
        >
          Charger cet essai
        </button>
      </div>
      <p className={s.hint}>
        Le calcul utilise ta cible et tes mesures locales. Les Échos proposés
        peuvent remplacer une sous-statistique. Tu peux les retirer sans
        modifier ta Box.
      </p>
    </div>
  );
}

export function TeamExamples({
  all,
  load,
}: {
  all: readonly UserBuild[];
  load: (draft: TeamRotationDraft) => void;
}) {
  const { selectedBuildId } = useLabSettings();
  const params = useSearchParams();
  const reference = useMemo(() => referenceFromLink(params), [params]);
  const prepared = useMemo(
    () => (reference ? undefined : preparedFromLink(params)),
    [params, reference],
  );
  const pick = all.find((b) => b.id === selectedBuildId);
  const [filter, setFilter] = useState<string>();
  const [team, setTeam] = useState("");
  const [models, setModels] = useState(!!reference || !!prepared);
  const [method, choose] = useState(
    prepared ? (prepared.finish ? "series" : "relais") : "initial",
  );
  const who =
    filter ?? reference?.owner ?? (prepared ? "" : pick?.resonatorId) ?? "";
  const { list, selected, active, example } = useMemo(() => {
    const list = teamExamples.filter((e) => !who || e.members.includes(who));
    const selected =
      list.find(
        (e) => e.id === (team || reference?.plan.id || prepared?.plan.id),
      ) ?? list[0];
    const active =
      models && selected === reference?.plan ? reference : undefined;
    const example =
      selected && prepareExample(selected, models ? samples : all, active);
    return { list, selected, active, example };
  }, [who, team, reference, prepared, models, all]);
  if (!selected || !example) return null;
  return (
    <section className={s.card} id="trios">
      <div className={s.rowBetween}>
        <h2>Trouver un trio</h2>
        <span className={s.hint}>
          {list.length} sur {teamExamples.length} · {options.length} personnages
        </span>
      </div>
      <div className={s.grid}>
        <label className={s.field}>
          Avec le personnage
          <select
            value={who}
            onChange={(e) => {
              setFilter(e.target.value);
              setTeam("");
            }}
          >
            <option value="">Tous les personnages</option>
            {options.map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Composition d’essai
          <select value={selected.id} onChange={(e) => setTeam(e.target.value)}>
            {list.map((e) => (
              <option key={e.id} value={e.id}>
                {e.members.map((m) => names[m]).join(" → ")}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Préparation du trio
          <select value={method} onChange={(e) => choose(e.target.value)}>
            <option value="initial">Composition initiale</option>
            <option value="relais">Relais dès 100</option>
            <option value="series">Séries terminées</option>
          </select>
        </label>
      </div>
      <div className={s.slots}>
        {example.builds.map((b, i) => {
          const r = resonators.find((v) => v.id === b.resonatorId)!;
          const sequence =
            example.draft.sequencesByActorId?.[example.draft.actorIds[i]] ??
            b.sequence;
          const variants = rotationScenariosFor(r.id, sequence);
          const v = variants.find(
            (x) =>
              x.id ===
              example.draft.scenariosByActorId?.[example.draft.actorIds[i]],
          );
          return (
            <div key={b.id} className={s.avatar}>
              {r.portrait && (
                <Image
                  unoptimized
                  src={r.portrait.src}
                  width={44}
                  height={44}
                  alt=""
                />
              )}
              <div>
                <b>
                  {i + 1} · {r.name}
                </b>
                <p className={s.hint}>
                  {samples.includes(b) ? "Modèle" : "Ma Box"} · S{sequence}
                  {variants.length > 1 && v ? " · " + variantName(v.name) : ""}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <p>{selected.focus}</p>
      {active && (
        <p className={s.success}>
          Sélection de l’audit · {names[active.owner]} S{active.sequence}.
          L’essai utilise ta cible et tes éventuelles mesures locales. L’audit
          utilise une cible de niveau 90 avec 10 % de résistance et les durées
          des modèles.
        </p>
      )}
      <div className={s.rowBetween}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={models}
            onChange={(e) => setModels(e.target.checked)}
          />
          Utiliser uniquement les modèles
        </label>
        {method === "initial" ? (
          <button className={s.primary} onClick={() => load(example.draft)}>
            Essayer ce trio
          </button>
        ) : (
          <button className={s.button} onClick={() => choose("initial")}>
            Composition initiale
          </button>
        )}
      </div>
      {method !== "initial" && (
        <PreparedButton
          example={example}
          finish={method === "series"}
          load={load}
        />
      )}
      <Link href="/audit?vue=trios" className={s.link}>
        Comparer les {teamExamples.length} trios sur deux passages →
      </Link>
      <p className={s.hint}>
        Ces compositions servent à examiner une interaction. Chaque essai
        reprend le chrono du défi et démarre avec le suivi d’énergie. Tu peux
        modifier les variantes ici sans changer les rotations de ta fiche.
      </p>
    </section>
  );
}
