"use client";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { TrioAudit } from "./trio-audit";
import { characterRecord, characterSourceId } from "@/data/lab-projection";
import { rotationCaveats } from "@/data/rotation-caveats";
import {
  auditEntries,
  auditParty,
  auditRates,
  auditSummary,
  caseLink,
  difference,
  type AuditCase,
  type AuditEntry,
} from "@/domain/audit-reference";
import type { Element } from "@/domain/models";
import { elementName, number, seconds, variantName } from "./controls";
import { asCsv, actionName, Metric } from "./report";
import s from "./lab.module.css";
import css from "./audit.module.css";

const normalize = (word: string) =>
  word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const percent = (value: number | null, digits = 1) =>
  value === null ? "—" : number(value, digits) + " %";
const signed = (value: number | null) =>
  value === null
    ? "—"
    : (value >= 0.005 ? "+" : "") +
      percent(Math.abs(value) < 0.005 ? 0 : value, 2);
const share = (x: number, total: number) => percent((100 * x) / total);
const element = (row: AuditEntry) => elementName[row.element as Element];
const label = (row: AuditEntry) => variantName(row.label);
const ranks = [0, 1, 2, 3, 4, 5, 6];
const { roster } = auditSummary;
const missing = (r: AuditEntry) => r.known < r.hits || r.durations < r.casts;
function exportRows(rows: readonly AuditEntry[], seq?: number) {
  const cases = rows.flatMap((r) =>
    r.cases
      .filter((c) => seq === undefined || c.s === seq)
      .map((c) => {
        const rates = auditRates(c);
        return [
          r.name,
          label(r),
          "S" + c.s,
          element(r),
          r.weapon,
          r.rank,
          r.echo,
          c.time,
          c.solo,
          Math.round(rates.solo),
          auditParty(r, c),
          c.duration,
          c.personal,
          Math.round(rates.contribution),
          Number(rates.share.toFixed(3)),
          c.team,
          Math.round(rates.team),
          c.received ?? "",
          c.support ?? "",
          c.assumed,
          c.concerto ?? "",
          c.handoff,
          c.er,
          c.need ?? "",
          c.second ?? "",
          c.earned ?? "",
          c.blocked.join(", "),
          c.healing,
          c.shield,
          c.best.startsWith("status-") ? actionName(c.best) : c.best,
          c.bestDamage ?? "",
          r.durations,
          r.casts,
          r.known,
          r.hits,
          c.buffs.join(" | "),
          r.actions.join(" → "),
          rotationCaveats[r.owner] ?? "",
        ];
      }),
  );
  asCsv("wuwa-audit-" + (seq === undefined ? "sequences" : "s" + seq), [
    [
      "Personnage",
      "Rotation",
      "Séquence",
      "Élément",
      "Arme",
      "Rang",
      "Écho",
      "Durée solo (s)",
      "Dégâts solo",
      "DPS solo",
      "Trio dans l’ordre",
      "Durée du cycle (s)",
      "Dégâts personnels dans le trio",
      "DPS personnel sur le cycle",
      "Part du trio (%)",
      "Dégâts du trio",
      "DPS du trio",
      "Effet des bonus reçus (%)",
      "Effet des bonus transmis sur le trio (%)",
      "Relais supposés au premier passage",
      "Concerto avant relais",
      "Mode du relais",
      "Recharge (%)",
      "Cible de recharge (%)",
      "DPS sur 2 cycles",
      "Relais acquis sur 6",
      "Blocages du deuxième cycle",
      "Soins",
      "Boucliers",
      "Première source en équipe",
      "Dégâts de cette source",
      "Durées documentées",
      "Actions de personnage",
      "Impacts documentés",
      "Impacts",
      "Bonus reçus",
      "Étapes",
      "Limites",
    ],
    ...cases,
  ]);
}
function Compared({
  entry: r,
  current: c,
  choose,
}: {
  entry: AuditEntry;
  current: AuditCase;
  choose: (seq: number) => void;
}) {
  const base = auditRates(r.cases[0]);
  const rates = auditRates(c);
  const cap = Math.max(...r.cases.map((v) => auditRates(v).team));
  const first = "S" + r.cases[0].s;
  return (
    <section className={css.detail} aria-label={"Résultats de " + r.name}>
      <div className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Trio de référence · S{c.s}</p>
          <h3>{auditParty(r, c)}</h3>
        </div>
        <Link className={s.primary} href={caseLink(r, c)} prefetch={false}>
          Retrouver ce trio
        </Link>
      </div>
      <div className={s.metrics}>
        <Metric name="Dégâts en solo">{number(c.solo)}</Metric>
        <Metric name="Dégâts dans le trio">{number(c.personal)}</Metric>
        <Metric name="Part des dégâts">{percent(rates.share)}</Metric>
        <Metric name="Bonus reçus">{signed(c.received)}</Metric>
        <Metric name="Effet sur le trio">{signed(c.support)}</Metric>
      </div>
      <p className={s.hint}>
        Les bonus reçus indiquent le gain personnel dû aux alliés. L’effet sur
        le trio mesure la variation du DPS total quand {r.name} transmet ses
        bonus. Chaque comparaison conserve les mêmes actions et les mêmes
        impacts.
      </p>
      <div className={css.split}>
        <div className={css.section}>
          <div className={s.rowBetween}>
            <h3>Séquences de {r.name}</h3>
            <button
              type="button"
              className={s.link}
              onClick={() => exportRows([r])}
            >
              CSV des séquences
            </button>
          </div>
          <p className={s.hint}>
            Variation par rapport à {first}. Seul le rang de séquence de{" "}
            {r.name} change.
          </p>
          <div
            className={css.ranks}
            role="group"
            aria-label="Comparer les séquences"
          >
            <div className={css.rankHeader}>
              <span>Rang</span>
              <span>Solo</span>
              <span>Écart</span>
              <span>Trio</span>
              <span>Écart</span>
            </div>
            {r.cases.map((row) => {
              const v = auditRates(row);
              return (
                <button
                  key={row.s}
                  className={css.rank}
                  type="button"
                  aria-pressed={row.s === c.s}
                  onClick={() => choose(row.s)}
                >
                  <span>S{row.s}</span>
                  <b>{number(v.solo)}</b>
                  <span>{signed(difference(v.solo, base.solo))}</span>
                  <b className={css.bar}>
                    <i style={{ width: (100 * v.team) / cap + "%" }} />
                    {number(v.team)}
                  </b>
                  <span>{signed(difference(v.team, base.team))}</span>
                </button>
              );
            })}
          </div>
          <p className={s.hint}>
            Un écart nul signifie que la séquence ne change pas le DPS de ce
            scénario. Certaines conditions et certains effets ne sont pas
            simulés.
          </p>
          <p>
            <b>Première source de dégâts</b>
            <br />
            {c.best.startsWith("status-")
              ? actionName(c.best)
              : c.best || "Indéterminée"}{" "}
            {c.bestDamage != null && " · " + number(c.bestDamage)}
          </p>
          {(c.healing > 0 || c.shield > 0) && (
            <p>
              Soins estimés · {number(c.healing)}
              <br />
              Boucliers générés · {number(c.shield)}
            </p>
          )}
        </div>
        <div className={css.section}>
          <h3>Conditions du test</h3>
          <p>
            {r.name} niv. {r.level} · {r.weapon} R{r.rank}
            {r.echo && " · " + r.echo}
          </p>
          <dl className={css.stats}>
            <div>
              <dt>Chrono solo / trio</dt>
              <dd>
                {seconds(c.time)} / {seconds(c.duration)}
              </dd>
            </div>
            <div>
              <dt>Concerto à la sortie</dt>
              <dd>
                {c.concerto !== null ? number(c.concerto, 2) + " · " : ""}
                {c.handoff}
              </dd>
            </div>
            <div>
              <dt>Recharge / cible</dt>
              <dd>
                {percent(c.er)} / {percent(c.need)}
              </dd>
            </div>
            <div>
              <dt>Durées documentées</dt>
              <dd>
                {r.durations} / {r.casts}
              </dd>
            </div>
            <div>
              <dt>Impacts horodatés</dt>
              <dd>
                {r.known} / {r.hits}
              </dd>
            </div>
          </dl>
          <p className={c.earned === 6 ? s.success : s.warning}>
            {c.assumed
              ? c.assumed +
                " relais supposé" +
                (c.assumed > 1 ? "s" : "") +
                " au premier passage. "
              : "Tous les relais du premier passage sont acquis. "}
            {c.second
              ? "Sur deux cycles, le trio atteint " +
                number(c.second) +
                " DPS avec " +
                c.earned +
                "/6 relais acquis."
              : "Deuxième passage bloqué" +
                (c.blocked.length ? " pour " + c.blocked.join(", ") : "") +
                "."}
          </p>
          <p className={s.hint}>{rotationCaveats[r.owner]}</p>
          <details>
            <summary>Bonus reçus · {c.buffs.length}</summary>
            {c.buffs.length ? (
              <ul>
                {c.buffs.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            ) : (
              <p>Aucun bonus allié identifié sur ces impacts.</p>
            )}
          </details>
          <details>
            <summary>Enchaînement · {r.actions.length} étapes</summary>
            <ol>
              {r.actions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ol>
          </details>
          {c.warnings.length > 0 && (
            <p className={s.hint}>
              Le solo laisse de côté les effets qui demandent un partenaire, un
              signal externe ou un coup critique confirmé.
            </p>
          )}
        </div>
      </div>
      <div className={s.row}>
        <Link
          className={s.link}
          href={"/data?fiche=" + characterSourceId(r.owner)}
        >
          Talents et séquences →
        </Link>
        <Link className={s.link} href="/methode#temps">
          Sources du chronométrage →
        </Link>
      </div>
    </section>
  );
}

function SearchableAudit({
  start,
  rank,
}: {
  start?: AuditEntry;
  rank: number;
}) {
  const [query, setQuery] = useState(start?.name ?? "");
  const [seq, setSeq] = useState(rank);
  const [selected, setSelected] = useState(start?.id);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("nom");
  const matches = auditEntries.filter((r) =>
    normalize([r.name, r.label, element(r), r.owner].join(" ")).includes(
      normalize(query),
    ),
  );
  function visible(r: AuditEntry, c: AuditCase) {
    return !(
      (filter === "time" && !missing(r)) ||
      (filter === "support" && !c.support) ||
      (filter === "repeat" && c.earned !== 6) ||
      (filter === "assumed" && !c.assumed)
    );
  }
  const entries = matches.flatMap((r) => {
    const c = r.cases.find((x) => x.s === seq);
    if (!c || !visible(r, c)) return [];
    return [{ r, c, d: auditRates(c) }];
  });
  if (sort !== "nom")
    entries.sort((a, b) =>
      sort === "solo"
        ? b.d.solo - a.d.solo
        : sort === "part"
          ? b.d.contribution - a.d.contribution
          : sort === "team"
            ? b.d.team - a.d.team
            : sort === "gain"
              ? (b.c.support ?? 0) - (a.c.support ?? 0)
              : a.c.time - b.c.time,
    );
  const hiddenRanks = matches.filter((r) => !r.cases.some((x) => x.s === seq));
  function select(id?: string, next = seq) {
    if (
      id &&
      !auditEntries.find((r) => r.id === id)?.cases.some((c) => c.s === next)
    )
      id = undefined;
    const anchor =
      id && selected === id && next !== seq
        ? document.getElementById("audit-" + id)
        : null;
    const previousPosition = anchor?.getBoundingClientRect().top;
    setSelected(id);
    setSeq(next);
    const url = new URL(location.href);
    if (id) url.searchParams.set("rotation", id);
    else url.searchParams.delete("rotation");
    url.searchParams.set("s", String(next));
    window.history.replaceState(null, "", url);
    if (
      anchor &&
      previousPosition !== undefined &&
      previousPosition < window.innerHeight
    ) {
      requestAnimationFrame(() => {
        if (anchor.isConnected)
          window.scrollBy({
            top: anchor.getBoundingClientRect().top - previousPosition,
            behavior: "instant",
          });
      });
    }
  }
  const reset = () => {
    setQuery("");
    setFilter("");
    setSort("nom");
    select(undefined, 0);
  };
  const count = new Set(entries.map(({ r }) => r.owner)).size;
  return (
    <section className={s.card} id="personnages">
      <div className={s.rowBetween}>
        <div>
          <h2>Résultats par personnage</h2>
          <p className={s.hint}>
            Sélectionne une rotation pour voir ses séquences et les bonus
            appliqués.
          </p>
        </div>
        <button
          className={s.button}
          type="button"
          disabled={!entries.length}
          onClick={() =>
            exportRows(
              entries.map((e) => e.r),
              seq,
            )
          }
        >
          Exporter le tableau S{seq}
        </button>
      </div>
      <div className={css.filters}>
        <label className={s.field}>
          Personnage ou élément
          <input
            type="search"
            placeholder="Ex. Iuno, Glacio…"
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              select();
            }}
          />
        </label>
        <label className={s.field}>
          Séquence
          <select
            value={seq}
            onChange={(e) => select(selected, Number(e.target.value))}
          >
            {ranks.map((n) => (
              <option key={n} value={n}>
                S{n}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Afficher
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Tous les résultats</option>
            <option value="support">Bonus transmis mesurables</option>
            <option value="repeat">Deux cycles, six relais acquis</option>
            <option value="assumed">Relais supposé dans le trio</option>
            <option value="time">Temps à préciser</option>
          </select>
        </label>
        <label className={s.field}>
          Trier par
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="nom">Nom</option>
            <option value="solo">DPS solo</option>
            <option value="part">DPS personnel en équipe</option>
            <option value="team">DPS du trio</option>
            <option value="gain">Effet sur le trio</option>
            <option value="time">Durée solo croissante</option>
          </select>
        </label>
      </div>
      <div className={s.rowBetween}>
        <span className={s.hint} role="status">
          {count} personnage{count !== 1 ? "s" : ""} · {entries.length} rotation
          {entries.length !== 1 ? "s" : ""} à S{seq}
        </span>
        <button type="button" className={s.link} onClick={reset}>
          Réinitialiser
        </button>
      </div>
      <div className={css.list}>
        <div className={css.labels} aria-hidden="true">
          <span>Personnage et rotation</span>
          <span>Durée solo</span>
          <span>DPS solo</span>
          <span>
            DPS personnel
            <br />
            en équipe
          </span>
          <span>DPS du trio</span>
          <span>Part du trio</span>
          <span />
        </div>
        {entries.map(({ r, c, d }) => {
          const icon = characterRecord(r.owner)?.icon;
          const open = selected === r.id;
          return (
            <article
              className={css.item}
              data-open={open}
              id={"audit-" + r.id}
              key={r.id}
            >
              <button
                type="button"
                className={css.overview}
                aria-expanded={open}
                onClick={() => select(open ? undefined : r.id)}
              >
                <span className={css.identity}>
                  {icon && (
                    <Image
                      unoptimized
                      width={43}
                      height={43}
                      alt=""
                      src={icon}
                    />
                  )}
                  <span>
                    <b>
                      {r.name} · S{c.s}
                    </b>
                    <small>{label(r)}</small>
                  </span>
                </span>
                <span className={css.time}>
                  <small>Durée solo</small>
                  {seconds(c.time)}
                </span>
                <span className={css.solo}>
                  <small>DPS solo</small>
                  {number(d.solo)}
                </span>
                <span className={css.mine}>
                  <small>En équipe</small>
                  {number(d.contribution)}
                </span>
                <span className={css.total}>
                  <small>Trio</small>
                  {number(d.team)}
                </span>
                <span className={css.part}>
                  <small>Part du trio</small>
                  {percent(d.share)}
                  <i>
                    <i style={{ width: d.share + "%" }} />
                  </i>
                </span>
                <span className={css.toggle} aria-hidden="true">
                  {open ? "−" : "+"}
                </span>
              </button>
              {open && (
                <Compared
                  entry={r}
                  current={c}
                  choose={(n) => {
                    if (
                      !visible(
                        r,
                        r.cases.find((v) => v.s === n)!,
                      )
                    )
                      setFilter("");
                    select(r.id, n);
                  }}
                />
              )}
            </article>
          );
        })}
        {!entries.length && (
          <p className={css.empty}>Aucun résultat pour cette sélection.</p>
        )}
      </div>
      {!!hiddenRanks.length && (
        <div className={s.row}>
          <span className={s.hint}>Autres séquences disponibles</span>
          {hiddenRanks.map((r) => (
            <button
              type="button"
              className={s.chip}
              key={r.id}
              onClick={() => {
                setFilter("");
                select(r.id, r.cases[0].s);
                setQuery(r.name);
              }}
            >
              {r.name} · {label(r)} · S{r.cases[0].s}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function AuditPage() {
  const params = useSearchParams();
  const trios = params.get("vue") === "trios";
  const row = auditEntries.find((v) => v.id === params.get("rotation"));
  const n = Number(params.get("s"));
  const rank = (row ? row.cases.some((c) => c.s === n) : ranks.includes(n))
    ? n
    : (row?.cases[0].s ?? 0);
  return (
    <>
      <section className={s.hero}>
        <div>
          <p className={s.kicker}>Calculs de référence · Chrono du défi</p>
          <h1>Audit des DPS</h1>
        </div>
        <div className={s.metrics}>
          <Metric name="Personnages">{roster.actors}</Metric>
          <Metric name="Rotations">{roster.variants}</Metric>
          <Metric name="Cas avec séquences">{auditSummary.tests}</Metric>
          <Metric name="Durées documentées">
            {share(roster.durations, roster.casts)}
          </Metric>
          <Metric name="Impacts horodatés">
            {share(roster.impacts, roster.hits)}
          </Metric>
        </div>
        <p className={s.hint}>
          Modèles du site contre une cible de niveau 90 à 10 % de résistance.
          Les statistiques de ta Box restent privées et ne modifient pas ce
          tableau.
        </p>
        <nav className={s.row} aria-label="Vue de l’audit">
          <Link
            className={trios ? s.button : s.primary}
            aria-current={!trios ? "page" : undefined}
            href="/audit"
          >
            Par personnage
          </Link>
          <Link
            className={trios ? s.primary : s.button}
            aria-current={trios ? "page" : undefined}
            href="/audit?vue=trios"
          >
            Comparer les {auditSummary.teams} trios
          </Link>
        </nav>
      </section>
      {trios ? (
        <TrioAudit />
      ) : (
        <>
          <section className={s.card}>
            <div className={s.rowBetween}>
              <h2>Lire les résultats</h2>
              <Link className={s.link} href="/methode">
                Sources et limites →
              </Link>
            </div>
            <p>
              En solo, les dégâts moyens couvrent la rotation du personnage. En
              équipe, ses dégâts et ceux du trio sont divisés par la durée du
              cycle complet. La composition et les équipements changent selon le
              test.
            </p>
            <details>
              <summary>
                Recharge et relais des {auditSummary.teams} trios
              </summary>
              <p>
                Le tableau montre le premier passage des modèles de départ. Le
                mode automatique peut supposer un relais avec une jauge de
                Concerto incomplète. Les résultats détaillés le signalent.
              </p>
              <p>
                Avec les fiches initiales, {auditSummary.paid} trios terminent
                deux passages. Parmi eux, {auditSummary.earned} obtiennent les
                six relais. En préparant les relais et en terminant les séries,
                {auditSummary.prepared} y parviennent. Avec les changements
                d’Échos proposés, {auditSummary.adjusted} sur{" "}
                {auditSummary.teams} enchaînent deux cycles avec les six relais
                acquis. Les bonus et les timings restent à confirmer en jeu.
              </p>
            </details>
            <div className={s.row}>
              <button
                type="button"
                className={s.button}
                onClick={() => exportRows(auditEntries)}
              >
                Télécharger les {auditSummary.tests} cas en CSV
              </button>
              <Link className={s.link} href="/team-dps#trios">
                Tester un trio →
              </Link>
              <Link className={s.link} href="/team-dps?chrono=tous#chronos">
                Chronos publics par équipe →
              </Link>
            </div>
          </section>
          <SearchableAudit start={row} rank={rank} />
        </>
      )}
    </>
  );
}
