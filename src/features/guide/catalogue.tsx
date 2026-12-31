"use client";
import { GuideIcon } from "./icon";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { elements, weaponTypes } from "@/domain/models";
import { elementName } from "@/features/lab/controls";
import {
  type Guide,
  type GuideItem,
  type Section,
  readGuide,
  searchIndex,
  searchRows,
  sections,
  urlFor,
  weaponName,
} from "./model";
import { GuideDetail } from "./detail";
import s from "@/features/lab/lab.module.css";
import g from "./guide.module.css";

let current: Promise<Guide> | undefined;
function loadGuide() {
  return (current ??= fetch("/data/wuwa/lab-guide-v1.json", {
    credentials: "same-origin",
  })
    .then((r) => {
      if (!r.ok) throw Error();
      return r.json() as Promise<unknown>;
    })
    .then(readGuide)
    .catch((e) => {
      current = undefined;
      throw e;
    }));
}
export function Catalogue() {
  const params = useSearchParams();
  const [data, setData] = useState<Guide>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    loadGuide().then(
      (d) => {
        if (active) setData(d);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [retry]);
  if (failed)
    return (
      <section className={s.card}>
        <p role="alert">
          Le catalogue est indisponible. Vérifie ta connexion puis réessaie.
        </p>
        <button
          className={s.button}
          onClick={() => {
            setFailed(false);
            setRetry(retry + 1);
          }}
        >
          Réessayer
        </button>
      </section>
    );
  if (!data)
    return (
      <p className={s.hint} role="status">
        Chargement du catalogue…
      </p>
    );
  return (
    <Library
      data={data}
      key={params.toString()}
      params={new URLSearchParams(params.toString())}
    />
  );
}
type Filter = "all" | Section;
function Library({ data, params }: { data: Guide; params: URLSearchParams }) {
  const initial = params.get("q")?.slice(0, 100) ?? "";
  const type = params.get("type");
  const [category, setCategory] = useState<Filter>(
    type && Object.hasOwn(sections, type)
      ? (type as Section)
      : type === "all" || initial
        ? "all"
        : "characters",
  );
  const [query, setQuery] = useState(initial);
  const [attribute, setAttribute] = useState(params.get("filtre") ?? "");
  const [rarity, setRarity] = useState(params.get("rarete") ?? "");
  const [kind, setKind] = useState(params.get("arme") ?? "");
  const [piece, setPiece] = useState(params.get("ensemble") ?? "");
  const rows = useMemo(() => searchIndex(data), [data]);
  const entries = useMemo(() => searchRows(rows, query), [rows, query]);
  const target = params.get("fiche");
  const selected =
    target &&
    rows.find(
      (x) =>
        x.item.id === target ||
        ("catalogId" in x.item && x.item.catalogId === target),
    )?.item;
  const origin = new URLSearchParams(params);
  origin.delete("fiche");
  if (selected)
    return (
      <GuideDetail
        data={data}
        item={selected}
        back={"/data" + (origin.size ? "?" + origin.toString() : "")}
      />
    );
  const counts = {
    all: entries.length,
    characters: 0,
    weapons: 0,
    echoes: 0,
    sets: 0,
  };
  for (const entry of entries) counts[entry.category]++;
  const visible = entries.filter((row) => {
    if (category === "all") return true;
    if (row.category !== category) return false;
    const it = row.item;
    if (kind && "type" in it && it.type !== kind) return false;
    if (rarity && "rarity" in it && String(it.rarity) !== rarity) return false;
    if (attribute && "element" in it && it.element !== attribute) return false;
    if (attribute && "cost" in it && String(it.cost) !== attribute)
      return false;
    if (piece && "sets" in it && !it.sets.includes(piece)) return false;
    return true;
  });
  const back = new URLSearchParams({ type: category });
  if (query) back.set("q", query);
  for (const [key, value] of [
    ["filtre", attribute],
    ["rarete", rarity],
    ["arme", kind],
    ["ensemble", piece],
  ])
    if (value) back.set(key, value);
  function change(next: Filter) {
    setCategory(next);
    setAttribute("");
    setKind("");
    setRarity("");
    setPiece("");
  }
  const full = category === "all";
  return (
    <>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Wuthering Waves · {rows.length} fiches</p>
          <h1>Catalogue</h1>
        </div>
        <Link href="/methode" className={s.button}>
          Sources et méthode
        </Link>
      </header>
      {target && (
        <p role="alert" className={s.warning}>
          Fiche introuvable. Essaie une recherche par nom.
        </p>
      )}
      <section className={s.card} aria-label="Recherche et filtres">
        <div className={s.row}>
          {(["all", "characters", "weapons", "echoes", "sets"] as const).map(
            (key) => (
              <button
                key={key}
                className={s.chip}
                aria-pressed={category === key}
                onClick={() => change(key)}
              >
                {key === "all" ? "Tout" : sections[key]} · {counts[key]}
              </button>
            ),
          )}
        </div>
        <div className={s.row}>
          <label className={s.field} style={{ flex: "1 1 270px" }}>
            Recherche
            <input
              type="search"
              maxLength={100}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom, aptitude ou passif…"
            />
          </label>
          {category === "characters" && (
            <label className={s.field}>
              Élément
              <select
                value={attribute}
                onChange={(e) => setAttribute(e.target.value)}
              >
                <option value="">Tous</option>
                {elements.map((e) => (
                  <option key={e} value={e}>
                    {elementName[e]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {category === "echoes" && (
            <>
              <label className={s.field}>
                Coût
                <select
                  value={attribute}
                  onChange={(e) => setAttribute(e.target.value)}
                >
                  <option value="">Tous</option>
                  {[1, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className={s.field} style={{ maxWidth: "100%" }}>
                Ensemble
                <select
                  value={piece}
                  onChange={(e) => setPiece(e.target.value)}
                >
                  <option value="">Tous</option>
                  {data.sets
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          {(category === "characters" || category === "weapons") && (
            <>
              <label className={s.field}>
                Type d’arme
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">Tous</option>
                  {weaponTypes.map((w) => (
                    <option key={w} value={w}>
                      {weaponName[w]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={s.field}>
                Rareté
                <select
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value)}
                >
                  <option value="">Toutes</option>
                  {(category === "characters" ? [5, 4] : [5, 4, 3, 2, 1]).map(
                    (n) => (
                      <option key={n} value={n}>
                        {n} ★
                      </option>
                    ),
                  )}
                </select>
              </label>
            </>
          )}
          <button
            className={s.textButton}
            onClick={() => {
              change(category);
              setQuery("");
            }}
          >
            Effacer
          </button>
        </div>
      </section>
      <div className={s.rowBetween}>
        <h2 aria-live="polite">
          {visible.length} résultat{visible.length === 1 ? "" : "s"}
        </h2>
        <p className={s.hint}>
          Données du{" "}
          {new Date(data.release).toLocaleDateString("fr-FR", {
            timeZone: "UTC",
          })}{" "}
          · Descriptions originales en anglais
        </p>
      </div>
      {!visible.length && (
        <div className={s.card}>
          <h3>Aucune fiche pour ces filtres</h3>
          <p className={s.hint}>
            Tu peux rechercher dans toutes les catégories ou effacer les
            filtres.
          </p>
          <div className={s.row}>
            {!full && (
              <button className={s.button} onClick={() => change("all")}>
                Rechercher partout
              </button>
            )}
            <button
              className={s.button}
              onClick={() => {
                setQuery("");
                change("all");
              }}
            >
              Tout afficher
            </button>
          </div>
        </div>
      )}
      <div className={g.results}>
        {visible.map(({ item, category }) => (
          <Link
            className={g.tile}
            key={category + item.id}
            href={urlFor(item, back)}
            prefetch={false}
          >
            <GuideIcon item={item} />
            <div>
              <strong>{item.name}</strong>
              <span>
                {full ? sections[category] + " · " : ""}
                {subtitle(item)}
              </span>
            </div>
          </Link>
        ))}
      </div>
      {category === "characters" && (
        <p className={s.hint}>
          Les deux apparences de Rover sont regroupées par élément quand leurs
          aptitudes sont identiques.
        </p>
      )}
    </>
  );
}
function subtitle(item: GuideItem) {
  if ("element" in item)
    return elementName[item.element] + " · " + item.rarity + " ★";
  if ("type" in item) return weaponName[item.type] + " · " + item.rarity + " ★";
  if ("sets" in item) return "Coût " + item.cost + " · " + item.cooldown + " s";
  return item.bonuses.map((b) => b.pieces).join(" / ") + " pièces";
}
