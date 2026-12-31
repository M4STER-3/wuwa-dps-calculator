"use client";
import Image from "next/image";
import Link from "next/link";
import { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import { resonators } from "@/data/lab-catalog";
import { emptyCharacterBox } from "@/domain/character-box";
import { TeamSequencePanel } from "./team-sequences";
import { TeamExamples } from "./team-examples";
import { TeamClocks } from "./team-clocks";
import { TeamLibrary } from "./team-library";
import { TrialNotice } from "./recharge-gear";
import type { Sequence, UserBuild } from "@/domain/models";
import { prepareTeam, assessTeam, type PreparedTeam } from "@/domain/team-lab";
import {
  actorIdForBuild,
  type TeamRotationDraft,
} from "@/domain/team-rotation-builder";
import {
  getBrowserCharacterBoxSnapshot,
  subscribeToBrowserCharacterBox,
} from "@/storage/character-box-storage";
import {
  teamStore,
  sanitizeTeamRotationDraft,
} from "@/storage/team-rotation-storage";
import {
  initialRotation,
  pickRotation,
  saveLabSettings,
} from "@/storage/lab-settings";
import {
  samples,
  display,
  nameOf,
  sampleLabel,
  previewOptions,
} from "@/features/lab/samples";
import {
  TargetPicker,
  VariantPicker,
  useLabSettings,
  seconds,
} from "@/features/lab/controls";
import { TeamAnalysis, OrderTable } from "./team-analysis";
import { ManualEditor, Resources } from "./team-controls";
import s from "@/features/lab/lab.module.css";

const empty = emptyCharacterBox();
const persist = teamStore.save;
const examples = [
  ["Verina", "Yinlin", "Jinhsi"],
  ["Shorekeeper", "Iuno", "Augusta"],
  ["Verina", "Cantarella", "Phrolova"],
  ["Mornye", "Lynae", "Aemeath"],
  ["Verina", "Chisa", "Denia"],
];
function lookup(build: UserBuild) {
  return resonators.find((r) => r.id === build.resonatorId);
}
function safeAssessment(
  team: PreparedTeam,
  target: Parameters<typeof assessTeam>[1],
) {
  try {
    return { result: assessTeam(team, target) };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Données de combat incomplètes.",
    };
  }
}
export function TeamRotationLab() {
  const box = useSyncExternalStore(
    subscribeToBrowserCharacterBox,
    getBrowserCharacterBoxSnapshot,
    () => empty,
  );
  const raw = useSyncExternalStore(
    teamStore.subscribe,
    teamStore.get,
    teamStore.server,
  );
  const { target, rotations: storedRotations, history } = useLabSettings();
  const all = useMemo(() => [...box.builds, ...samples], [box]);
  const draft = useMemo(
    () =>
      sanitizeTeamRotationDraft(
        raw,
        all.map((b) => b.id),
      ),
    [raw, all],
  );
  const builds = useMemo(
    () => draft.selectedBuildIds.map((id) => all.find((b) => b.id === id)!),
    [all, draft],
  );
  const rotations = useMemo(
    () =>
      Object.fromEntries(
        builds.map((b) => [b.id, storedRotations[b.id] ?? initialRotation]),
      ),
    [builds, storedRotations],
  );
  const [compare, setCompare] = useState(false);
  const [previous, setPrevious] = useState<TeamRotationDraft>();
  const patch = (change: Partial<TeamRotationDraft>) =>
    persist({ ...draft, observedEnergyByActorId: undefined, ...change });
  function compose(next: UserBuild[]) {
    const selectedBuildIds = next.map((b) => b.id);
    const actorIds = next.map(
      (b) =>
        draft.actorIds[draft.selectedBuildIds.indexOf(b.id)] ??
        actorIdForBuild(b.id),
    );
    const changed =
      actorIds.some((id) => !draft.actorIds.includes(id)) ||
      draft.actorIds.length !== actorIds.length;
    if (changed && draft.steps.length) setPrevious(draft);
    patch({
      selectedBuildIds,
      actorIds,
      trialByBuildId: Object.fromEntries(
        Object.entries(draft.trialByBuildId ?? {}).filter(([id]) =>
          selectedBuildIds.includes(id),
        ),
      ),
      scenariosByActorId: Object.fromEntries(
        Object.entries(draft.scenariosByActorId ?? {}).filter(([id]) =>
          actorIds.includes(id),
        ),
      ),
      erByActorId: Object.fromEntries(
        Object.entries(draft.erByActorId ?? {}).filter(([id]) =>
          actorIds.includes(id),
        ),
      ),
      sequencesByActorId: Object.fromEntries(
        Object.entries(draft.sequencesByActorId ?? {}).filter(([id]) =>
          actorIds.includes(id),
        ),
      ),
      startingActorId:
        !changed && actorIds.includes(draft.startingActorId)
          ? draft.startingActorId
          : (actorIds[0] ?? ""),
      initialResourcesByActorId: Object.fromEntries(
        Object.entries(draft.initialResourcesByActorId ?? {}).filter(([id]) =>
          actorIds.includes(id),
        ),
      ),
      ...(changed ? { steps: [], mode: "automatic" } : {}),
    });
  }
  function setSlot(i: number, id: string) {
    const b = all.find((b) => b.id === id);
    const next = [...builds];
    if (b) next.splice(i, 1, b);
    else next.splice(i, 1);
    compose(next);
  }
  function move(i: number, d: number) {
    const next = [...builds];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    compose(next);
  }
  const team = useMemo(
    () => prepareTeam(builds, draft, rotations, history, target),
    [builds, draft, rotations, history, target],
  );
  const report = useMemo(() => safeAssessment(team, target), [team, target]);
  function tryModels(entry: TeamRotationDraft) {
    if (builds.length) setPrevious(draft);
    persist(entry);
    requestAnimationFrame(() =>
      document.getElementById("ordre")?.scrollIntoView({ block: "start" }),
    );
  }
  const exampleTeams = examples
    .map((names) =>
      names
        .map((name) => all.find((b) => nameOf(b) === name))
        .filter((b): b is UserBuild => !!b),
    )
    .filter((team) => team.length === 3);
  return (
    <div className={s.page}>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Calculateur · Groupe</p>
          <h1>DPS en équipe</h1>
        </div>
        <div className={s.row}>
          <Link href="/personal-dps" className={s.button}>
            DPS personnel
          </Link>
          <Link href="/character-box" className={s.primary}>
            Ma Box →
          </Link>
        </div>
      </header>
      <section className={s.card} id="ordre">
        <div className={s.rowBetween}>
          <h2>Ordre de passage</h2>
          <span className={s.hint}>
            {builds.length}/3 ·{" "}
            {teamStore.isTemporary()
              ? "Session temporaire"
              : "Sauvegarde locale"}
          </span>
        </div>
        <TrialNotice team={team} />
        <div className={s.slots}>
          {[0, 1, 2].map((i) => {
            const build = builds[i],
              r = build && lookup(build),
              block = team.blocks[i],
              actorId = draft.actorIds[i],
              currentBuild = team.actors[i]?.build ?? build;
            const disabled = (b: UserBuild) =>
              builds.some((x, k) => k !== i && x.resonatorId === b.resonatorId);
            return (
              <div className={s.slot} data-empty={!build} key={i}>
                <div className={s.rowBetween}>
                  <span className={s.kicker}>Position {i + 1}</span>
                  {build && (
                    <div className={s.row}>
                      <button
                        className={s.chip}
                        disabled={i === 0}
                        aria-label={"Avancer " + nameOf(build)}
                        onClick={() => move(i, -1)}
                      >
                        ←
                      </button>
                      <button
                        className={s.chip}
                        disabled={i === builds.length - 1}
                        aria-label={"Reculer " + nameOf(build)}
                        onClick={() => move(i, 1)}
                      >
                        →
                      </button>
                      <button
                        className={s.chip}
                        aria-label={"Retirer " + nameOf(build)}
                        onClick={() => setSlot(i, "")}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
                {r ? (
                  <div className={s.avatar}>
                    {r.portrait && (
                      <Image
                        unoptimized
                        src={r.portrait.src}
                        width={62}
                        height={62}
                        alt=""
                      />
                    )}
                    <div>
                      <h3>
                        {r.name} · S{currentBuild.sequence}
                      </h3>
                      <span className={s.hint}>
                        {samples.includes(build) ? "Modèle" : "Ma Box"} ·{" "}
                        {team.actors[i]?.weapon?.name} R{build.weapon.rank}
                      </span>
                    </div>
                  </div>
                ) : (
                  <h3>Choisir un personnage</h3>
                )}
                <label className={s.field}>
                  Build {i + 1}
                  <select
                    value={build?.id ?? ""}
                    onChange={(e) => setSlot(i, e.target.value)}
                  >
                    <option value="">
                      {build ? "Retirer" : "Sélectionner…"}
                    </option>
                    {box.builds.length > 0 && (
                      <optgroup label="Ma Box">
                        {box.builds.map((b) => (
                          <option
                            disabled={disabled(b)}
                            key={b.id}
                            value={b.id}
                          >
                            {display(b)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Modèles">
                      {previewOptions.map((b) => (
                        <option disabled={disabled(b)} key={b.id} value={b.id}>
                          {sampleLabel(b)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                {build && (
                  <>
                    <label className={s.field}>
                      Séquence de {r?.name}
                      <select
                        value={draft.sequencesByActorId?.[actorId] ?? ""}
                        onChange={(e) => {
                          const next = { ...draft.sequencesByActorId };
                          if (e.target.value === "") delete next[actorId];
                          else
                            next[actorId] = Number(e.target.value) as Sequence;
                          patch({ sequencesByActorId: next });
                        }}
                      >
                        <option value="">
                          S{build.sequence} ·{" "}
                          {samples.includes(build) ? "Modèle" : "Ma Box"}
                        </option>
                        {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            S{n} · Simulation
                          </option>
                        ))}
                      </select>
                    </label>
                    <VariantPicker
                      compact
                      build={currentBuild}
                      teamVariant={{
                        value: draft.scenariosByActorId?.[actorId],
                        onChange: (value) => {
                          const choices = { ...draft.scenariosByActorId };
                          if (value) choices[actorId] = value;
                          else delete choices[actorId];
                          patch({ scenariosByActorId: choices });
                        },
                      }}
                    />
                    {!team.manual && block?.clock && (
                      <small className={s.hint}>
                        {block.clock === "combat" ? "Défi" : "Animation"} ·{" "}
                        {block.sourcedDurations} durées documentées sur{" "}
                        {block.rotation.steps.length}
                      </small>
                    )}
                    <div className={s.rowBetween}>
                      <span className={s.hint}>
                        {block?.teamBlockDurationSeconds
                          ? seconds(block.teamBlockDurationSeconds)
                          : "Durée inconnue"}
                      </span>
                      <Link
                        className={s.link}
                        href="/personal-dps#timing"
                        onClick={() => {
                          if (
                            draft.scenariosByActorId?.[actorId] &&
                            block?.scenarioId
                          )
                            pickRotation(build.id, block.scenarioId);
                          saveLabSettings({ selectedBuildId: build.id });
                        }}
                      >
                        Régler les temps
                      </Link>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        {!builds.length && (
          <p className={s.hint}>
            Ajoute jusqu’à trois personnages dans l’ordre souhaité ou essaie
            l’un des exemples. Le calcul se lance automatiquement.
          </p>
        )}
        <details open={!builds.length || undefined}>
          <summary>Exemples d’équipes</summary>
          <div className={s.row}>
            {exampleTeams.map((list) => (
              <button
                key={list.map((b) => b.id).join()}
                className={s.chip}
                onClick={() => compose(list)}
              >
                {list.map(nameOf).join(" → ")}
              </button>
            ))}
          </div>
          <p className={s.hint}>
            Les exemples utilisent tes builds enregistrés en priorité, puis les
            modèles disponibles.
          </p>
        </details>
        {previous && (
          <button
            className={s.textButton}
            onClick={() => {
              persist(previous);
              setPrevious(undefined);
            }}
          >
            Restaurer le groupe précédent
          </button>
        )}
      </section>
      <Suspense
        fallback={
          <section id="trios" role="status">
            Chargement des compositions…
          </section>
        }
      >
        <TeamExamples all={all} load={tryModels} />
        <TeamClocks team={team} load={tryModels} />
      </Suspense>
      <TeamLibrary
        draft={draft}
        all={all}
        load={(entry) => {
          if (builds.length) setPrevious(draft);
          persist(entry);
        }}
      />
      <TargetPicker />
      {builds.length > 0 && (
        <>
          <div className={s.rowBetween}>
            <div className={s.row}>
              <button
                className={s.chip}
                aria-pressed={!team.manual}
                onClick={() => patch({ mode: "automatic" })}
              >
                Rotations personnelles
              </button>
              <button
                className={s.chip}
                aria-pressed={team.manual}
                onClick={() => patch({ mode: "manual" })}
              >
                Rotation manuelle
              </button>
            </div>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={team.waitForCooldowns}
                onChange={(e) => patch({ waitForCooldowns: e.target.checked })}
              />
              Attendre les recharges
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={team.trackEnergy}
                disabled={team.strict}
                onChange={(e) => patch({ trackEnergy: e.target.checked })}
              />
              Suivre l’énergie
            </label>
            {!team.manual &&
              !team.strict &&
              team.trackEnergy &&
              builds.length > 1 && (
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={draft.prepareHandoffs ?? false}
                    onChange={(e) =>
                      patch({ prepareHandoffs: e.target.checked })
                    }
                  />
                  Préparer les relais
                </label>
              )}
            {draft.prepareHandoffs &&
              !team.manual &&
              !team.strict &&
              team.trackEnergy &&
              builds.length > 1 && (
                <label
                  className={s.check}
                  title="Continuer la série ajoutée après 100 de Concerto pour rendre de l’énergie à tout le groupe"
                >
                  <input
                    type="checkbox"
                    checked={draft.finishChains ?? false}
                    onChange={(e) => patch({ finishChains: e.target.checked })}
                  />
                  Finir les séries ajoutées
                </label>
              )}
            {!team.manual && !team.strict && team.actors.length > 1 && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={draft.overlapOutros ?? false}
                  onChange={(e) => patch({ overlapOutros: e.target.checked })}
                />
                Superposer les Outros
              </label>
            )}
            <label className={s.check}>
              <input
                type="checkbox"
                checked={team.strict}
                onChange={(e) => patch({ strict: e.target.checked })}
              />
              Vérification stricte
            </label>
          </div>
          {!team.manual && (
            <div className={s.row}>
              <label className={s.field}>
                Chronométrage de l’équipe
                <select
                  value={draft.clock ?? ""}
                  onChange={(e) =>
                    patch({
                      clock:
                        e.target.value === "animation"
                          ? "animation"
                          : e.target.value === "combat"
                            ? "combat"
                            : undefined,
                    })
                  }
                >
                  <option value="">Réglages de chaque build</option>
                  <option value="combat">Chrono du défi</option>
                  <option value="animation">Temps avec animations</option>
                </select>
              </label>
              <p className={s.hint}>
                {draft.clock
                  ? "Les relevés personnels restent prioritaires. Les durées manquantes sont estimées."
                  : new Set(team.blocks.map((b) => b.clock ?? "base")).size > 1
                    ? "Les membres utilisent des modes de temps différents. Choisis un chrono commun pour les comparer."
                    : "Les mêmes durées sont reprises du DPS personnel."}{" "}
                <Link className={s.link} href="/methode#temps">
                  Méthode
                </Link>
              </p>
            </div>
          )}
          {draft.overlapOutros &&
            !team.manual &&
            !team.strict &&
            team.actors.length > 1 && (
              <p className={s.hint}>
                {team.blocks.some((b) => b.overlapSeconds)
                  ? "Relais immédiat supposé · " +
                    seconds(
                      team.blocks.reduce(
                        (n, b) => n + (b.overlapSeconds ?? 0),
                        0,
                      ),
                    ) +
                    " de sorties superposées. Les coups retardés restent attribués à leur auteur, y compris au passage suivant."
                  : "Aucune sortie à superposer. Seules les sorties finales sans relevé des chronos Défi et Animation sont éligibles."}{" "}
                <Link className={s.link} href="/methode#sorties">
                  Détails
                </Link>
              </p>
            )}
          {team.manual && <ManualEditor team={team} patch={patch} />}
          {report.error && (
            <p role="alert" className={s.warning}>
              Simulation interrompue · {report.error}
            </p>
          )}
          {team.diagnostics.length > 0 && (
            <div className={s.warning}>{team.diagnostics.join(" · ")}</div>
          )}
          {report.result && (
            <TeamAnalysis
              key={builds.map((b) => b.id).join()}
              team={team}
              result={report.result}
              onRecharge={(erByActorId) => patch({ erByActorId })}
              onMeasure={(observedEnergyByActorId) =>
                patch({ observedEnergyByActorId })
              }
            />
          )}
          {report.result && (
            <TeamSequencePanel
              builds={builds}
              draft={draft}
              apply={(id, seq) =>
                patch({
                  sequencesByActorId: {
                    ...draft.sequencesByActorId,
                    [id]: seq,
                  },
                })
              }
            />
          )}
          {!team.manual && builds.length >= 2 && (
            <section className={s.card}>
              <div className={s.rowBetween}>
                <h2>Comparer l’ordre de passage</h2>
                <button
                  className={s.button}
                  aria-expanded={compare}
                  onClick={() => setCompare(!compare)}
                >
                  {compare
                    ? "Masquer"
                    : "Tester les " + (builds.length === 3 ? 6 : 2) + " ordres"}
                </button>
              </div>
              {compare && (
                <OrderTable builds={builds} draft={draft} choose={compose} />
              )}
            </section>
          )}
          <Resources team={team} draft={draft} patch={patch} />
        </>
      )}
    </div>
  );
}
