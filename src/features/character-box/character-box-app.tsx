"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { equippedPresets as presets } from "@/data/equipped-presets";
import { resonators, weapons } from "@/data/lab-catalog";
import {
  addBuild,
  createBuildFromPreset,
  emptyCharacterBox,
  removeBuild,
  resetBuild,
  updateBuild,
} from "@/domain/character-box";
import {
  elements,
  skillTypes,
  type CharacterBox,
  type Element,
  type Sequence,
  type UserBuild,
} from "@/domain/models";
import { NumberField, number } from "@/features/lab/controls";
import {
  useBuildWorkshop,
  SaveWorkshop,
  EchoEquipment,
  EquipmentReview,
} from "./workshop";
import { characterSourceId } from "@/data/lab-projection";
import {
  boxStore,
  createBrowserCharacterBoxStorage,
  getBrowserCharacterBoxSnapshot,
  subscribeToBrowserCharacterBox,
} from "@/storage/character-box-storage";

import { ResonatorHeroArtwork } from "./resonator-hero-artwork";
import { WeaponVisualChoice } from "./weapon-visual-choice";
import styles from "./character-box-v4.module.css";

const elementLabels: Record<Element, string> = {
  aero: "Aero",
  glacio: "Glacio",
  electro: "Electro",
  fusion: "Fusion",
  havoc: "Havoc",
  spectro: "Spectro",
};

const skillLabels = {
  basicAttack: "Normale",
  resonanceSkill: "Compétence",
  forteCircuit: "Forte",
  resonanceLiberation: "Libération",
  introSkill: "Intro",
};

const serverBox = emptyCharacterBox();
const isRealData = (entry: { source: { kind: string } }) =>
  entry.source.kind !== "technical-fixture";

