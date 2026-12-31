"use client";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { characterRecord, characterSourceId } from "@/data/lab-projection";
import { rotationCaveats } from "@/data/rotation-caveats";
import { calcEchoSource } from "@/domain/echo-contacts";
import {
  resourceSource,
  energySource,
  hitEnergySource,
} from "@/domain/energy-model";
import {
  irisSource,
  wuwaLabSource,
  wuwaSimSource,
} from "@/domain/community-timing";
import {
  coverage,
  rotationAudit,
  type RotationReview,
} from "@/domain/rotation-audit";
import { pickRotation, saveLabSettings } from "@/storage/lab-settings";
import { number, seconds, variantName, elementName } from "./controls";
import { asCsv, Metric } from "./report";
import { samples } from "./samples";
import s from "./lab.module.css";
import m from "./method.module.css";

const ratio = (value: number, total: number) =>
  total ? number((100 * value) / total, 1) + " %" : "—";
const norm = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const tooltip = (row: RotationReview) =>
  row.min > 0
    ? "S" + row.min + " à S6"
    : row.max < 6
      ? row.max === 0
        ? "S0"
        : "S0 à S" + row.max
      : "S0 à S6";

function saveAudit(rows: RotationReview[]) {
  const rounded = (n: number) => Number(n.toFixed(5));
  asCsv("wuwa-sources-et-durees", [
    [
      "Personnage",
      "Scénario",
      "Séquences",
      "Durées documentées",
      "Actions de personnage",
      "Impacts documentés",
      "Impacts",
      "Animation (s)",
      "Chrono (s)",
      "Temps suspendu (s)",
      "Référence Prydwen (s)",
      "Images WuwaLAB",
      "Images I.R.I.S.",
      "Source des commandes",
      "Source du total",
      "Source de l’Écho",
      "Impacts d’Écho horodatés",
      "Impacts d’Écho prévus",
      "Points à vérifier",
    ],
    ...rows.map((r) => [
      r.name,
      variantName(r.variant),
      tooltip(r),
      r.durations,
      r.casts,
      r.impacts,
      r.hits,
      rounded(r.animation),
      rounded(r.combat),
      rounded(r.freeze),
      r.reference?.seconds ?? "",
      r.lab ? wuwaLabSource(r.lab) : "",
      r.iris ? irisSource(r.iris) : "",
      r.sim ? wuwaSimSource : "",
      r.reference?.url ?? "",
      r.echoSource ? calcEchoSource(r.echoSource) : "",
      r.echoImpacts,
      r.echoContacts,
      rotationCaveats[r.resonatorId] ?? "",
    ]),
  ]);
}
function Measure({
  value,
  total,
  label,
}: {
  value: number;
  total: number;
  label: string;
}) {
  return (
    <span className={m.measure}>
      <span>
        <span className={m.mobile}>{label} </span>
        {value} / {total}
      </span>
      <span className={m.track} aria-hidden="true">
        <span style={{ width: (100 * value) / Math.max(1, total) + "%" }} />
      </span>
    </span>
  );
}
function Recipe({ row: r }: { row: RotationReview }) {
  const image = characterRecord(r.resonatorId)?.icon;
  const b = samples.find((b) => b.id === r.buildId);
  const [open, setOpen] = useState(false);
  const missing = r.details.filter(
    (x) => !x.documented || (x.hits && !x.hitTimes),
  );
  return (
    <details
      className={m.recipe}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <span className={m.who}>
          {image && (
            <Image unoptimized width={43} height={43} alt="" src={image} />
          )}
          <span>
            <strong>{r.name}</strong>
            <small>{variantName(r.variant)}</small>
          </span>
        </span>
        <Measure value={r.durations} total={r.casts} label="Durées" />
        <Measure value={r.impacts} total={r.hits} label="Impacts" />
        <span className={m.number}>
          <span className={m.mobile}>Défi </span>
          {seconds(r.combat)}
        </span>
        <span className={m.number}>
          <span className={m.mobile}>Temps réel </span>
          {seconds(r.animation)}
        </span>
        <span className={m.ref}>
          <span className={m.mobile}>Prydwen </span>
          {r.reference ? seconds(r.reference.seconds) : "—"}
        </span>
      </summary>
      {open && (
        <div className={m.body}>
          <div className={s.row}>
            <span className={s.badge}>
              {elementName[r.element]} · {tooltip(r)}
            </span>
            <span className={s.hint}>
              {r.steps} étapes au total · {seconds(r.freeze)} d’arrêt du chrono
            </span>
            {!!r.defaultTarget && (
              <span className={s.hint}>
                Cible du scénario par défaut ·{" "}
                {seconds(r.defaultTarget.seconds)}
              </span>
            )}
          </div>
          <p>
            {rotationCaveats[r.resonatorId]} {r.note}
          </p>
          {missing.length > 0 && (
            <p className={s.hint}>
              <b>À chronométrer</b> ·{" "}
              {[
                ...new Set(
                  missing.map(
                    (x) =>
                      x.label +
                      (x.documented
                        ? " (impacts)"
                        : x.hitTimes
                          ? " (durée sur le terrain)"
                          : ""),
                  ),
                ),
              ].join(" · ")}
            </p>
          )}
          <div className={s.row}>
            {b && b.sequence >= r.min && b.sequence <= r.max && (
              <Link
                className={s.button}
                href="/personal-dps#timing"
                onClick={() => {
                  pickRotation(b.id, r.id);
                  saveLabSettings({ selectedBuildId: b.id });
                }}
              >
                Examiner le modèle
              </Link>
            )}
            <Link
              href={"/data?fiche=" + characterSourceId(r.resonatorId)}
              className={s.link}
            >
              Fiche
            </Link>
            {r.lab && (
              <a
                href={wuwaLabSource(r.lab)}
                className={s.link}
                rel="noreferrer"
                target="_blank"
              >
                WuwaLAB →
              </a>
            )}
            {r.echoSource && (
              <a
                href={calcEchoSource(r.echoSource)}
                target="_blank"
                rel="noreferrer"
                className={s.link}
              >
                Écho · WuWa Calc →
              </a>
            )}
            {r.iris && (
              <a
                className={s.link}
                href={irisSource(r.iris)}
                target="_blank"
                rel="noreferrer"
              >
                I.R.I.S. →
              </a>
            )}
            {r.sim && (
              <a
                href={wuwaSimSource}
                className={s.link}
                rel="noreferrer"
                target="_blank"
              >
                WuWaSim →
              </a>
            )}
            {r.reference && (
              <a
                href={r.reference.url}
                className={s.link}
                rel="noreferrer"
                target="_blank"
              >
                Prydwen · {r.reference.label} →
              </a>
            )}
          </div>
        </div>
      )}
    </details>
  );
}

