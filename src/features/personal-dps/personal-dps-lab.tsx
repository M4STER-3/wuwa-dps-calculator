"use client";
import Image from "next/image";
import { rotationCaveats } from "@/data/rotation-caveats";
import { isExperimental } from "@/data/lab-projection";
import { experimentNotice } from "@/data/experimental-kits";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import { addBuild, emptyCharacterBox } from "@/domain/character-box";
import type { UserBuild, Sequence } from "@/domain/models";
import {
  runRotationLab,
  calculateActionLab,
  manualStackCount,
  compareObservedDamage,
  resolvePersonalLoadout,
  type ResolvedPersonalLoadout,
} from "@/domain/personal-dps-lab";
import { rotationScenariosFor } from "@/domain/personal-rotation-selection";
import type { TheoreticalPersonalRotationResult } from "@/domain/personal-rotation-runner";
import {
  subscribeToBrowserCharacterBox,
  getBrowserCharacterBoxSnapshot,
  createBrowserCharacterBoxStorage,
} from "@/storage/character-box-storage";
import {
  initialRotation,
  saveLabSettings,
  saveRotation,
} from "@/storage/lab-settings";
import { TimingWorkbench } from "@/features/lab/timing-workbench";
import {
  TargetPicker,
  VariantPicker,
  useLabSettings,
  elementName,
  number,
  seconds,
  variantName,
} from "@/features/lab/controls";
import {
  actionName,
  Metric,
  Impacts,
  Bars,
  Totals,
  titles,
  asCsv,
} from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";

