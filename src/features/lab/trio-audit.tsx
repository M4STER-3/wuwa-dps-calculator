"use client";
import Link from "next/link";
import { useState } from "react";
import {
  auditGroups,
  groupLink,
  type AuditGroup,
  type GroupReplay,
} from "@/domain/audit-reference";
import { number, seconds } from "./controls";
import { asCsv } from "./report";
import s from "./lab.module.css";
import css from "./audit.module.css";

const name = (g: AuditGroup) => g.order.join(" → ");
const norm = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
const dps = (value: number | null) =>
  value === null ? "Incomplet" : number(value);
const attempts = (group: AuditGroup) => [
  { label: "Relais dès 100", run: group.minimal, finish: false },
  { label: "Séries terminées", run: group.finished, finish: true },
];
function download(groups: readonly AuditGroup[]) {
  asCsv("wuwa-trios", [
    [
      "Équipe",
      "Préparation",
      "DPS des deux passages sans changement de pièces",
      "DPS du premier passage avec essai",
      "Durée du premier passage (s)",
      "DPS des deux passages avec essai",
      "Relais acquis sur 6",
      "Attente (s)",
      "Pièces à changer",
      ...[1, 2, 3].flatMap((n) => [
        "Membre " + n,
        "Recharge (%)",
        "Emplacements",
        "Actions ajoutées",
        "Temps ajouté (s)",
      ]),
    ],
    ...groups.flatMap((group) =>
      attempts(group).map(({ label, run }) => [
        name(group),
        label,
        run.initial ?? "",
        run.first,
        run.duration,
        run.sustained ?? "",
        run.relays,
        run.wait ?? "",
        run.changes,
        ...run.members.flatMap((m) => [
          m.name,
          m.er ?? "",
          m.pieces.join(", "),
          m.extra.join(" → "),
          m.added,
        ]),
      ]),
    ),
  ]);
}
function Strategy({ run }: { run: GroupReplay }) {
  return (
    <>
      <p className={s.hint}>
        Avant changement d’Échos ·{" "}
        {run.initial === null
          ? "deuxième passage incomplet"
          : number(run.initial) + " DPS sur deux passages"}
      </p>
      <p>
        Premier passage · {dps(run.first)} DPS en {seconds(run.duration)}. Sur
        deux passages, {run.relays}/6 relais acquis
        {run.wait ? " et " + seconds(run.wait) + " d’attente" : ""}.
      </p>
      {run.members.map((m) => (
        <div key={m.name}>
          <strong>{m.name}</strong>
          <p className={s.hint}>
            {m.extra.length
              ? m.extra.join(" → ") + " (+" + seconds(m.added) + ")"
              : "Aucune action ajoutée"}
          </p>
          {!!m.pieces.length && (
            <p className={s.hint}>
              Échos {m.pieces.join(", ")} ·{" "}
              {m.er !== null
                ? number(m.er, 2) + " % de recharge"
                : "recharge à contrôler"}
            </p>
          )}
        </div>
      ))}
    </>
  );
}
export function TrioAudit() {
  const [query, filter] = useState("");
  const [sort, order] = useState("source");
  const [gear, choose] = useState("tout");
  const entries = auditGroups.filter(
    (g) =>
      norm(name(g)).includes(norm(query)) &&
      (gear === "tout" ||
        (gear === "sans"
          ? !g.minimal.changes || !g.finished.changes
          : g.minimal.changes !== g.finished.changes)),
  );
  if (sort === "dps")
    entries.sort(
      (a, b) => (b.minimal.sustained ?? 0) - (a.minimal.sustained ?? 0),
    );
  if (sort === "gain")
    entries.sort(
      (a, b) =>
        (b.minimal.sustained ?? 0) -
        (b.finished.sustained ?? 0) -
        (a.minimal.sustained ?? 0) +
        (a.finished.sustained ?? 0),
    );
  if (sort === "nom")
    entries.sort((a, b) => name(a).localeCompare(name(b), "fr"));
  const faster = auditGroups.filter(
    (g) => (g.minimal.sustained ?? 0) > (g.finished.sustained ?? 0),
  ).length;
  return (
    <section className={s.card} id="comparatif">
      <div className={s.rowBetween}>
        <h2>Deux passages en équipe</h2>
        <button
          type="button"
          className={s.button}
          disabled={!entries.length}
          onClick={() => download(entries)}
        >
          Exporter les trios en CSV
        </button>
      </div>
      <p>
        Sur {faster} des {auditGroups.length} trios, passer la main dès que le
        Concerto est prêt donne plus de DPS. Finir la série ajoutée peut réduire
        le nombre d’Échos à changer. Les deux calculs incluent les temps
        d’attente et les pertes de statistiques des pièces proposées.
      </p>
      <div className={s.grid}>
        <label className={s.field}>
          Personnage du trio
          <input
            type="search"
            value={query}
            onChange={(e) => filter(e.target.value)}
            placeholder="Iuno, Denia, Verina…"
          />
        </label>
        <label className={s.field}>
          Équipement
          <select value={gear} onChange={(e) => choose(e.target.value)}>
            <option value="tout">Tous les essais</option>
            <option value="sans">Sans changer d’Échos</option>
            <option value="different">Nombre de pièces différent</option>
          </select>
        </label>
        <label className={s.field}>
          Trier les trios
          <select value={sort} onChange={(e) => order(e.target.value)}>
            <option value="source">Ordre des modèles</option>
            <option value="nom">Ordre alphabétique</option>
            <option value="dps">DPS au relais</option>
            <option value="gain">Écart entre les méthodes</option>
          </select>
        </label>
      </div>
      <div className={s.rowBetween}>
        <span className={s.hint} role="status">
          {entries.length} sur {auditGroups.length} trios · DPS moyens sur deux
          passages
        </span>
        <Link href="/methode#equipes" className={s.link}>
          Méthode et sources →
        </Link>
      </div>
      <div className={css.list}>
        {entries.map((g) => (
          <details key={g.id} className={css.trio}>
            <summary>
              <span className={css.trioLine}>
                <strong>{name(g)}</strong>
                {attempts(g).map(({ label, run }) => (
                  <span key={label}>
                    <small>{label}</small>
                    <b>
                      {dps(run.sustained)}
                      {run.sustained ? " DPS" : ""}
                    </b>
                    <small>
                      {run.changes
                        ? run.changes +
                          " pièce" +
                          (run.changes === 1 ? "" : "s")
                        : "Échos inchangés"}
                    </small>
                  </span>
                ))}
              </span>
            </summary>
            <div className={css.strategies}>
              {attempts(g).map(({ label, run, finish }) => (
                <div key={label}>
                  <h3>{label}</h3>
                  <Strategy run={run} />
                  <Link
                    prefetch={false}
                    href={groupLink(g, finish)}
                    className={s.button}
                  >
                    Tester · {label}
                  </Link>
                </div>
              ))}
            </div>
          </details>
        ))}
        {!entries.length && (
          <p className={css.empty}>Aucun trio avec ces critères.</p>
        )}
      </div>
    </section>
  );
}