export function Method() {
  const all = useMemo(
    () =>
      rotationAudit(samples).sort((a, b) => a.name.localeCompare(b.name, "fr")),
    [],
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("");
  const rows = all.filter(
    (r) =>
      norm(
        [r.name, r.resonatorId, r.variant, elementName[r.element]].join(" "),
      ).includes(norm(query)) &&
      (filter === "ref"
        ? r.reference
        : filter === "missing"
          ? r.impacts < r.hits || r.durations < r.casts
          : filter === "full"
            ? r.durations === r.casts
            : filter === "sim"
              ? r.sim
              : filter === "iris"
                ? r.iris
                : filter === "lab"
                  ? r.lab
                  : true),
  );
  if (sort)
    rows.sort((a, b) =>
      sort === "hits"
        ? a.impacts / Math.max(1, a.hits) - b.impacts / Math.max(1, b.hits)
        : sort === "timer"
          ? a.combat - b.combat
          : a.durations / a.casts - b.durations / b.casts,
    );
  const c = coverage(rows);
  return (
    <div className={s.page}>
      <section className={s.hero}>
        <div>
          <p className={s.kicker}>Audit des rotations</p>
          <h1>Sources et méthode</h1>
          <p className={s.hint}>
            <Link href="/audit">
              Comparer les DPS par personnage et par séquence →
            </Link>
          </p>
        </div>
        <div className={s.metrics}>
          <Metric name="Personnages · variantes">
            {c.actors} · {c.variants}
          </Metric>
          <Metric
            name={"Durées · " + number(c.durations) + " / " + number(c.casts)}
          >
            {ratio(c.durations, c.casts)}
          </Metric>
          <Metric
            name={"Impacts · " + number(c.impacts) + " / " + number(c.hits)}
          >
            {ratio(c.impacts, c.hits)}
          </Metric>
          <Metric name="Totaux Prydwen">
            {c.references} / {c.variants}
          </Metric>
        </div>
        <p className={s.hint}>
          Ces pourcentages mesurent la couverture des sources pour les modèles
          affichés. L’exactitude des DPS en jeu reste à vérifier. Les
          répétitions comptent. Les taux portent sur les actions de personnage,
          dont les Outros offensives. Les étapes sans attaque et les Échos sont
          décomptés séparément.
        </p>
        <p className={s.hint}>
          Échos des modèles · {c.echoWindows} sur {c.echoCasts} ont une fenêtre
          documentée. {c.echoImpacts} impacts sur {c.echoContacts} ont un
          horaire publié.
        </p>
      </section>
      <section className={s.card}>
        <header className={s.rowBetween}>
          <h2>Comparer les variantes</h2>
          <div className={s.row}>
            <a className={s.link} href="#temps">
              Lire les chronos
            </a>
            <button
              type="button"
              className={s.button}
              disabled={!rows.length}
              onClick={() => saveAudit(rows)}
            >
              Exporter le tableau CSV
            </button>
          </div>
        </header>
        <div className={m.filters}>
          <label className={s.field}>
            Personnage ou élément
            <input
              type="search"
              value={query}
              placeholder="Ex. Verina, Fusion…"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className={s.field}>
            Couverture
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Tous les modèles</option>
              <option value="missing">Avec des temps manquants</option>
              <option value="full">Toutes les durées de personnage</option>
              <option value="lab">Données de WuwaLAB</option>
              <option value="iris">Données d’I.R.I.S.</option>
              <option value="sim">Données de WuWaSim</option>
              <option value="ref">Avec un total Prydwen</option>
            </select>
          </label>
          <label className={s.field}>
            Trier par
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="">Nom du personnage</option>
              <option value="casts">Durées les moins couvertes</option>
              <option value="hits">Impacts les moins couverts</option>
              <option value="timer">Chrono du défi croissant</option>
            </select>
          </label>
        </div>
        <p className={s.hint} role="status">
          {rows.length} variante{rows.length !== 1 ? "s" : ""} · Ouvre une ligne
          pour consulter les limites et les sources du personnage. Les colonnes
          de temps utilisent le modèle sans modification personnelle.
        </p>
        <div className={m.list}>
          <div className={m.head}>
            <span>Personnage · rotation</span>
            <span>Durées</span>
            <span>Impacts</span>
            <span>Défi</span>
            <span>Temps réel</span>
            <span>Prydwen</span>
          </div>
          {rows.map((row) => (
            <Recipe key={row.id} row={row} />
          ))}
          {!rows.length && (
            <button
              className={s.button}
              onClick={() => {
                setFilter("");
                setQuery("");
              }}
            >
              Réinitialiser la recherche
            </button>
          )}
        </div>
      </section>
      <section className={s.card} id="temps">
        <h2>Lire les chronos</h2>
        <div className={m.notes}>
          <div>
            <h3>Animation et impact</h3>
            <p>
              Le personnage peut reprendre une action avant l’arrivée d’un
              projectile. Le tableau utilise les animations de{" "}
              <a
                className={s.link}
                href="https://wuwalab.com/characters/verina/"
                target="_blank"
                rel="noreferrer"
              >
                WuwaLAB
              </a>{" "}
              et d’
              <a
                className={s.link}
                href={irisSource("1301")}
                target="_blank"
                rel="noreferrer"
              >
                I.R.I.S.
              </a>{" "}
              à 60 images par seconde, avec les impacts associés à leurs
              multiplicateurs. Les annulations possibles restent indicatives.
              Dans les fiches I.R.I.S., l’image 1 correspond au début du geste.
              Un impact à l’image 31 arrive donc après 0,5 s.
            </p>
          </div>
          <div>
            <h3>Prochaine commande</h3>
            <p>
              En complément,{" "}
              <a
                className={s.link}
                href={wuwaSimSource}
                target="_blank"
                rel="noreferrer"
              >
                WuWaSim
              </a>{" "}
              indique l’ouverture de la prochaine commande ou la fin de
              compétence. Ce délai peut différer de l’animation complète. Les
              frappes sont horodatées quand les identifiants et le nombre de
              coups correspondent.
            </p>
          </div>
          <div>
            <h3>Chrono du défi</h3>
            <p>
              Il retranche les arrêts du minuteur documentés. Les bonus et les
              recharges suivent cette horloge. Quand seul le temps suspendu est
              connu, la pause commence au début de l’action. Une rotation
              entièrement figée repasse en temps réel.
            </p>
          </div>
          <div>
            <h3>Temps de référence</h3>
            <p>
              Les guides{" "}
              <a
                className={s.link}
                href="https://www.prydwen.gg/wuthering-waves/characters/"
                rel="noreferrer"
                target="_blank"
              >
                Prydwen
              </a>{" "}
              donnent une durée globale pour leurs propres enchaînements. La
              calibration est facultative. Elle étire ou réduit les durées
              estimées en conservant tes mesures.
            </p>
          </div>
        </div>
        <p className={s.hint}>
          Dans{" "}
          <Link href="/personal-dps#timing" className={s.link}>
            DPS personnel
          </Link>
          , choisis un chrono ou mesure une action avec ta vidéo. Le profil de
          départ conserve la durée de référence du scénario quand elle existe.
          Les temps manquants utilisent des profils d’action et des impacts
          régulièrement espacés. Les données communautaires ont été consultées
          le 31 décembre 2026.
        </p>
      </section>
      <section className={s.card} id="sorties">
        <h2>Temps de sortie et impacts hors terrain</h2>
        <p>
          Chez Lynae, WuwaLAB place la fin de l’animation à l’image 159 et le
          dernier des 22 impacts à l’image 164. Phoebe frappe 8 fois entre les
          images 30 et 135. Les dégâts indiqués par leurs fiches sont répartis
          entre les coups sans multiplier les arrondis.
        </p>
        <p>
          Pour les chronos Défi et Animation, le calcul solo attend la fin de
          cette fenêtre pour observer tous les coups. Les instants documentés
          sont comptés dans la couverture des impacts. La durée du changement
          reste estimée. Les marqueurs isolés à l’image zéro, sans durée, ne
          suffisent pas à dater un coup.
        </p>
        <p>
          En équipe automatique, « Superposer les Outros » teste un changement
          immédiat. Les impacts en attente restent attribués à leur auteur et
          peuvent arriver pendant le passage suivant. Les durées saisies, les
          rotations personnalisées et les durées globales calibrées sont
          conservées. Cette hypothèse ne valide pas le Concerto disponible.
        </p>
      </section>
      <section className={s.card} id="temps-echos">
        <h2>Transformations et invocations d’Échos</h2>
        <p>
          Les{" "}
          <a
            className={s.link}
            href="https://github.com/jjc-astra/wuwa-calc-data/tree/241dde8831126efaa4efbaf1d49afd394370dded/data/mechanics/echoes"
            target="_blank"
            rel="noreferrer"
          >
            fiches de WuWa Calc
          </a>{" "}
          donnent une fenêtre en images à 60 i/s. Les transformations utilisent
          leur durée complète. Une invocation simultanée accompagne l’action
          suivante. Si la rotation s’achève sur une invocation, le calcul
          conserve sa fenêtre d’observation.
        </p>
        <p>
          Les projectiles peuvent arriver après la prochaine commande. Lorsque
          seuls le début et la fin d’une rafale sont publiés, les impacts
          intermédiaires sont estimés. Le relevé vidéo permet de préciser un
          impact tardif en cochant « Accepter des impacts après la fin de
          l’action ».
        </p>
        <p>
          Les gains d’Échos documentés sont crédités à chaque impact. Le porteur
          reçoit la base, ses alliés la moitié, chacun avec sa recharge. Le
          premier impact d’Impermanence Heron restitue aussi 10 points fixes au
          porteur. Les frappes hors de la fenêtre étudiée ne rapportent rien
          pendant ce passage.
        </p>
      </section>
      <section className={s.card} id="equipes">
        <h2>Combien de temps dure une rotation d’équipe ?</h2>
        <p>
          Les résultats publics de WuWa Calc donnent la durée de l’ouverture, de
          la première boucle et de la boucle moyenne. Ils séparent la présence
          de chaque membre et l’attente entre les actions. Nous avons retenu 96
          rotations de 80 trios, dont 35 avec un avertissement visible sur
          demande. Les 22 cas avec erreur de simulation ont été écartés.
        </p>
        <p>
          Ces essais utilisent une cible de niveau 100 à 20 % de résistance.
          Leur ordre peut inclure plusieurs passages du même personnage. Les
          copier comme durée cible fausserait le temps de présence et les
          fenêtres de bonus de ta propre équipe.
        </p>
        <div className={s.row}>
          <Link className={s.primary} href="/team-dps?chrono=tous#chronos">
            Consulter les chronos des trios →
          </Link>
          <a
            target="_blank"
            rel="noreferrer"
            className={s.link}
            href="https://github.com/jjc-astra/wuwa-calc-data/tree/241dde8831126efaa4efbaf1d49afd394370dded/data/character_results"
          >
            Source des rotations et des résultats →
          </a>
        </div>
      </section>
      <section className={s.card} id="energie">
        <h2>Énergie de Libération et Concerto</h2>
        <div className={m.notes}>
          <div>
            <h3>Coût et lancement</h3>
            <p>
              Les coûts de Libération proviennent des talents Encore de 54
              personnages. Phrolova et Lucilla utilisent des mécanismes
              spéciaux. La jauge de Libération démarre pleine sauf réglage ou
              scénario différent. Le coût est débité au lancement, une seule
              fois pour une Libération en plusieurs phases.
            </p>
          </div>
          <div>
            <h3>Gain des actions</h3>
            <p>
              Les valeurs des coups et du lancement sont regroupées par action
              selon{" "}
              <a
                className={s.link}
                href="https://wuwalab.com/characters/"
                target="_blank"
                rel="noreferrer"
              >
                WuwaLAB
              </a>
              ,{" "}
              <a
                className={s.link}
                href="https://iriscalcs.moe/characters"
                target="_blank"
                rel="noreferrer"
              >
                I.R.I.S.
              </a>{" "}
              ou les{" "}
              <a
                className={s.link}
                href={energySource}
                target="_blank"
                rel="noreferrer"
              >
                tables de WuWaSim
              </a>
              . Pour les résultats marqués « Jeu 3.8 », la{" "}
              <a
                className={s.link}
                href={hitEnergySource}
                target="_blank"
                rel="noreferrer"
              >
                table des dégâts
              </a>{" "}
              donne les gains par coup. Les éventuels ajouts au lancement
              peuvent manquer. La simulation suppose que les coups touchent et
              crédite la somme à la fin de l’action. Un gain déjà explicitement
              appliqué ne se cumule pas une seconde fois.
            </p>
          </div>
          <div>
            <h3>Partage entre alliés</h3>
            <p>
              Selon la{" "}
              <a
                className={s.link}
                href={resourceSource}
                target="_blank"
                rel="noreferrer"
              >
                règle de WuWaSim
              </a>
              , une action à 10 points rapporte 10 au lanceur et 5 à chaque
              allié avant leur recharge individuelle. À 140 % de recharge, un
              allié reçoit donc 7 points. Les restitutions fixes sont traitées à
              part. Les bonus de recharge fixes actifs au moment du gain, comme
              celui de Fallacy, s’ajoutent à la valeur de la fiche ou du test
              manuel.
            </p>
          </div>
          <div>
            <h3>Passage de relais</h3>
            <p>
              Le Concerto ne se partage pas. En automatique, un passage de
              relais est supposé réussi même si sa jauge est incomplète. Le
              bilan le signale. En mode manuel ou strict, seuls les relais dont
              les conditions sont remplies déclenchent les effets de sortie et
              d’entrée.
            </p>
            <p>
              « Préparer les relais » ajoute des attaques quand la jauge prévue
              est trop basse. Le calcul conserve la durée des gestes déjà
              mesurés et rejoue les impacts, les bonus et l’énergie avec les
              ajouts. « Finir les séries ajoutées » poursuit la chaîne après 100
              de Concerto pour rendre de l’énergie aux alliés. Une rotation
              libre reste inchangée.
            </p>
            <p>
              Pour Jinhsi, Unison peut remplacer le Concerto. Certaines
              compétences exigent une jauge pleine avant une dépense partielle.
              Ephemeral consomme 70 points, Perennial en consomme 50 et Straw
              Cape en consomme 60. Les gains de Camellya dépendent aussi du
              nombre de pistils consommés.
            </p>
          </div>
        </div>
        <h3>Quelle recharge viser ?</h3>
        <p>
          Pour une Libération standard par passage, le bilan isole les gains
          entre les deux dépenses. Il déduit du coût les restitutions fixes et
          la part apportée par les bonus temporaires, puis divise le reste par
          les gains de base. Le résultat est arrondi au dixième de point de
          recharge supérieur. Une jauge saisie manuellement empêche ce calcul
          pour le personnage concerné.
        </p>
        <p>
          L’essai d’Échos reprend les fiches d’origine et conserve les coûts,
          les ensembles et les statistiques CRIT. Il teste les valeurs
          disponibles sur les pièces 5 étoiles de niveau 25, jusqu’à 12,4 % en
          sous-statistique et 32 % en statistique principale de coût 3. Les deux
          passages sont ensuite rejoués pour vérifier le résultat et recalculer
          les dégâts. Les remplacements restent hypothétiques.
        </p>
        <p className={s.hint}>
          L’énergie reste une estimation. Les gains indéterminés, les orbes des
          ennemis, les bonus conditionnels non modélisés et certains effets hors
          terrain peuvent modifier le résultat. Tu peux saisir ta jauge observée
          en fin de passage dans le{" "}
          <Link className={s.link} href="/team-dps">
            calculateur d’équipe
          </Link>
          .
        </p>
      </section>
      <section className={s.card} id="alterations">
        <h2>Suivre les altérations de la cible</h2>
        <div className={m.notes}>
          <div>
            <h3>Tune Break et Interfered</h3>
            <p>
              Dans les rotations qui prévoient un Tune Break, la cible passe de
              Shifting à Interfered pendant 8 s pour Tune Rupture et Hack ou 30
              s pour Tune Strain. Une seule transition suffit à déclencher les
              réponses de Mornye et de Lynae en mode Tune Rupture. Ces durées
              viennent des{" "}
              <a
                className={s.link}
                href="https://github.com/jjc-astra/wuwa-calc-data/blob/241dde8831126efaa4efbaf1d49afd394370dded/data/mechanics/system/system.json"
                target="_blank"
                rel="noreferrer"
              >
                règles de WuWa Calc
              </a>
              .
            </p>
          </div>
          <div>
            <h3>Between the Stars</h3>
            <p>
              Un même personnage ne peut contribuer qu’une fois au bonus
              d’Aemeath, même s’il applique Shifting et participe à la réponse.
              Silent Protection passe de 10 à 20 % pour le seul allié qui
              applique l’effet correspondant après la sortie. L’amélioration
              expire avec le bonus initial au bout de 20 s.
            </p>
          </div>
          <div>
            <h3>Cumuls et relais</h3>
            <p>
              Un même ennemi conserve ses cumuls au changement de personnage. Le
              dernier membre qui en ajoute détermine le niveau du prochain dégât
              périodique. Dans « Impacts et bonus appliqués », coche «
              Altérations seules » pour vérifier les valeurs à chaque instant.
            </p>
          </div>
          <div>
            <h3>Spectro Frazzle et Aero Erosion</h3>
            <p>
              Le premier impact arrive 3 s après la première application.
              Spectro Frazzle perd un cumul après chaque impact, sauf pendant
              les 9 s de{" "}
              <a
                className={s.link}
                href="https://github.com/jjc-astra/wuwa-calc-data/blob/241dde8831126efaa4efbaf1d49afd394370dded/data/mechanics/characters/Rover_(Spectro).json"
                target="_blank"
                rel="noreferrer"
              >
                Shimmer
              </a>{" "}
              après la première frappe de Resonating Spin. Silent Prayer de
              Phoebe allonge à 4,5 s l’intervalle suivant chaque impact. Aero
              Erosion perd un cumul à l’expiration de sa durée de 14,8 s. Les
              compétences qui déclenchent un impact immédiat et les changements
              de cadence peuvent modifier cette chronologie.
            </p>
          </div>
          <div>
            <h3>Autres altérations</h3>
            <p>
              Electro Flare frappe toutes les 5 s. On retient la moitié des
              cumuls restants, arrondie vers le bas. Havoc Bane réduit la DÉF de
              2 % par cumul.
            </p>
          </div>
          <div>
            <h3>Fusion Burst et Fusion Trail</h3>
            <p>
              Les cumuls de l’équipe alimentent la même jauge sur la cible.
              En mode Fusion, Aemeath provoque une explosion au-delà de cinq
              cumuls et en rétablit un à zéro. Seraphic Duet dépense seulement
              Fusion Trail. La rotation proposée suppose Stardust Resonance.
              L’Outro Fusion de Denia amplifie les explosions de 60 % pendant
              30 s. Son champ frappe après le relais si la cible reste à portée.
              Les données de WuWa Calc situent son premier impact à l’image 158,
              dont 131 images de pause du chrono. Le délai entre deux coups
              suit le talent, 4 s puis 3 s à partir de S4.
            </p>
          </div>
          <div>
            <h3>Glacio Bite et Fine Snow</h3>
            <p>
              Avec Hiyuki, chaque nouveau cumul de Glacio Chafe devient Glacio
              Bite. Les dégâts utilisent le plafond de la cible. Le journal
              montre à la fois le nombre de cumuls et ce plafond. Frostbind en
              consomme dix et conserve l’excédent. Les dégâts de conversion sont
              attribués à Hiyuki.
            </p>
            <p>
              À deux charges de Snow Rust, la simulation applique Fine Snow par
              nouveau cumul posé par Hiyuki sur le terrain, selon la{" "}
              <a
                className={s.link}
                href="https://github.com/jjc-astra/wuwa-calc-data/blob/241dde8831126efaa4efbaf1d49afd394370dded/data/mechanics/characters/Hiyuki.json"
                target="_blank"
                rel="noreferrer"
              >
                fiche WuWa Calc
              </a>
              . À S6, les applications alliées sont aussi éligibles pendant la
              présence d’Hiyuki.
            </p>
          </div>
          <div>
            <h3>Niveau et multiplicateurs</h3>
            <p>
              La base dépend du niveau du personnage. Au niveau 90, elle vaut 3
              674 avant multiplicateur, défense et résistance. Les{" "}
              <a
                className={s.link}
                href="https://github.com/Arikatsu/WutheringWaves_Data/blob/a96f6c6e87717d528a340de37374d9fc5a5ba563/BinData/AbnormalDamage/abnormaldamageconfig.json"
                target="_blank"
                rel="noreferrer"
              >
                constantes par niveau
              </a>{" "}
              et les{" "}
              <a
                className={s.link}
                href="https://github.com/Philipp-DI/WuWaSim/blob/cc34d74dd0099267d037d027acca9d37efb9ce01/data/status-damage.json"
                target="_blank"
                rel="noreferrer"
              >
                valeurs par cumul
              </a>{" "}
              sont consultables. L’ordre exact des effets simultanés reste à
              confirmer en jeu.
            </p>
          </div>
        </div>
      </section>
      <section className={s.card}>
        <h2>Du coup individuel au DPS d’équipe</h2>
        <div className={m.notes}>
          <div>
            <h3>1 · Statistiques</h3>
            <p>
              La fiche finale contient les bonus permanents. Le moteur ajoute
              les modifications temporaires au moment du coup. Le catalogue
              reprend la base Encore du 17 août 2026. Les modèles proposent cinq
              Échos. Les pièces et les jets sont des exemples, sans garantie
              d’optimisation.
            </p>
          </div>
          <div>
            <h3>2 · Dégâts moyens</h3>
            <p>
              Un coup standard combine la statistique de référence et le
              multiplicateur de talent avec les bonus de dégâts,
              l’amplification, la défense et la résistance. À 70 % de taux CRIT
              et 250 % de dégâts CRIT, le facteur moyen vaut 1 + 0,70 × (2,50 −
              1) = 2,05. Les dégâts fixes et Tune ont un calcul distinct.
            </p>
          </div>
          <div>
            <h3>3 · Bonus et séquences</h3>
            <p>
              La séquence du propriétaire déverrouille l’effet. Un bonus peut
              viser son porteur, l’équipe, l’allié entrant ou la cible. Les
              conditions de PV utilisent les pourcentages choisis. La simulation
              ne fait pas évoluer les PV de l’ennemi.
            </p>
          </div>
          <div>
            <h3>4 · Durée et répétition</h3>
            <p>
              Le DPS total divise les dégâts de tous les membres par le temps
              commun. Le mode automatique suppose les relais réussis, sans
              changement rapide. Le mode strict vérifie les ressources
              modélisées. Le second passage reprend le premier état final. Deux
              passages ne prouvent pas qu’une boucle est durable.
            </p>
          </div>
          <div>
            <h3>5 · Apport des bonus</h3>
            <p>
              Pour mesurer un soutien, le moteur rejoue les mêmes impacts sans
              ajouter ses bonus aux dégâts des autres membres. Un passage de 20
              000 à 25 000 DPS donne un apport de 5 000 DPS, soit +25 % par
              rapport à la simulation sans ces bonus. Les dégâts propres au
              soutien restent inclus dans les deux essais.
            </p>
          </div>
          <div>
            <h3>6 · Couverture des effets</h3>
            <p>
              Si un effet s’applique à quatre impacts sur dix et que ces quatre
              impacts infligent 80 % des dégâts, la couverture vaut 80 %. Seules
              les contributions retenues sont affichées. Deux bonus sur le même
              coup peuvent avoir chacun une couverture de 100 %.
            </p>
          </div>
        </div>
        <p className={s.hint}>
          Les modèles de combat sont partiels. Les effets non décrits par les
          règles du moteur, les mouvements des ennemis, la latence et les
          changements de cible ne sont pas déduits des descriptions.
        </p>
      </section>
    </div>
  );
}
