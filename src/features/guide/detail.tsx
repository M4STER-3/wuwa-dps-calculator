"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  type Character,
  type WeaponInfo,
  type GuideItem,
  type Guide,
  sections,
  sectionOf,
  weaponName,
  skillLabels,
  templates,
  iconPath,
  urlFor,
  labelText,
} from "./model";
import { GuideIcon } from "./icon";
import { characterPoint, weaponKey, weaponPoint } from "@/data/lab-projection";
import { rotationScenariosFor } from "@/domain/personal-rotation-selection";
import { rotationReference } from "@/data/rotation-references";
import { boxStore } from "@/storage/character-box-storage";
import { saveLabSettings } from "@/storage/lab-settings";
import {
  elementName,
  number,
  NumberField,
  seconds,
  variantName,
} from "@/features/lab/controls";
import { Metric } from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";
import g from "./guide.module.css";

export function GuideDetail({
  item,
  data,
  back,
}: {
  item: GuideItem;
  data: Guide;
  back: string;
}) {
  const section = sectionOf(item);
  return (
    <>
      <div className={s.rowBetween}>
        <Link href={back} className={s.button}>
          ← Retour au catalogue
        </Link>
        <Link href="/methode" className={s.link}>
          Sources et méthode
        </Link>
      </div>
      <div className={g.header}>
        <GuideIcon item={item} />
        <div>
          <p className={s.kicker}>{sections[section]}</p>
          <h1>{item.name}</h1>
          <div className={s.row}>
            {"rarity" in item && (
              <span className={s.badge}>{item.rarity} ★</span>
            )}
            {"element" in item && (
              <Link
                href={"/data?type=characters&filtre=" + item.element}
                className={s.chip}
              >
                {elementName[item.element]}
              </Link>
            )}
            {"type" in item && (
              <Link
                href={"/data?type=weapons&arme=" + item.type}
                className={s.chip}
              >
                {weaponName[item.type]} →
              </Link>
            )}
            {"cost" in item && (
              <>
                <span className={s.badge}>Coût {item.cost}</span>
                <span className={s.badge}>
                  Recharge de {seconds(item.cooldown)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      {"skills" in item ? (
        <CharacterDetails item={item} />
      ) : "passive" in item ? (
        <WeaponDetails item={item} data={data} />
      ) : "sets" in item ? (
        <section className={s.card}>
          <h2>Compétence de l’Écho · 5 ★</h2>
          <p className={g.source} lang="en">
            {labelText(item.description)}
          </p>
          <h3>Ensembles compatibles</h3>
          <Related items={data.sets.filter((x) => item.sets.includes(x.id))} />
          <div className={s.row}>
            <Link href="/echoes" className={s.button}>
              Ouvrir mes Échos
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className={s.card}>
            <h2>Bonus d’ensemble</h2>
            {item.bonuses.map((b, i) => (
              <div className={s.inset} key={i}>
                <h3>
                  {b.pieces} pièce{b.pieces > 1 ? "s" : ""}
                </h3>
                <p className={g.source} lang="en">
                  {labelText(b.description)}
                </p>
              </div>
            ))}
          </section>
          <section className={s.card}>
            <div className={s.rowBetween}>
              <h2>Échos compatibles</h2>
              <Link
                className={s.link}
                href={
                  "/data?type=echoes&ensemble=" + encodeURIComponent(item.id)
                }
              >
                Filtrer par coût →
              </Link>
            </div>
            <Related
              items={data.echoes
                .filter((e) => e.sets.includes(item.id))
                .sort((a, b) => b.cost - a.cost)}
            />
          </section>
        </>
      )}
      <p className={s.hint}>
        Descriptions du jeu en anglais · Données du{" "}
        {new Date(data.release).toLocaleDateString("fr-FR", {
          timeZone: "UTC",
        })}
        . Une description dans le catalogue ne garantit pas la simulation de
        toutes ses conditions.
      </p>
    </>
  );
}
function Related({ items }: { items: GuideItem[] }) {
  return (
    <div className={g.related}>
      {items.map((row) => (
        <Link
          className={g.tile}
          key={row.id}
          href={urlFor(row)}
          prefetch={false}
        >
          <GuideIcon item={row} />
          <div>
            <strong>{row.name}</strong>
            {"cost" in row && <span>Coût {row.cost}</span>}
          </div>
        </Link>
      ))}
    </div>
  );
}
function CharacterDetails({ item }: { item: Character }) {
  const template = templates.get(item.id)!;
  const box = useSyncExternalStore(
    boxStore.subscribe,
    boxStore.get,
    boxStore.server,
  );
  const owned = box.builds.find((x) => x.resonatorId === template.resonatorId);
  const [level, setLevel] = useState(90);
  const [skillLevel, setSkill] = useState(10);
  const [tab, setTab] = useState<"talents" | "sequences" | "rotations">(
    "talents",
  );
  const stats = characterPoint(template.resonatorId, level);
  const scenarios = rotationScenariosFor(template.resonatorId);
  return (
    <>
      <section className={s.card}>
        <div className={s.rowBetween}>
          <h2>Statistiques de base</h2>
          <NumberField
            label="Niveau du personnage"
            min={1}
            max={90}
            step={1}
            value={level}
            onChange={setLevel}
          />
        </div>
        {stats && (
          <div className={s.metrics}>
            <Metric name="PV">{number(stats.hp, 2)}</Metric>
            <Metric name="ATQ">{number(stats.attack, 2)}</Metric>
            <Metric name="DÉF">{number(stats.defense, 2)}</Metric>
          </div>
        )}
        <div className={s.rowBetween}>
          <p className={s.hint}>
            Hors équipement et nœuds de talent. Au palier, la valeur après
            ascension est affichée.
          </p>
          <div className={s.row}>
            {owned && (
              <Link
                className={s.button}
                href="/personal-dps"
                onClick={() => saveLabSettings({ selectedBuildId: owned.id })}
              >
                Ouvrir mon build
              </Link>
            )}
            <Link
              className={s.primary}
              href="/personal-dps"
              onClick={() => saveLabSettings({ selectedBuildId: template.id })}
            >
              Simuler le modèle →
            </Link>
          </div>
        </div>
      </section>
      <div className={s.rowBetween}>
        <div className={s.row}>
          <button
            className={s.chip}
            aria-pressed={tab === "talents"}
            onClick={() => setTab("talents")}
          >
            Talents
          </button>
          <button
            className={s.chip}
            aria-pressed={tab === "sequences"}
            onClick={() => setTab("sequences")}
          >
            Séquences S1 à S6
          </button>
          <button
            className={s.chip}
            aria-pressed={tab === "rotations"}
            onClick={() => setTab("rotations")}
          >
            Rotations · {scenarios.length}
          </button>
        </div>
        {tab === "talents" && (
          <label className={s.field}>
            Niveau des talents
            <select
              value={skillLevel}
              onChange={(e) => setSkill(Number(e.target.value))}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Niveau {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tab === "talents" &&
        item.skills.map((skill, i) => {
          const icon = iconPath(skill.icon);
          return (
            <details className={s.card} key={i} open={!i || undefined}>
              <summary>
                {icon && (
                  <Image
                    className={g.skill}
                    src={icon}
                    width={34}
                    height={34}
                    alt=""
                    unoptimized
                  />
                )}
                <span>
                  {skillLabels[skill.type] ?? skill.type} · {skill.name}
                </span>
              </summary>
              <p className={g.source} lang="en">
                {labelText(skill.description)}
              </p>
              {skill.values.length > 0 && (
                <div className={s.scroll}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>Attribut</th>
                        <th>Niv. {skillLevel}</th>
                        {skillLevel !== 10 && <th>Niv. 10</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {skill.values.map((r, j) => (
                        <tr key={j}>
                          <td>{r[0]}</td>
                          <td>{r[skillLevel] || "—"}</td>
                          {skillLevel !== 10 && <td>{r[10] || "—"}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
          );
        })}
      {tab === "sequences" && (
        <div className={s.grid}>
          {item.sequences.map((c) => (
            <article key={c.sequence} className={s.card}>
              <h3>
                S{c.sequence} · {c.name}
              </h3>
              <p className={g.source} lang="en">
                {labelText(c.description)}
              </p>
            </article>
          ))}
        </div>
      )}
      {tab === "rotations" && (
        <section className={s.card}>
          <p className={s.hint}>
            Les références de durée fournissent un repère global. Pour modifier
            la chronologie de chaque action, ouvre le simulateur personnel.
          </p>
          {scenarios.map((x) => {
            const reference = rotationReference(x);
            return (
              <div key={x.id} className={s.inset}>
                <h3>{variantName(x.name)}</h3>
                <p>
                  {x.rotation.steps.length} étapes dans le scénario de départ
                </p>
                {reference ? (
                  <a
                    href={reference.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={s.link}
                  >
                    Repère Prydwen · {seconds(reference.seconds)} →
                  </a>
                ) : (
                  <p className={s.hint}>
                    Aucun repère externe vérifié pour cette variante.
                  </p>
                )}
              </div>
            );
          })}
          <div className={s.row}>
            <Link
              className={s.button}
              href="/personal-dps#timing"
              onClick={() =>
                saveLabSettings({ selectedBuildId: (owned ?? template).id })
              }
            >
              Régler les durées →
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
function WeaponDetails({ item, data }: { item: WeaponInfo; data: Guide }) {
  const [level, setLevel] = useState(90);
  const [rank, setRank] = useState(1);
  const stats = weaponPoint(weaponKey(item.id), level);
  return (
    <>
      <section className={s.card}>
        <div className={s.rowBetween}>
          <h2>Progression de l’arme</h2>
          <div className={s.row}>
            <NumberField
              label="Niveau de l’arme"
              min={1}
              max={90}
              step={1}
              value={level}
              onChange={setLevel}
            />
            <label className={s.field}>
              Rang
              <select
                value={rank}
                onChange={(e) => setRank(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    R{n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {stats && (
          <div className={s.metrics}>
            <Metric name="ATQ de base">{number(stats.baseAttack, 2)}</Metric>
            <Metric name={item.stat}>{number(stats.amount, 2)} %</Metric>
          </div>
        )}
        <div className={s.inset}>
          <h3>
            R{rank} · {item.passive}
          </h3>
          <p lang="en" className={g.source}>
            {labelText(item.description, rank)}
          </p>
        </div>
        <p className={s.hint}>
          Au palier, la valeur après ascension est affichée. Sélectionne un
          personnage dans ta Box pour comparer cette arme à celle que tu
          possèdes.
        </p>
        <div className={s.row}>
          <Link className={s.primary} href="/character-box">
            Ouvrir ma Box →
          </Link>
        </div>
      </section>
      <section className={s.card}>
        <h2>Personnages compatibles</h2>
        <Related items={data.characters.filter((c) => c.type === item.type)} />
      </section>
    </>
  );
}