const empty = emptyCharacterBox();
import {
  samples,
  display,
  sampleLabel,
  previewOptions,
} from "@/features/lab/samples";
export function PersonalDpsLab() {
  const box = useSyncExternalStore(
    subscribeToBrowserCharacterBox,
    getBrowserCharacterBoxSnapshot,
    () => empty,
  );
  const settings = useLabSettings();
  const [notice, setNotice] = useState("");
  const choices = [...box.builds, ...samples];
  const build =
    choices.find((b) => b.id === settings.selectedBuildId) ?? choices[0];
  const preview = samples.includes(build);
  const owned = box.builds.find((b) => b.resonatorId === build.resonatorId);
  const choose = (id: string) => {
    setNotice("");
    saveLabSettings({ selectedBuildId: id });
  };
  function keep() {
    try {
      const newBuild = {
        ...build,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const storage = createBrowserCharacterBoxStorage();
      storage.save(addBuild(storage.load(), newBuild));
      if (settings.rotations[build.id])
        saveRotation(newBuild.id, settings.rotations[build.id]);
      choose(newBuild.id);
      setNotice("Personnage ajouté à ta Box.");
    } catch {
      setNotice(
        "Enregistrement impossible. Vérifie le stockage de ce navigateur.",
      );
    }
  }
  return (
    <div className={s.page}>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Calculateur · Individuel</p>
          <h1>DPS personnel</h1>
        </div>
        <div className={s.row}>
          <Link className={s.button} href="/character-box">
            Modifier mes builds
          </Link>
          <Link
            href="/team-dps#trios"
            className={s.button}
            onClick={() => saveLabSettings({ selectedBuildId: build.id })}
          >
            Trouver un trio
          </Link>
          <Link href="/team-dps" className={s.primary}>
            DPS en équipe →
          </Link>
        </div>
      </header>
      <section className={s.card}>
        <div className={s.grid}>
          <label className={s.field}>
            Build analysé
            <select value={build.id} onChange={(e) => choose(e.target.value)}>
              {box.builds.length > 0 && (
                <optgroup label="Ma Box">
                  {box.builds.map((b) => (
                    <option key={b.id} value={b.id}>
                      {display(b)}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Modèles du catalogue">
                {previewOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {sampleLabel(b)}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <VariantPicker build={build} />
        </div>
        {preview && (
          <div className={s.rowBetween}>
            <p className={s.hint}>
              Aperçu du catalogue · Ta Box reste inchangée.
            </p>
            {owned ? (
              <button className={s.textButton} onClick={() => choose(owned.id)}>
                Charger mon build
              </button>
            ) : (
              <button className={s.textButton} onClick={keep}>
                + Ajouter à ma Box
              </button>
            )}
          </div>
        )}
        {notice && (
          <p role="status" className={s.hint}>
            {notice}
          </p>
        )}
      </section>
      {isExperimental(build.resonatorId) && (
        <div className={s.inset}>
          <p className={s.warning}>{experimentNotice}</p>
          {preview && (
            <p className={s.hint}>
              Modèle d’essai 4-3-3-1-1 avec cinq Échos +25. Les jets proposés
              sont des exemples. Vérifie ton arme, tes Échos et tes statistiques
              finales dans la Box.
            </p>
          )}
        </div>
      )}
      <TargetPicker />
      <RotationReport
        key={build.id}
        build={build}
        compare={
          owned && preview
            ? owned
            : samples.find((p) => p.sourcePresetId === build.sourcePresetId)
        }
      />
    </div>
  );
}

function RotationReport({
  build,
  compare,
}: {
  build: UserBuild;
  compare?: UserBuild;
}) {
  const settings = useLabSettings();
  const options = settings.rotations[build.id] ?? initialRotation;
  const target = settings.target;
  const loadout = useMemo(() => resolvePersonalLoadout(build), [build]);
  const { resonator: r } = loadout;
  const run = useMemo(() => {
    try {
      return runRotationLab(
        loadout,
        build.finalStats,
        target,
        undefined,
        options,
      );
    } catch {
      return;
    }
  }, [loadout, build, target, options]);
  if (!run || !r)
    return (
      <section className={s.card}>
        <h2>Rotation indisponible</h2>
        <p>
          Vérifie le personnage, les niveaux et les actions enregistrées dans la
          Box.
        </p>
        <button
          className={s.button}
          onClick={() => saveRotation(build.id, initialRotation)}
        >
          Revenir aux réglages de départ
        </button>
      </section>
    );
  const rotation = run.simulation;
  const total = rotation.personalDamage.expected;
  const sources = Object.entries(rotation.breakdown)
    .map(([k, a]) => ({ label: titles[k] ?? k, value: a.expected }))
    .sort((a, b) => b.value - a.value);
  const actions = [
    ...loadout.actions,
    ...(run.scenario.extraActions ?? []),
    ...(loadout.mainEcho?.followUps ?? []),
    ...(loadout.weapon?.followUps ?? []),
  ];
  const support = rotation.eventLog.filter(
    (e) =>
      (e.kind === "heal-applied" || e.kind === "shield-gained") &&
      typeof e.payload?.amount === "number",
  );
  const byAction = Object.entries(rotation.perAction)
    .filter(([, d]) => d.expected > 0)
    .sort((a, b) => b[1].expected - a[1].expected);
  const diagnostics = [
    ...new Map(
      [...loadout.diagnostics, ...rotation.diagnostics].map((d) => [
        d.code + d.message,
        d,
      ]),
    ).values(),
  ];
  const pending = diagnostics.some(
    (d) =>
      d.code === "team-context-required" ||
      d.code === "external-trigger-context-required",
  );
  const unresolved = diagnostics.filter(
    (d) =>
      ![
        "team-context-required",
        "external-trigger-context-required",
        "legacy-implicit-activation",
      ].includes(d.code),
  );
  return (
    <>
      <section className={s.hero}>
        <div className={s.rowBetween}>
          <div className={s.avatar}>
            {r.portrait && (
              <Image
                src={r.portrait.src}
                alt=""
                width={76}
                height={76}
                unoptimized
              />
            )}
            <div>
              <p className={s.kicker}>
                {elementName[r.element]} · Niv. {build.characterLevel} · S
                {build.sequence}
              </p>
              <h2>{r.name}</h2>
              <p className={s.hint}>
                {loadout.weapon?.name} R{build.weapon.rank}
                {loadout.mainEcho ? " · " + loadout.mainEcho.name : ""}
              </p>
            </div>
          </div>
          <div className={s.row}>
            <span className={s.badge}>{variantName(run.scenario.name)}</span>
            <Link
              href={
                "/audit?rotation=" +
                encodeURIComponent(run.scenario.id) +
                "&s=" +
                build.sequence +
                "#personnages"
              }
              className={s.link}
            >
              Voir le modèle de référence →
            </Link>
            <span
              className={
                unresolved.length || rotation.partial ? s.warning : s.success
              }
            >
              {unresolved.length
                ? "Calcul partiel"
                : pending
                  ? "Effets d’équipe exclus"
                  : "Simulation individuelle"}
            </span>
          </div>
        </div>
        <div className={s.metrics} aria-live="polite">
          <Metric name="DPS moyen">
            {number(rotation.personalDps.expected)}
          </Metric>
          <Metric name="Dégâts par rotation">{number(total)}</Metric>
          <Metric name="Durée">
            {seconds(rotation.rotationDurationSeconds)}
          </Metric>
          <Metric name="Impacts résolus">{rotation.audits.length}</Metric>
        </div>
        <p className={s.hint}>
          Moyenne pondérée par le taux CRIT sur une cible de niveau{" "}
          {target.level}.{" "}
          {run.timeline.confidence !== "measured" &&
            "La durée inclut des estimations. "}
          {pending &&
            "Les bonus qui nécessitent un allié se vérifient en équipe. "}
          {unresolved.length > 0 &&
            "Les effets non résolus sont détaillés en bas de page."}
        </p>
        {support.length > 0 && (
          <details>
            <summary>
              Soins et boucliers · {support.length} activation
              {support.length > 1 ? "s" : ""}
            </summary>
            <p className={s.hint}>
              Montants bruts par cible. Les soins excédentaires, les dégâts
              subis et le remplacement des boucliers ne sont pas simulés.
            </p>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Temps</th>
                    <th>Origine</th>
                    <th>Effet</th>
                    <th>Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {support.map((e) => (
                    <tr key={e.id}>
                      <td>{seconds(e.timestamp)}</td>
                      <td>
                        {actions.find((a) => a.id === e.actionId)?.name ??
                          e.actionId}
                      </td>
                      <td>{e.kind === "heal-applied" ? "Soin" : "Bouclier"}</td>
                      <td>{number(Number(e.payload?.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>
      <div className={s.gridWide}>
        <section className={s.card}>
          <h2>Actions principales</h2>
          <Bars
            total={total}
            rows={byAction.slice(0, 6).map(([id, a]) => ({
              label: actionName(id, actions),
              value: a.expected,
            }))}
          />
          <details>
            <summary>Toutes les actions · {byAction.length}</summary>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Dégâts</th>
                    <th>DPS</th>
                    <th>Part</th>
                  </tr>
                </thead>
                <tbody>
                  {byAction.map(([id, a]) => (
                    <tr key={id}>
                      <td>{actionName(id, actions)}</td>
                      <td>{number(a.expected)}</td>
                      <td>
                        {number(a.expected / rotation.rotationDurationSeconds)}
                      </td>
                      <td>{number((a.expected / total) * 100, 1)} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
        <div className={s.stack}>
          <section className={s.card}>
            <h2>Origine des dégâts</h2>
            <Bars rows={sources} total={total} />
            <div className={s.rowBetween}>
              <span className={s.hint}>Sans CRIT</span>
              <b>{number(rotation.personalDamage.nonCrit)}</b>
            </div>
            <div className={s.rowBetween}>
              <span className={s.hint}>Avec CRIT</span>
              <b>{number(rotation.personalDamage.crit)}</b>
            </div>
          </section>
          {compare && compare.id !== build.id && (
            <Comparison loadout={loadout} base={run} compare={compare} />
          )}
        </div>
      </div>
      <TimingWorkbench
        key={"times-" + run.scenario.id}
        result={run}
        loadout={loadout}
      />
      <Sequences
        key={"sequences-" + run.scenario.id}
        loadout={loadout}
        result={run}
      />
      <Impacts
        actions={actions}
        events={rotation.audits}
        actors={{ [r.id]: r.name }}
        filename={"wuwa-" + r.id + "-S" + build.sequence}
      />
      <ActionTest
        key={"action-" + run.scenario.id}
        loadout={loadout}
        result={run}
      />
      <details className={s.card}>
        <summary>
          Hypothèses, ressources et limites · {diagnostics.length}
        </summary>
        <p className={s.hint}>
          {rotationCaveats[r.id]} Les statistiques de la fiche sont utilisées
          une seule fois. La simulation suppose un enchaînement sans
          interruption et sans esquive. Les actions théoriques peuvent supposer
          les ressources initiales indiquées.
        </p>
        <div className={s.row}>
          {Object.entries(run.scenario.initialResources ?? {}).map(
            ([key, v]) => (
              <span className={s.badge} key={key}>
                {key} · {v}
              </span>
            ),
          )}
        </div>
        <div className={s.scroll}>
          {[
            ...new Set([
              ...run.scenario.notes,
              ...(loadout.mainEcho?.action?.notes ?? []),
              ...(loadout.weapon?.notes ?? []),
              ...diagnostics.map((d) => d.message),
            ]),
          ].map((line, i) => (
            <p key={i} className={s.hint}>
              {line}
            </p>
          ))}
        </div>
        <details>
          <summary>
            Journal des changements · {rotation.stateTransitions.length}
          </summary>
          <div className={s.scroll}>
            <table className={s.table}>
              <tbody>
                {rotation.stateTransitions.map((d, i) => (
                  <tr key={i}>
                    <td>{seconds(d.timestamp)}</td>
                    <td>{d.kind}</td>
                    <td>{d.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </details>
    </>
  );
}
type PanelProps = {
  loadout: ResolvedPersonalLoadout;
  result: TheoreticalPersonalRotationResult;
};
function Comparison({
  loadout,
  base,
  compare,
}: {
  loadout: ResolvedPersonalLoadout;
  base: TheoreticalPersonalRotationResult;
  compare: UserBuild;
}) {
  const { target, rotations } = useLabSettings();
  const options = rotations[loadout.build.id] ?? initialRotation;
  const [sameSeq, setSameSeq] = useState(true);
  const ref = useMemo(() => {
    try {
      const b = sameSeq
        ? { ...compare, sequence: loadout.build.sequence }
        : compare;
      return runRotationLab(
        resolvePersonalLoadout(b),
        b.finalStats,
        target,
        undefined,
        { ...options, scenarioId: base.scenario.id },
      );
    } catch {
      return;
    }
  }, [target, compare, sameSeq, loadout, base, options]);
  if (
    !ref ||
    ref.scenario.id !== base.scenario.id ||
    ref.scenario.custom !== base.scenario.custom
  )
    return (
      <p className={s.warning}>
        Variante indisponible sur le build de comparaison.
      </p>
    );
  const delta = compareObservedDamage(
    base.simulation.personalDps.expected,
    ref.simulation.personalDps.expected,
  );
  return (
    <section className={s.card}>
      <div className={s.rowBetween}>
        <h3>
          {samples.includes(compare) ? "Écart au modèle" : "Écart à mon build"}
        </h3>
        <strong className={delta.absoluteDelta >= 0 ? s.good : s.loss}>
          {delta.absoluteDelta > 0 ? "+" : ""}
          {delta.percentageDelta === null
            ? "—"
            : number(delta.percentageDelta, 2) + " %"}
        </strong>
      </div>
      <p className={s.hint}>
        Référence · {number(delta.observed)} DPS avec la même cible,{" "}
        {seconds(ref.timeline.finalDurationSeconds)} pour cette variante.
      </p>
      <label className={s.check}>
        <input
          type="checkbox"
          checked={sameSeq}
          onChange={(e) => setSameSeq(e.target.checked)}
        />
        Comparer à séquence égale
      </label>
    </section>
  );
}
function Sequences({ loadout, result }: PanelProps) {
  const { build, resonator } = loadout;
  const { target, rotations } = useLabSettings();
  const options = rotations[build.id] ?? initialRotation;
  const [selected, setSelected] = useState<Sequence>(build.sequence);
  const rows = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const next = { ...build, sequence: i as Sequence };
        if (
          !rotationScenariosFor(build.resonatorId, i).some(
            (x) => x.id === result.scenario.id,
          )
        )
          return;
        try {
          const r = runRotationLab(
            resolvePersonalLoadout(next),
            next.finalStats,
            target,
            undefined,
            { ...options, scenarioId: result.scenario.id },
          );
          if (!r) return;
          return {
            dps: r.simulation.personalDps.expected,
            total: r.simulation.personalDamage.expected,
            duration: r.simulation.rotationDurationSeconds,
            partial: r.simulation.partial,
          };
        } catch {
          return;
        }
      }),
    [build, options, result.scenario.id, target],
  );
  const peak = Math.max(1, ...rows.map((row) => row?.dps ?? 0));
  const baseline = rows[0]?.dps;
  const chain = resonator?.resonanceChain.find((c) => c.sequence === selected);
  function diff(value: number, base?: number) {
    if (!base) return "—";
    const pct = (value / base - 1) * 100;
    return (pct > 0.005 ? "+" : "") + number(pct, 2) + " %";
  }
  return (
    <section className={s.card}>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Chaîne de résonance</p>
          <h2>Impact des séquences</h2>
        </div>
        <button
          className={s.button}
          onClick={() =>
            asCsv("wuwa-" + build.resonatorId + "-sequences", [
              ["Séquence", "DPS", "Dégâts", "Durée (s)", "Variante"],
              ...rows.map((r, i) => [
                "S" + i,
                r?.dps ?? "",
                r?.total ?? "",
                r?.duration ?? "",
                result.scenario.id,
              ]),
            ])
          }
        >
          Exporter en CSV
        </button>
      </header>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Séquence</th>
              <th>DPS moyen</th>
              <th>Sur S0</th>
              <th>Sur la précédente</th>
              <th>Durée</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} data-active={selected === i}>
                <td>
                  <button
                    className={s.chip}
                    aria-pressed={selected === i}
                    onClick={() => setSelected(i as Sequence)}
                  >
                    S{i}
                    {build.sequence === i ? " · Build" : ""}
                  </button>
                </td>
                {row ? (
                  <>
                    <td>
                      <strong>{number(row.dps)}</strong>
                      <div className={s.bar}>
                        <i style={{ width: (row.dps * 100) / peak + "%" }} />
                      </div>
                    </td>
                    <td>{diff(row.dps, baseline)}</td>
                    <td>{diff(row.dps, rows[i - 1]?.dps)}</td>
                    <td>{seconds(row.duration)}</td>
                  </>
                ) : (
                  <td colSpan={4}>Variante indisponible</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={s.inset}>
        <h3>
          S{selected} ·{" "}
          {selected === 0
            ? "Séquence initiale"
            : chain?.name || "Détail de séquence"}
        </h3>
        {selected > 0 && (
          <p>
            {chain?.description ||
              "Aucune description vérifiée dans cette fiche."}
          </p>
        )}
        <p className={s.hint}>
          Comparaison à statistiques de fiche et rotation identiques, sans
          modifier la Box. Une valeur stable peut venir d’un effet de soutien,
          d’une condition absente ou d’une règle non prise en charge.
        </p>
      </div>
    </section>
  );
}
function ActionTest({ loadout, result }: PanelProps) {
  const [id, setId] = useState(loadout.actions[0]?.id ?? "");
  const [stacks, setStacks] = useState<Record<string, number>>({});
  const [onField, setOnField] = useState(true);
  const [manual, setManual] = useState<string[]>([]);
  const [observed, setObserved] = useState("");
  const [crit, setCrit] = useState<"nonCrit" | "crit" | "expected">("nonCrit");
  const { target } = useLabSettings();
  const action = useMemo(
    () =>
      calculateActionLab({
        loadout,
        actionId: id,
        stats: loadout.build.finalStats,
        target,
        resonanceMode: result.scenario.resonanceMode,
        manualEffectIds: manual,
        manualStacks: stacks,
        onField,
      }),
    [
      loadout,
      id,
      target,
      result.scenario.resonanceMode,
      manual,
      stacks,
      onField,
    ],
  );
  const available = loadout.effects.filter(
    (e) =>
      !["other-team-members", "incoming-resonator"].includes(e.target) &&
      e.rules.some((r) => r.accounting === "runtime" && r.modifiers.length > 0),
  );
  const n = Number(observed.replace(",", "."));
  const delta =
    action?.damage.status === "supported" && n > 0 && Number.isFinite(n)
      ? compareObservedDamage(action.damage.total[crit], n)
      : undefined;
  return (
    <details className={s.card}>
      <summary>Tester une aptitude et comparer en jeu</summary>
      <p className={s.hint}>
        Le test isolé part des statistiques de la fiche. Active les bonus
        souhaités pour cette action. Les ressources et déclenchements de la
        rotation complète restent dans le journal des impacts.
      </p>
      <label className={s.field}>
        Aptitude
        <select
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setObserved("");
          }}
        >
          {loadout.actions.map((a) => (
            <option key={a.id} value={a.id}>
              {titles[a.talent] ?? a.talent} · {a.name}
            </option>
          ))}
        </select>
      </label>
      {available.length > 0 && (
        <details className={s.inset}>
          <summary>Bonus manuels · {manual.length} sélectionnés</summary>
          <div className={s.row}>
            <button
              className={s.chip}
              onClick={() =>
                setManual(
                  available
                    .filter((e) => e.activationPolicy === "initially-active")
                    .map((e) => e.id),
                )
              }
            >
              Effets initiaux
            </button>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={onField}
                onChange={(e) => setOnField(e.target.checked)}
              />
              Sur le terrain
            </label>
            <button
              className={s.chip}
              onClick={() => {
                setManual([]);
                setStacks({});
              }}
            >
              Tout retirer
            </button>
          </div>
          <div className={s.grid}>
            {available.map((e) => (
              <div key={e.id} className={s.row}>
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={manual.includes(e.id)}
                    onChange={(ev) =>
                      setManual(
                        ev.target.checked
                          ? [...manual, e.id]
                          : manual.filter((i) => i !== e.id),
                      )
                    }
                  />
                  {e.label}
                </label>
                {manual.includes(e.id) &&
                  e.lifecycle?.stacks &&
                  e.lifecycle.stacks.max > 1 && (
                    <label className={s.field}>
                      Cumuls · {manualStackCount(e, stacks[e.id])} /{" "}
                      {e.lifecycle.stacks.max}
                      <input
                        aria-label={"Cumuls de " + e.label}
                        type="range"
                        min={1}
                        max={e.lifecycle.stacks.max}
                        step={1}
                        value={manualStackCount(e, stacks[e.id])}
                        onChange={(ev) =>
                          setStacks({
                            ...stacks,
                            [e.id]: Number(ev.target.value),
                          })
                        }
                      />
                    </label>
                  )}
              </div>
            ))}
          </div>
        </details>
      )}
      {action?.damage.status === "supported" ? (
        <>
          <Totals damage={action.damage.total} />
          <div className={s.row}>
            <label className={s.field}>
              Type de résultat
              <select
                value={crit}
                onChange={(e) => setCrit(e.target.value as typeof crit)}
              >
                <option value="nonCrit">Sans CRIT</option>
                <option value="crit">Avec CRIT</option>
                <option value="expected">Moyenne</option>
              </select>
            </label>
            <label className={s.field}>
              Total observé en jeu
              <input
                type="text"
                inputMode="decimal"
                placeholder="Dégâts de toute l’aptitude"
                value={observed}
                onChange={(e) => setObserved(e.target.value)}
              />
            </label>
          </div>
          {delta && (
            <p role="status" className={s.hint}>
              Calcul − observation · {number(delta.absoluteDelta, 1)} dégâts (
              {number(delta.percentageDelta ?? 0, 2)} %)
            </p>
          )}
          {action.effectAudit
            .filter((e) => e.status === "matched")
            .map((e, i) => (
              <p key={i} className={s.hint}>
                {e.sourceLabel} · {e.ruleLabel}
              </p>
            ))}
        </>
      ) : action?.damage.status === "unsupported" && !action.outcomes.length ? (
        <p className={s.warning}>{action.damage.message}</p>
      ) : null}
      {action?.outcomes.map((o, i) => (
        <p key={i}>
          {o.kind === "healing" ? "Soin" : "Bouclier"} · {number(o.amount)}
        </p>
      ))}
    </details>
  );
}
