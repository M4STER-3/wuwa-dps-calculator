"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { teamExamples } from "@/data/team-examples";
import { resonators } from "@/data/lab-catalog";
import { prepareExample, referenceFromLink } from "@/domain/team-examples";
import { rotationScenariosFor } from "@/domain/personal-rotation-selection";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import type { UserBuild } from "@/domain/models";
import { variantName, useLabSettings } from "@/features/lab/controls";
import { nameOf, samples } from "@/features/lab/samples";
import s from "@/features/lab/lab.module.css";

const options = [
  ...new Map(samples.map((x) => [x.resonatorId, nameOf(x)])).entries(),
].sort(([, a], [, b]) => a.localeCompare(b, "fr"));
const names = Object.fromEntries(options);

export function TeamExamples({
  all,
  load,
}: {
  all: readonly UserBuild[];
  load: (draft: TeamRotationDraft) => void;
}) {
  const { selectedBuildId } = useLabSettings();
  const reference = referenceFromLink(useSearchParams());
  const pick = all.find((b) => b.id === selectedBuildId);
  const [filter, setFilter] = useState<string>();
  const [team, setTeam] = useState("");
  const [models, setModels] = useState(!!reference);
  const who = filter ?? reference?.owner ?? pick?.resonatorId ?? "";
  const list = teamExamples.filter((e) => !who || e.members.includes(who));
  const selected =
    list.find((e) => e.id === (team || reference?.plan.id)) ?? list[0];
  if (!selected) return null;
  const active = models && selected === reference?.plan ? reference : undefined;
  const example = prepareExample(selected, models ? samples : all, active);
  if (!example) return null;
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
        <button className={s.primary} onClick={() => load(example.draft)}>
          Essayer ce trio
        </button>
      </div>
      <p className={s.hint}>
        Ces compositions servent à examiner une interaction. Chaque essai
        reprend le chrono du défi et démarre avec le suivi d’énergie. Tu peux
        modifier les variantes ici sans changer les rotations de ta fiche.
      </p>
    </section>
  );
}