export function CharacterBoxApp() {
  const box = useSyncExternalStore(
    subscribeToBrowserCharacterBox,
    getBrowserCharacterBoxSnapshot,
    () => serverBox,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [elementFilter, setElementFilter] = useState<Element | "all">("all");

  const setBox = (
    update: CharacterBox | ((current: CharacterBox) => CharacterBox),
  ) => {
    const next =
      typeof update === "function"
        ? update(getBrowserCharacterBoxSnapshot())
        : update;
    createBrowserCharacterBoxStorage().save(next);
  };

  const editingBuild = box.builds.find((build) => build.id === editingId);
  const visibleResonators = useMemo(
    () =>
      resonators.filter((resonator) => {
        if (!isRealData(resonator)) return false;
        const matchesQuery = resonator.name
          .toLocaleLowerCase("fr")
          .includes(query.toLocaleLowerCase("fr").trim());
        return (
          matchesQuery &&
          (elementFilter === "all" || resonator.element === elementFilter)
        );
      }),
    [query, elementFilter],
  );

  function addResonator(resonatorId: string) {
    const preset = presets.find(
      (candidate) => candidate.resonatorId === resonatorId,
    );
    if (!preset) return;
    const now = new Date().toISOString();
    const build = createBuildFromPreset(preset, {
      id: crypto.randomUUID(),
      now,
    });
    setBox((current) => addBuild(current, build));
    setPickerOpen(false);
    setEditingId(build.id);
  }

  function saveBuild(build: UserBuild) {
    setBox((current) =>
      updateBuild(current, { ...build, updatedAt: new Date().toISOString() }),
    );
  }

  function confirmRemove(build: UserBuild) {
    if (
      window.confirm(
        "Retirer ce personnage et supprimer son build personnalisé ?",
      )
    ) {
      setBox((current) => removeBuild(current, build.id));
      setEditingId(null);
    }
  }

  function confirmReset(build: UserBuild) {
    const preset = presets.find(
      (candidate) => candidate.id === build.sourcePresetId,
    );
    if (
      preset &&
      window.confirm(
        "Restaurer le modèle d’origine et remplacer tes modifications ?",
      )
    ) {
      saveBuild(resetBuild(build, preset, new Date().toISOString()));
    }
  }

  return (
    <div className={`v4-theme ${styles.page}`}>
      <div className={styles.inner}>
        <header className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.heroEyebrow}>WUWA LAB · Collection</p>
            <h1 className={styles.heroTitle}>Ma Box</h1>
            <p className={styles.heroLead}>
              Prépare tes personnages, ajuste leurs statistiques et vérifie
              l’effet de chaque changement sur le DPS.
            </p>
            <div
              className={styles.overview}
              aria-label="État de la Character Box"
            >
              <div className={styles.overviewItem}>
                <span className={styles.overviewLabel}>Collection</span>
                <span className={styles.overviewValue}>
                  {box.builds.length} personnage
                  {box.builds.length > 1 ? "s" : ""}
                </span>
              </div>
              <div className={styles.overviewItem}>
                <span className={styles.overviewLabel}>Sauvegarde</span>
                <span className={styles.overviewValue}>
                  {boxStore.isTemporary() ? "Temporaire" : "Ce navigateur"}
                </span>
              </div>
              <div className={styles.overviewItem}>
                <span className={styles.overviewLabel}>Calcul</span>
                <span className={styles.overviewValue}>Fiche personnelle</span>
              </div>
            </div>
          </div>
          <div className={styles.heroActions}>
            <Link href="/sauvegarde" className={styles.actionLink}>
              Sauvegarde
            </Link>
            <Link href="/personal-dps" className={styles.actionLink}>
              DPS personnel
            </Link>
            <Link href="/team-dps" className={styles.actionLink}>
              DPS équipe
            </Link>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className={styles.primaryAction}
            >
              + Ajouter un personnage
            </button>
          </div>
        </header>

        <section
          className={styles.collection}
          aria-labelledby="character-box-roster"
        >
          <div className={styles.sectionHeader}>
            <div>
              <p className={styles.sectionEyebrow}>Collection active</p>
              <h2 id="character-box-roster" className={styles.sectionTitle}>
                Mes personnages
              </h2>
              <p className={styles.sectionDescription}>
                Ouvre une fiche pour comparer l’équipement et les séquences.
              </p>
            </div>
            <span className={styles.collectionCount}>
              {box.builds.length} / {resonators.filter(isRealData).length}{" "}
              configurés
            </span>
          </div>

          {box.builds.length === 0 ? (
            <div className={styles.emptyState}>
              <div className={styles.emptyInner}>
                <div className={styles.emptyGlyph} aria-hidden="true">
                  ◇
                </div>
                <h2>Ta Box est vide</h2>
                <p>
                  Choisis un personnage pour créer sa fiche et l’utiliser dans
                  les deux simulateurs.
                </p>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className={styles.primaryAction}
                >
                  Ajouter un personnage
                </button>
              </div>
            </div>
          ) : (
            <div
              className={styles.rosterGrid}
              aria-label="Personnages de la Box"
            >
              {box.builds.map((build) => {
                const resonator = resonators.find(
                  (item) => item.id === build.resonatorId,
                );
                if (!resonator)
                  return (
                    <article key={build.id} className={styles.buildCard}>
                      <h3>Fiche indisponible</h3>
                      <span>{build.resonatorId}</span>
                      <button
                        className={styles.dangerAction}
                        onClick={() => confirmRemove(build)}
                      >
                        Retirer
                      </button>
                    </article>
                  );
                const weapon = weapons.find(
                  (item) => item.id === build.weapon.weaponId,
                );
                return (
                  <button
                    key={build.id}
                    type="button"
                    onClick={() => setEditingId(build.id)}
                    className={styles.buildCard}
                    data-element={resonator.element}
                    aria-label={`Ouvrir le build de ${resonator.name}`}
                  >
                    <div className={styles.cardTop}>
                      <ResonatorPortrait resonator={resonator} size="card" />
                      <div className={styles.cardIdentity}>
                        <h3 className={styles.cardName}>{resonator.name}</h3>
                        <p className={styles.cardMeta}>
                          {elementLabels[resonator.element]} ·{" "}
                          {resonator.weaponType} · {resonator.rarity}★
                        </p>
                        <p className={styles.cardWeapon}>
                          Niv. {build.characterLevel} ·{" "}
                          {weapon?.name ?? "Arme inconnue"}
                        </p>
                      </div>
                      <span className={styles.sequenceBadge}>
                        S{build.sequence}
                      </span>
                    </div>
                    <div className={styles.cardStats}>
                      <span className={styles.cardStat}>
                        <span className={styles.cardStatLabel}>ATK</span>
                        <strong className={styles.cardStatValue}>
                          {number(build.finalStats.attack)}
                        </strong>
                      </span>
                      <span className={styles.cardStat}>
                        <span className={styles.cardStatLabel}>Taux CRIT</span>
                        <strong className={styles.cardStatValue}>
                          {number(build.finalStats.critRate, 2)} %
                        </strong>
                      </span>
                      <span className={styles.cardStat}>
                        <span className={styles.cardStatLabel}>Échos</span>
                        <strong className={styles.cardStatValue}>
                          {build.echoLoadout?.echoes.length ?? 0}/5
                        </strong>
                      </span>
                    </div>
                    <div className={styles.cardFooter}>
                      <span>
                        Rang {build.weapon.rank} · Niv. {build.weapon.level}
                      </span>
                      <strong>Ouvrir →</strong>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {pickerOpen && (
        <Picker
          builds={box.builds}
          query={query}
          setQuery={setQuery}
          elementFilter={elementFilter}
          setElementFilter={setElementFilter}
          visibleResonators={visibleResonators}
          onAdd={addResonator}
          onClose={() => setPickerOpen(false)}
        />
      )}
      {editingBuild && (
        <BuildEditor
          key={editingBuild.id + editingBuild.updatedAt}
          build={editingBuild}
          onChange={(b) => {
            saveBuild(b);
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
          onRemove={() => confirmRemove(editingBuild)}
          onReset={() => confirmReset(editingBuild)}
        />
      )}
    </div>
  );
}

function ModalShell({
  title,
  subtitle,
  onClose,
  panelClassName,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  panelClassName?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement,
      root = ref.current;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!root?.contains(document.activeElement))
      root
        ?.querySelector<HTMLElement>("input[type=search],button")
        ?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
        if (e.key !== "Tab") return;
        const nodes = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),a[href],input,select,[tabindex='0'],summary",
          ) ?? [],
        ).filter((n) => n.getClientRects().length);
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`${styles.modalPanel} ${panelClassName ?? ""}`}>
        <header className={styles.modalHeader}>
          <div>
            <p className={styles.modalEyebrow}>Character Box</p>
            <h2 className={styles.modalTitle}>{title}</h2>
            <p className={styles.modalSubtitle}>{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className={styles.closeButton}
          >
            ×
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Picker({
  builds,
  query,
  setQuery,
  elementFilter,
  setElementFilter,
  visibleResonators,
  onAdd,
  onClose,
}: {
  builds: UserBuild[];
  query: string;
  setQuery: (value: string) => void;
  elementFilter: Element | "all";
  setElementFilter: (value: Element | "all") => void;
  visibleResonators: typeof resonators;
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <ModalShell
      title="Ajouter un personnage"
      subtitle="Tous les personnages disposent d’un modèle de départ modifiable."
      onClose={onClose}
    >
      <div className={styles.pickerToolbar}>
        <label className={styles.fieldLabel}>
          Recherche
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nom du personnage"
            className={styles.fieldControl}
            type="search"
          />
        </label>
        <label className={styles.fieldLabel}>
          Élément
          <select
            value={elementFilter}
            onChange={(event) =>
              setElementFilter(event.target.value as Element | "all")
            }
            className={styles.selectControl}
          >
            <option value="all">Tous</option>
            {elements.map((element) => (
              <option key={element} value={element}>
                {elementLabels[element]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.pickerBody}>
        <div className={styles.pickerSummary} aria-live="polite">
          <span>
            <strong>{visibleResonators.length}</strong> personnage
            {visibleResonators.length > 1 ? "s" : ""}
          </span>
          <span>Une fiche par personnage dans ta Box.</span>
        </div>
        <div className={styles.pickerGrid}>
          {visibleResonators.map((resonator) => {
            const owned = builds.some(
              (build) => build.resonatorId === resonator.id,
            );
            return (
              <article
                key={resonator.id}
                className={styles.pickerCard}
                data-element={resonator.element}
              >
                <ResonatorPortrait resonator={resonator} size="picker" />
                <div className={styles.pickerIdentity}>
                  <h3 className={styles.pickerName}>{resonator.name}</h3>
                  <p className={styles.pickerMeta}>
                    {elementLabels[resonator.element]} · {resonator.weaponType}{" "}
                    · {resonator.rarity}★
                  </p>
                </div>
                <button
                  type="button"
                  disabled={owned}
                  onClick={() => onAdd(resonator.id)}
                  className={styles.addCardButton}
                >
                  {owned ? "Ajouté" : "Ajouter"}
                </button>
              </article>
            );
          })}
          {visibleResonators.length === 0 && (
            <p className={styles.noResults}>
              Aucun personnage ne correspond à ces filtres.
            </p>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

function BuildEditor({
  build: saved,
  onChange,
  onClose,
  onRemove,
  onReset,
}: {
  build: UserBuild;
  onChange: (build: UserBuild) => void;
  onClose: () => void;
  onRemove: () => void;
  onReset: () => void;
}) {
  const workshop = useBuildWorkshop(saved, onChange);
  const { build, update } = workshop;
  const close = () => {
    if (workshop.checkClose()) onClose();
  };
  const resonator = resonators.find((item) => item.id === build.resonatorId)!;
  const uiAssetId = characterSourceId(resonator.id);
  const compatibleWeapons = weapons.filter(
    (weapon) => weapon.type === resonator.weaponType && isRealData(weapon),
  );
  const equippedWeapon = weapons.find(
    (item) => item.id === build.weapon.weaponId,
  );
  const echoCount = build.echoLoadout?.echoes.length ?? 0;

  return (
    <ModalShell
      title={`Build · ${resonator.name}`}
      subtitle={
        workshop.dirty || workshop.pendingEcho
          ? "Modifications en attente · enregistre le build pour les appliquer"
          : "Modifie le build et compare son DPS avant d’enregistrer."
      }
      onClose={close}
      panelClassName={styles.editorPanel}
    >
      <div className={styles.editorLayout}>
        <aside className={styles.editorRail} data-element={resonator.element}>
          {uiAssetId ? (
            <ResonatorHeroArtwork assetId={uiAssetId} name={resonator.name} />
          ) : null}
          <div className={styles.editorIdentity}>
            <ResonatorPortrait resonator={resonator} size="card" />
            <div>
              <h3 className={styles.editorName}>{resonator.name}</h3>
              <p className={styles.editorMeta}>
                {elementLabels[resonator.element]} · {resonator.weaponType} ·{" "}
                {resonator.rarity}★
              </p>
            </div>
          </div>
          <div className={styles.editorRailFacts}>
            <div className={styles.editorFact}>
              <span>Niveau</span>
              <strong>{build.characterLevel}</strong>
            </div>
            <div className={styles.editorFact}>
              <span>Chaîne</span>
              <strong>S{build.sequence}</strong>
            </div>
            <div className={styles.editorFact}>
              <span>Arme</span>
              <strong>{equippedWeapon?.name ?? "—"}</strong>
            </div>
            <div className={styles.editorFact}>
              <span>Échos</span>
              <strong>{echoCount}/5</strong>
            </div>
            <div className={styles.editorFact}>
              <span>Écho principal</span>
              <strong>
                {build.echoLoadout?.mainEchoId ? "Configuré" : "—"}
              </strong>
            </div>
          </div>
          <div className={styles.ruleNotice}>
            <strong>DPS personnel estimé</strong>
            <br />
            {workshop.comparison.after === undefined
              ? "—"
              : number(workshop.comparison.after)}{" "}
            · même cible et rotation sélectionnée
          </div>
        </aside>
        <div className={styles.editorMain}>
          <div className={styles.editorStack}>
            <EditorSection title="Progression" hint="Base après ascension">
              <div className={styles.controlGrid2}>
                <NumberField
                  label="Niveau du personnage"
                  min={1}
                  max={90}
                  step={1}
                  value={build.characterLevel}
                  onChange={(characterLevel) => update({ characterLevel })}
                />
                <label className={styles.editorField}>
                  <span>Séquence</span>
                  <select
                    value={build.sequence}
                    onChange={(e) =>
                      update({ sequence: Number(e.target.value) as Sequence })
                    }
                    className={styles.selectControl}
                  >
                    {[0, 1, 2, 3, 4, 5, 6].map((q) => (
                      <option key={q} value={q}>
                        S{q}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </EditorSection>
            <EditorSection title="Aptitudes" hint="Niveaux de talents">
              <div className={styles.controlGrid5}>
                {skillTypes.map((k) => (
                  <NumberField
                    key={k}
                    label={skillLabels[k]}
                    min={1}
                    max={10}
                    step={1}
                    value={build.skillLevels[k]}
                    onChange={(value) =>
                      update({
                        skillLevels: { ...build.skillLevels, [k]: value },
                      })
                    }
                  />
                ))}
              </div>
            </EditorSection>
            <EditorSection title="Arme" hint="Équipement compatible">
              <WeaponVisualChoice
                compact
                value={build.weapon.weaponId}
                options={compatibleWeapons}
                onChange={(weaponId) =>
                  update({ weapon: { ...build.weapon, weaponId } })
                }
              />
              <div className={styles.controlGrid2}>
                <NumberField
                  label="Niveau de l’arme"
                  min={1}
                  max={90}
                  step={1}
                  value={build.weapon.level}
                  onChange={(level) =>
                    update({ weapon: { ...build.weapon, level } })
                  }
                />
                <NumberField
                  label="Rang"
                  min={1}
                  max={5}
                  step={1}
                  value={build.weapon.rank}
                  onChange={(rank) =>
                    update({ weapon: { ...build.weapon, rank } })
                  }
                />
              </div>
            </EditorSection>
            <EditorSection
              title="Échos"
              hint="5 emplacements · coût maximal 12"
            >
              <EchoEquipment workshop={workshop} />
            </EditorSection>
            <EditorSection title="Fiche et DPS" hint="Avant enregistrement">
              <EquipmentReview workshop={workshop} />
            </EditorSection>
            <div className={styles.editorActions}>
              <button
                type="button"
                onClick={onRemove}
                className={styles.dangerAction}
              >
                Retirer de la Box
              </button>
              <div className={styles.editorActionsRight}>
                <button
                  type="button"
                  onClick={onReset}
                  className={styles.secondaryAction}
                >
                  Restaurer le modèle
                </button>
                <button
                  type="button"
                  onClick={close}
                  className={styles.secondaryAction}
                >
                  Annuler
                </button>
                <SaveWorkshop workshop={workshop} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

function ResonatorPortrait({
  resonator,
  size,
}: {
  resonator: (typeof resonators)[number];
  size: "picker" | "card";
}) {
  const [failed, setFailed] = useState(false);

  if (!resonator.portrait || failed) {
    return (
      <div
        className={styles.portrait}
        data-size={size}
        role="img"
        aria-label={`Portrait de ${resonator.name} indisponible`}
      >
        <span className={styles.portraitFallback}>Image indisponible</span>
      </div>
    );
  }

  return (
    <div className={styles.portrait} data-size={size}>
      <Image
        src={resonator.portrait.src}
        alt={resonator.portrait.alt}
        fill
        sizes={size === "card" ? "116px" : "70px"}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function EditorSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.editorSection}>
      <div className={styles.editorSectionHeader}>
        <h3 className={styles.editorSectionTitle}>{title}</h3>
        {hint ? <span className={styles.editorSectionHint}>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}
