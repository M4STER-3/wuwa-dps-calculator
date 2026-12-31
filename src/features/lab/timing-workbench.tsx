"use client";
import { useEffect, useRef, useState } from "react";
import {
  describeWindow,
  irisSource,
  timingUnit,
  timingAvailability,
  wuwaLabSource,
  wuwaSimSource,
} from "@/domain/community-timing";
import { rotationReference } from "@/data/rotation-references";
import { calcEchoSource } from "@/domain/echo-contacts";
import type { TheoreticalPersonalRotationResult } from "@/domain/personal-rotation-runner";
import type { RotationOptions } from "@/domain/personal-rotation-selection";
import {
  runRotationLab,
  type ResolvedPersonalLoadout,
} from "@/domain/personal-dps-lab";
import type { TimelineEntry } from "@/domain/temporal-engine";
import {
  validMeasurement,
  type StepMeasurement,
} from "@/domain/theoretical-rotation";
import { initialRotation, saveRotation } from "@/storage/lab-settings";
import { number, seconds, useLabSettings } from "./controls";
import s from "./lab.module.css";

type Change = (options: RotationOptions) => void;
type TimingProps = {
  result: TheoreticalPersonalRotationResult;
  loadout: ResolvedPersonalLoadout;
};

export function TimingWorkbench({ result, loadout }: TimingProps) {
  const { scenario, timeline } = result;
  const { rotations, target } = useLabSettings();
  const { id } = loadout.build;
  const stored = rotations[id];
  const options =
    stored?.scenarioId === scenario.id
      ? stored
      : { ...initialRotation, scenarioId: scenario.id };
  const [undo, setUndo] = useState<RotationOptions>();
  const change: Change = (patch) => {
    const next = { ...options, ...patch };
    try {
      if (
        !runRotationLab(
          loadout,
          loadout.build.finalStats,
          target,
          undefined,
          next,
        )
      )
        throw Error("Aucun scénario compatible.");
    } catch (e) {
      setError(
        "Modification refusée. Tes réglages précédents sont conservés. " +
          (e instanceof Error ? e.message : "Vérifie les temps saisis."),
      );
      return;
    }
    setError("");
    setUndo(options);
    saveRotation(id, next);
  };
  const ref = !scenario.custom ? rotationReference(scenario) : undefined;
  const measured = timeline.entries.filter(
    (e) => e.confidence === "measured",
  ).length;
  const available = timingAvailability(timeline.entries);
  const sourced = timeline.entries.filter((e) => e.window).length;
  const delayed = timeline.entries.reduce(
    (n, e) =>
      n +
      (e.hitTimingsSeconds ?? []).filter(
        (t) => t > e.effectiveDurationSeconds + 1e-8,
      ).length,
    0,
  );
  const outside = timeline.entries.reduce(
    (n, e) =>
      n +
      (e.hitTimingsSeconds ?? []).filter(
        (t) => t + e.startTimeSeconds > timeline.finalDurationSeconds + 1e-8,
      ).length,
    0,
  );
  const exactHits = timeline.entries.reduce(
    (n, e) =>
      n +
      (e.hitsMeasured || e.hitsDocumented
        ? (e.hitTimingsSeconds?.length ?? 0)
        : 0),
    0,
  );
  const totalHits = timeline.entries.reduce(
    (n, e) => n + (e.hitTimingsSeconds?.length ?? 0),
    0,
  );
  const [selected, setSelected] = useState(0);
  const [editor, setEditor] = useState(false);
  const entry = timeline.entries[selected] ?? timeline.entries[0]!;
  const [error, setError] = useState("");
  const [free, setFree] = useState(false);
  const running = options.calibration ?? "default";
  return (
    <section className={s.card} id="timing">
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Chronologie</p>
          <h2>
            {number(timeline.finalDurationSeconds, 3)} s ·{" "}
            {timeline.entries.length} étapes
          </h2>
        </div>
        <div className={s.row}>
          {undo && (
            <button
              type="button"
              className={s.button}
              onClick={() => {
                saveRotation(id, undo);
                setError("");
                setUndo(undefined);
              }}
            >
              Annuler le dernier changement
            </button>
          )}
          <button
            className={s.button}
            aria-expanded={editor}
            onClick={() => setEditor(!editor)}
          >
            {editor ? "Fermer le relevé" : "Mesurer une action"}
          </button>
          <button
            className={s.button}
            aria-expanded={free}
            onClick={() => setFree(!free)}
          >
            Rotation libre
          </button>
        </div>
      </header>
      <div
        className={s.timeline}
        aria-label="Étapes proportionnelles à leur durée"
      >
        {timeline.entries.map((e) => (
          <button
            key={e.stepId}
            style={{ flexGrow: e.effectiveDurationSeconds }}
            title={e.label + " · " + seconds(e.effectiveDurationSeconds)}
            aria-label={e.index + 1 + ". " + e.label}
            onClick={() => {
              setSelected(e.index);
              setEditor(true);
            }}
            aria-pressed={editor && e.index === entry.index}
            data-measured={e.confidence === "measured"}
            data-community={!!e.window}
          >
            {e.effectiveDurationSeconds / timeline.finalDurationSeconds > 0.04
              ? e.index + 1
              : ""}
          </button>
        ))}
      </div>
      <div className={s.rowBetween}>
        <span className={s.hint}>
          Relevés · {measured} — Sources · {sourced} — Estimations ·{" "}
          {timeline.entries.length - measured - sourced} — Impacts horodatés ·{" "}
          {exactHits} sur {totalHits}
        </span>
        <span className={s.badge}>
          {timeline.clock
            ? timeline.clock === "combat"
              ? "Chrono du défi"
              : "Temps d’animation"
            : measured === timeline.entries.length
              ? "Durées mesurées"
              : timeline.calibrationFactor !== null
                ? "Durées calibrées"
                : "Durées estimées"}
        </span>
      </div>
      <p className={s.hint}>
        Les impacts sans horodatage sont répartis dans leur action. Tes relevés
        priment sur les sources et restent fixes quand tu ajustes le total.
      </p>
      {available.durations > 0 && (
        <div className={s.sourceClocks}>
          <div className={s.rowBetween}>
            <strong>Repères par action</strong>
            <span className={s.hint}>
              {available.durations} durées et {available.impacts} impacts
              disponibles
            </span>
          </div>
          <div className={s.row}>
            <button
              type="button"
              className={s.chip}
              aria-pressed={running === "combat"}
              onClick={() => change({ calibration: "combat" })}
            >
              Chrono du défi
            </button>
            <button
              type="button"
              className={s.chip}
              aria-pressed={running === "animation"}
              onClick={() => change({ calibration: "animation" })}
            >
              Temps avec animations
            </button>
            {available.lab && (
              <a
                href={wuwaLabSource(available.lab)}
                className={s.link}
                target="_blank"
                rel="noreferrer"
              >
                WuwaLAB →
              </a>
            )}
            {available.iris && (
              <a
                href={irisSource(available.iris)}
                className={s.link}
                target="_blank"
                rel="noreferrer"
              >
                I.R.I.S. →
              </a>
            )}
            {available.calc && (
              <a
                href={calcEchoSource(available.calc)}
                className={s.link}
                target="_blank"
                rel="noreferrer"
              >
                WuWa Calc · Écho →
              </a>
            )}
            {available.sim && (
              <a
                href={wuwaSimSource}
                className={s.link}
                target="_blank"
                rel="noreferrer"
              >
                WuWaSim →
              </a>
            )}
          </div>
          <p className={s.hint}>
            Le chrono du défi retire les arrêts du minuteur documentés. Les
            animations les conservent. Les deux modes utilisent les données
            communautaires disponibles et estiment les étapes manquantes.{" "}
            <a className={s.link} href="/methode#temps">
              Voir la méthode
            </a>
          </p>
          {timeline.clock && (
            <p className={s.hint}>
              <strong>{seconds(timeline.rawDurationSeconds)}</strong> en temps
              réel · {seconds(timeline.frozenSeconds ?? 0)} de chronomètre
              suspendu · {delayed} impacts après la fin de leur action.
              {outside > 0 && " " + outside + " hors de la fenêtre solo."}
            </p>
          )}
          {measured > 0 && timeline.clock === "combat" && (
            <p className={s.warning}>
              Tes durées saisies sont prises telles quelles. Utilise le chrono
              du défi pour ces relevés, en excluant les pauses du minuteur.
            </p>
          )}
        </div>
      )}
      <div className={s.row}>
        <button
          className={s.chip}
          aria-pressed={running === "default"}
          onClick={() =>
            change({ calibration: undefined, durationSeconds: undefined })
          }
        >
          Durée du scénario
        </button>
        <button
          className={s.chip}
          aria-pressed={running === "profiles"}
          onClick={() => change({ calibration: "profiles" })}
        >
          Profils théoriques
          {running === "profiles" &&
            " · " + seconds(timeline.rawDurationSeconds)}
        </button>
        {ref && (
          <button
            className={s.chip}
            aria-pressed={running === "reference"}
            onClick={() => change({ calibration: "reference" })}
          >
            Prydwen · {seconds(ref.seconds)}
          </button>
        )}
        <form
          className={s.inlineForm}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(new FormData(e.currentTarget).get("duration"));
            if (
              !Number.isFinite(n) ||
              n < 0.1 ||
              n > 600 ||
              n <= timeline.measuredDurationSeconds
            ) {
              setError(
                "Indique un total supérieur à la somme des durées mesurées.",
              );
              return;
            }
            setError("");
            change({ calibration: "custom", durationSeconds: n });
          }}
        >
          <input
            type="number"
            key={String(timeline.finalDurationSeconds)}
            name="duration"
            aria-label="Durée totale en secondes"
            step="any"
            min={0.1}
            max={600}
            required
            defaultValue={Number(timeline.finalDurationSeconds.toFixed(4))}
          />
          <button className={s.chip} aria-pressed={running === "custom"}>
            Appliquer en s
          </button>
        </form>
      </div>
      {error && (
        <p role="alert" className={s.warning}>
          {error}
        </p>
      )}
      {ref && (
        <p className={s.hint}>
          <a className={s.link} href={ref.url} target="_blank" rel="noreferrer">
            Fiche Prydwen →
          </a>{" "}
          · {ref.label} · Relevé du 31/12/2026. Le guide donne une durée globale
          pour sa propre rotation. L’ordre, l’équipement et les annulations
          peuvent différer.
        </p>
      )}
      {timeline.diagnostics.map((d) => (
        <p key={d.message} className={s.warning}>
          {d.message}
        </p>
      ))}
      {options.customActions?.length && !scenario.custom ? (
        <p className={s.warning}>
          Une action de ta rotation libre est indisponible sur ce build. Le
          calcul utilise le scénario de référence.
        </p>
      ) : null}
      {editor && (
        <FrameEditor
          entry={entry}
          entries={timeline.entries}
          select={setSelected}
          options={options}
          change={change}
        />
      )}
      {free && (
        <FreeScript
          loadout={loadout}
          result={result}
          options={options}
          change={change}
        />
      )}
      <details>
        <summary>Ordre, durée et instant des impacts</summary>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Début</th>
                <th>Action</th>
                <th>Durée</th>
                <th>Impacts depuis le départ (s)</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {timeline.entries.map((e) => (
                <tr key={e.stepId}>
                  <td>{seconds(e.startTimeSeconds)}</td>
                  <td>
                    <button
                      className={s.textButton}
                      onClick={() => {
                        setSelected(e.index);
                        setEditor(true);
                      }}
                    >
                      {e.index + 1} · {e.label}
                    </button>
                  </td>
                  <td>{seconds(e.effectiveDurationSeconds)}</td>
                  <td>
                    {e.hitTimingsSeconds
                      ?.map((t) => number(t + e.startTimeSeconds, 3))
                      .join(" · ") || "—"}
                  </td>
                  <td>
                    {e.window || e.impactWindow ? (
                      <SourceDetails entry={e} />
                    ) : e.hitsMeasured ? (
                      "Impacts relevés"
                    ) : e.confidence === "measured" ? (
                      "Durée relevée"
                    ) : e.confidence === "estimated-calibrated" ? (
                      "Calibrée"
                    ) : (
                      "Estimée"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      {(options.measurements ||
        options.durationSeconds ||
        options.customActions ||
        options.calibration !== initialRotation.calibration) && (
        <button
          className={s.textButton}
          onClick={() => {
            setUndo(options);
            saveRotation(id, { ...initialRotation, scenarioId: scenario.id });
            setError("");
            setSelected(0);
            setEditor(false);
            setFree(false);
          }}
        >
          Réinitialiser cette variante
        </button>
      )}
    </section>
  );
}

function SourceDetails({ entry }: { entry: TimelineEntry }) {
  const row = entry.window ?? entry.impactWindow;
  if (!row) return null;
  const info = describeWindow(row);
  return (
    <details className={s.sourceDetail}>
      <summary>
        {info.source}
        {entry.hitsDocumented ? " · impacts" : ""}
      </summary>
      <p>{info.note}</p>
      {row.outro && (
        <p>
          Durée de présence estimée. En solo, la fenêtre reste ouverte jusqu’au
          dernier coup prévu. En équipe, tu peux superposer la sortie et
          l’entrée suivante.
        </p>
      )}
      {"calc" in row && row.parallel && (
        <p>
          {entry.baseDurationSeconds < 0.00001
            ? "L’invocation accompagne l’action suivante et ne lui ajoute pas de durée. Ses impacts gardent leur propre horaire."
            : "En fin de rotation, la fenêtre d’observation de l’invocation est conservée."}
        </p>
      )}
      <p>Durée avant déduction · {number(entry.baseDurationSeconds, 3)} s</p>
      {entry.cancelTimingSeconds !== null && (
        <p>
          Annulation possible sous conditions dès{" "}
          {number(entry.cancelTimingSeconds, 3)} s. Durée conservée en entier.
        </p>
      )}
      {!!row.stop && (
        <p>Arrêt du chrono · {number(row.stop / timingUnit(row), 3)} s</p>
      )}
      {entry.hitOrder && (
        <p>
          Ordre de résolution des coups ·{" "}
          {entry.hitOrder.map((i) => i + 1).join(" → ")}
        </p>
      )}
      <a className={s.link} href={info.url} target="_blank" rel="noreferrer">
        Ouvrir la source →
      </a>
    </details>
  );
}
function FrameEditor({
  entry,
  entries,
  select,
  options,
  change,
}: {
  entry: TimelineEntry;
  entries: readonly TimelineEntry[];
  select: (i: number) => void;
  options: RotationOptions;
  change: Change;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState("");
  const [fps, setFps] = useState(60);
  const [time, setTime] = useState(0);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  function seek(step: number) {
    const el = video.current;
    if (!el || !Number.isFinite(el.duration)) return;
    el.pause();
    el.currentTime = Math.max(
      0,
      Math.min(el.duration, el.currentTime + step / fps),
    );
    setTime(el.currentTime);
  }
  return (
    <div className={s.inset}>
      <div className={s.rowBetween}>
        <h3>Relevé image par image</h3>
        <span className={s.badge}>Sur cet appareil</span>
      </div>
      <p className={s.hint}>
        Importe un clip facultatif ou saisis les numéros d’image. Choisis la
        cadence d’enregistrement. Avec une cadence variable, le pas vidéo est
        approximatif. Seuls les temps sont conservés.
      </p>
      <div className={s.row}>
        <label className={s.field}>
          Vidéo locale
          <input
            type="file"
            accept="video/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setError("");
              setTime(0);
              setUrl(file ? URL.createObjectURL(file) : "");
            }}
          />
        </label>
        <label className={s.field}>
          Images/s
          <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            {[24, 25, 29.97, 30, 50, 59.94, 60, 90, 120, 144, 165, 240].map(
              (n) => (
                <option key={n}>{n}</option>
              ),
            )}
          </select>
        </label>
      </div>
      {url && (
        <>
          <video
            src={url}
            className={s.video}
            ref={video}
            controls
            playsInline
            muted
            preload="metadata"
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onSeeked={(e) => setTime(e.currentTarget.currentTime)}
            onError={() =>
              setError(
                "Format non pris en charge par ce navigateur. Tu peux aussi saisir les images à la main.",
              )
            }
          />
          <div className={s.row}>
            <button className={s.button} onClick={() => seek(-1)}>
              −1 image
            </button>
            <button className={s.button} onClick={() => seek(1)}>
              +1 image
            </button>
            <strong>
              Image {Math.round(time * fps)} · {seconds(time)}
            </strong>
            <button className={s.textButton} onClick={() => setUrl("")}>
              Retirer la vidéo
            </button>
          </div>
          {error && <p className={s.warning}>{error}</p>}
        </>
      )}
      <label className={s.field}>
        Étape à mesurer
        <select
          value={entry.index}
          onChange={(e) => select(Number(e.target.value))}
        >
          {entries.map((e) => (
            <option key={e.stepId} value={e.index}>
              {e.index + 1} · {e.label} · {seconds(e.effectiveDurationSeconds)}
            </option>
          ))}
        </select>
      </label>
      <FrameInput
        key={
          entry.stepId +
          "-" +
          fps +
          "-" +
          JSON.stringify(options.measurements?.[entry.stepId])
        }
        entry={entry}
        fps={fps}
        image={url ? Math.round(time * fps) : undefined}
        save={(m) => {
          const measurements = { ...options.measurements };
          if (m) measurements[entry.stepId] = m;
          else delete measurements[entry.stepId];
          change({ measurements });
        }}
        current={options.measurements?.[entry.stepId]}
      />
    </div>
  );
}
function FrameInput({
  fps,
  entry,
  save,
  current,
  image,
}: {
  fps: number;
  entry: TimelineEntry;
  image?: number;
  current?: StepMeasurement;
  save: (m?: StepMeasurement) => void;
}) {
  const [start, setStart] = useState("0");
  const [allowDelayed, setAllowDelayed] = useState(
    current?.allowDelayed ?? false,
  );
  const [end, setEnd] = useState(
    current ? String(Math.round(current.durationSeconds * fps)) : "",
  );
  const [impacts, setImpacts] = useState(
    current?.offsets?.map((t) => Math.round(t * fps)).join(" ") ?? "",
  );
  const hits = entry.hitTimingsSeconds?.length ?? 0;
  const marks = impacts.trim()
    ? impacts
        .trim()
        .split(/[\s,;]+/)
        .map(Number)
    : [];
  const sample: StepMeasurement = {
    durationSeconds: (Number(end) - Number(start)) / fps,
    ...(allowDelayed ? { allowDelayed: true } : {}),
    ...(marks.length
      ? { offsets: marks.map((i) => (i - Number(start)) / fps) }
      : {}),
  };
  const valid =
    start !== "" &&
    end !== "" &&
    [Number(start), Number(end), ...marks].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    validMeasurement(sample, hits);
  return (
    <>
      <div className={s.fields}>
        <label className={s.field}>
          Image de début
          <input
            type="number"
            min={0}
            step={1}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className={s.field}>
          Image de fin
          <input
            type="number"
            min={1}
            step={1}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        {hits > 0 && (
          <label className={s.field}>
            Images d’impact ({hits})
            <input
              type="text"
              placeholder="Facultatif"
              value={impacts}
              onChange={(e) => setImpacts(e.target.value)}
            />
          </label>
        )}
      </div>
      {image !== undefined && (
        <div className={s.row}>
          <button className={s.chip} onClick={() => setStart(String(image))}>
            Marquer le début
          </button>
          {hits > 0 && (
            <button
              className={s.chip}
              disabled={marks.length >= hits}
              onClick={() => setImpacts((impacts + " " + image).trim())}
            >
              Impact {marks.length}/{hits}
            </button>
          )}
          <button className={s.chip} onClick={() => setEnd(String(image))}>
            Marquer la fin
          </button>
        </div>
      )}
      {hits > 0 && (
        <label className={s.check}>
          <input
            type="checkbox"
            checked={allowDelayed}
            onChange={(e) => setAllowDelayed(e.target.checked)}
          />
          Accepter des impacts après la fin de l’action
        </label>
      )}
      {hits > 0 && (
        <p className={s.hint}>
          Saisis les {hits} images d’impact dans l’ordre, séparées par un
          espace, ou laisse le champ vide pour estimer leur position.
          {allowDelayed &&
            " L’image de fin indique quand tu peux rejouer. Un projectile peut toucher plus tard, jusque 120 s après le début du geste. Seuls les impacts arrivés avant la fin du calcul sont comptés."}
        </p>
      )}
      {end && !valid && (
        <p role="status" className={s.warning}>
          Vérifie les bornes, le nombre et l’ordre des impacts. La durée doit
          être positive et inférieure ou égale à 120 s.
        </p>
      )}
      <div className={s.row}>
        <button
          disabled={!valid}
          className={s.primary}
          onClick={() => save(sample)}
        >
          Enregistrer{valid ? " · " + seconds(sample.durationSeconds) : ""}
        </button>
        {current && (
          <>
            <span className={s.badge}>
              Enregistré · {seconds(current.durationSeconds)}
            </span>
            <button className={s.textButton} onClick={() => save()}>
              Effacer ce relevé
            </button>
          </>
        )}
      </div>
    </>
  );
}

function FreeScript({
  loadout,
  result,
  options,
  change,
}: TimingProps & { options: RotationOptions; change: Change }) {
  const actions = loadout.actions;
  const [list, setList] = useState<string[]>(() =>
    result.timeline.entries.flatMap((e) =>
      e.actionId && actions.some((a) => a.id === e.actionId)
        ? [e.actionId]
        : [],
    ),
  );
  const [next, setNext] = useState(actions[0]?.id ?? "");
  const move = (i: number, d: number) => {
    const copy = [...list];
    [copy[i], copy[i + d]] = [copy[i + d], copy[i]];
    setList(copy);
  };
  return (
    <div className={s.inset}>
      <h3>Créer un enchaînement</h3>
      <p className={s.hint}>
        Le script libre conserve le build et ses effets. Les transitions sans
        action et les événements propres au scénario d’origine sont exclus.
        L’activation des compétences est supposée possible en mode théorique. Le
        mode strict d’équipe permet de vérifier les ressources modélisées.
      </p>
      <div className={s.row}>
        <label className={s.field}>
          Action à ajouter
          <select value={next} onChange={(e) => setNext(e.target.value)}>
            {actions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className={s.button}
          disabled={!next || list.length >= 100}
          onClick={() => setList([...list, next])}
        >
          Ajouter
        </button>
        <button className={s.textButton} onClick={() => setList([])}>
          Vider le brouillon
        </button>
      </div>
      <div className={s.queue}>
        {list.map((id, i) => (
          <div className={s.rowBetween} key={i + "-" + id}>
            <span>
              {i + 1} · {actions.find((a) => a.id === id)?.name ?? id}
            </span>
            <div className={s.row}>
              <button
                className={s.chip}
                aria-label={"Monter l’étape " + (i + 1)}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                className={s.chip}
                aria-label={"Descendre l’étape " + (i + 1)}
                disabled={i === list.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                className={s.chip}
                aria-label={"Supprimer l’étape " + (i + 1)}
                onClick={() => setList(list.filter((_, k) => k !== i))}
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className={s.row}>
        <button
          className={s.primary}
          disabled={
            !list.length ||
            list.length > 100 ||
            JSON.stringify(list) === JSON.stringify(options.customActions)
          }
          onClick={() =>
            change({
              customActions: list,
              calibration: "profiles",
              durationSeconds: undefined,
            })
          }
        >
          Appliquer aux deux calculs · {list.length}/100
        </button>
        {options.customActions && (
          <button
            className={s.button}
            onClick={() =>
              change({
                customActions: undefined,
                calibration: "combat",
                durationSeconds: undefined,
              })
            }
          >
            Revenir au scénario
          </button>
        )}
      </div>
    </div>
  );
}
