"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { initialRotation } from "@/storage/lab-settings";
import Image from "next/image";
import { characterRecord, projection } from "@/data/lab-projection";
import {
  runRotationLab,
  resolvePersonalLoadout,
} from "@/domain/personal-dps-lab";
import { boxStore } from "@/storage/character-box-storage";
import { libraryStore } from "@/storage/saved-teams";
import { teamStore } from "@/storage/team-rotation-storage";
import { saveLabSettings } from "@/storage/lab-settings";
import { samples, nameOf } from "@/features/lab/samples";
import {
  elementName,
  number,
  seconds,
  useLabSettings,
} from "@/features/lab/controls";
import s from "@/features/lab/lab.module.css";
import h from "./dashboard.module.css";

const featured = ["aemeath", "jinhsi", "jiyan", "lynae", "shorekeeper"].map(
  (id) => samples.find((b) => b.resonatorId === id)!,
);
const catalog = [
  [
    "characters",
    "Personnages",
    new Set(samples.map((b) => b.resonatorId)).size,
  ],
  ["weapons", "Armes", Object.keys(projection.w).length],
  ["echoes", "Échos", Object.keys(projection.echoCooldowns).length],
  ["sets", "Ensembles", 34],
] as const;
const tools = [
  {
    href: "/character-box",
    label: "Ma Box",
    copy: "Ajuste les armes, les talents et les statistiques de tes personnages.",
    shape: (
      <>
        <path d="M5 8h14a2 2 0 0 1 2 2v10H3V10a2 2 0 0 1 2-2Z" />
        <path d="M8 8V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3M3 13q9 3 18 0M12 13v3" />
      </>
    ),
  },
  {
    href: "/echoes",
    label: "Échos",
    copy: "Compose un ensemble et vérifie l’effet de ses bonus sur ton build.",
    shape: (
      <>
        <path d="m3 13 3-1 2-5 3 12 3-16 3 13 2-4 3-1" />
        <path d="M4 6a9 9 0 0 1 5-4m6 20a9 9 0 0 0 5-4" />
      </>
    ),
  },
  {
    href: "/personal-dps",
    label: "DPS personnel",
    copy: "Compare les séquences et mesure chaque action de ta rotation.",
    shape: (
      <>
        <path d="M4 3v17h17M8 14l4-5 3 2 5-6m-4 0h4v4" />
        <path d="M8 17h1m4 0h1m4 0h1" />
      </>
    ),
  },
  {
    href: "/team-dps",
    label: "DPS en équipe",
    copy: "Teste l’ordre de passage et suis les bonus transmis aux alliés.",
    shape: (
      <>
        <circle cx="9" cy="8" r="3.1" />
        <path d="M3 20v-1a6 6 0 0 1 12 0v1H3ZM15 5a3.1 3.1 0 0 1 0 6m2 3a5 5 0 0 1 4 5v1h-3" />
      </>
    ),
  },
] as const;
function Rings() {
  return (
    <svg
      viewBox="0 0 560 560"
      className={h.rings}
      aria-hidden="true"
      fill="none"
    >
      <g stroke="currentColor">
        <circle cx="280" cy="280" r="233" strokeWidth="1.5" opacity=".8" />
        <circle
          cx="280"
          cy="280"
          r="225"
          strokeDasharray="1 9"
          strokeWidth="3"
          opacity=".8"
        />
        <circle cx="280" cy="280" r="193" opacity=".4" />
        <path d="M280 15v20m0 490v20M15 280h20m490 0h20M50 280h40m380 0h40M280 50v25m0 410v25" />
        <ellipse
          cx="280"
          cy="280"
          rx="274"
          ry="113"
          transform="rotate(-32 280 280)"
          strokeWidth="1.3"
        />
        <ellipse
          cx="280"
          cy="280"
          rx="268"
          ry="106"
          transform="rotate(-32 280 280)"
          strokeWidth=".7"
          opacity=".6"
        />
      </g>
      {[
        [120, 114, 10],
        [69, 379, 6],
        [460, 110, 7],
        [489, 343, 15],
        [94, 275, 4],
        [423, 432, 8],
        [533, 177, 7],
      ].map(([x, y, r]) => (
        <path
          key={x}
          d="M0-1Q.1-.1 1 0 .1.1 0 1-.1.1-1 0-.1-.1 0-1Z"
          transform={`translate(${x} ${y}) scale(${r})`}
          fill="white"
        />
      ))}
    </svg>
  );
}
export function Dashboard() {
  const { builds } = useSyncExternalStore(
    boxStore.subscribe,
    boxStore.get,
    boxStore.server,
  );
  const { teams } = useSyncExternalStore(
    libraryStore.subscribe,
    libraryStore.get,
    libraryStore.server,
  );
  const draft = useSyncExternalStore(
    teamStore.subscribe,
    teamStore.get,
    teamStore.server,
  );
  const [active, setActive] = useState(0);
  const preset = featured[active]!;
  const record = characterRecord(preset.resonatorId)!;
  const build =
    builds.find((x) => x.resonatorId === preset.resonatorId) ?? preset;
  const { rotations, target, selectedBuildId } = useLabSettings();
  const result = useMemo(() => {
    try {
      return runRotationLab(
        resolvePersonalLoadout(build),
        build.finalStats,
        target,
        undefined,
        rotations[build.id] ?? initialRotation,
      )?.simulation;
    } catch {
      return;
    }
  }, [build, rotations, target]);
  const recent = builds
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);
  const activeGroup = draft.selectedBuildIds.flatMap((id) =>
    [...builds, ...samples].filter((b) => b.id === id),
  );
  return (
    <div className={s.page}>
      <section className={h.banner} data-name={preset.resonatorId}>
        <div className={h.illustration}>
          <Rings />
          {record.art && (
            <Image
              key={record.art}
              src={record.art}
              alt={record.name}
              unoptimized
              width={720}
              height={720}
              loading="eager"
              className={h.art}
            />
          )}
        </div>
        <div className={h.intro}>
          <p className={h.tag}>
            <span /> Wuthering Waves
          </p>
          <h1>
            Ton DPS en solo
            <br />
            <em>et en équipe.</em>
          </h1>
          <p className={h.lead}>
            Prépare tes builds et découvre comment les rotations, les bonus et
            les séquences changent tes dégâts.
          </p>
          <div className={h.buttons}>
            <Link
              href="/personal-dps"
              className={s.primary}
              onClick={() => saveLabSettings({ selectedBuildId: build.id })}
            >
              Simuler {record.name} <span aria-hidden="true">→</span>
            </Link>
            <Link href="/team-dps" className={s.button}>
              Composer une équipe
            </Link>
          </div>
        </div>
        <div
          className={h.selector}
          role="group"
          aria-label="Personnage à simuler"
        >
          {featured.map((c, i) => {
            const item = characterRecord(c.resonatorId)!;
            return (
              <button
                type="button"
                key={c.id}
                aria-label={"Choisir " + item.name}
                title={item.name}
                aria-pressed={i === active}
                onClick={() => setActive(i)}
              >
                <Image
                  unoptimized
                  src={item.icon!}
                  width={50}
                  height={50}
                  alt=""
                />
              </button>
            );
          })}
        </div>
        <div className={h.snapshot} aria-live="polite">
          <div>
            <b>
              {record.name} · S{build.sequence}
            </b>
            <span>
              {build === preset ? "Modèle" : "Ma Box"} ·{" "}
              {elementName[record.element]}
            </span>
          </div>
          {result && (
            <>
              <i />
              <div>
                <b>{number(result.personalDps.expected)}</b>
                <span>DPS estimé</span>
              </div>
              <i />
              <div>
                <b>{seconds(result.rotationDurationSeconds)}</b>
                <span>Rotation</span>
              </div>
            </>
          )}
        </div>
      </section>
      {(recent.length > 0 || activeGroup.length > 0) && (
        <section className={s.card}>
          <div className={s.rowBetween}>
            <h2>Reprendre</h2>
            <Link href="/sauvegarde" className={s.link}>
              Ma sauvegarde →
            </Link>
          </div>
          <div className={s.row}>
            {recent.map((b) => (
              <Link
                className={s.chip}
                data-current={selectedBuildId === b.id}
                key={b.id}
                href="/personal-dps"
                onClick={() => saveLabSettings({ selectedBuildId: b.id })}
              >
                {nameOf(b)} · S{b.sequence}
              </Link>
            ))}
            {!!activeGroup.length && (
              <Link className={s.chip} href="/team-dps">
                {activeGroup.map(nameOf).join(" → ")}
              </Link>
            )}
          </div>
        </section>
      )}
      <section className={h.tools}>
        {tools.map((t, i) => (
          <Link className={h.tool} href={t.href} key={t.href}>
            <div className={h.bar}>
              <span className={h.symbol}>
                <svg
                  width="23"
                  height="23"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {t.shape}
                </svg>
              </span>
              <span className={h.jump} aria-hidden="true">
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                >
                  <path d="M6 18 18 6M6 6h12v12" />
                </svg>
              </span>
            </div>
            <h2>{t.label}</h2>
            <p>
              {i === 3 && teams.length
                ? teams.length +
                  " équipe" +
                  (teams.length > 1 ? "s enregistrées" : " enregistrée") +
                  ". " +
                  t.copy
                : t.copy}
            </p>
          </Link>
        ))}
      </section>
      <div className={h.bottom}>
        <section className={s.card}>
          <div className={s.rowBetween}>
            <h2>Catalogue</h2>
            <Link className={s.link} href="/data">
              Explorer →
            </Link>
          </div>
          <div className={h.counts}>
            {catalog.map(([key, title, count]) => (
              <Link key={key} href={"/data?type=" + key}>
                <strong>{count}</strong>
                <span>{title}</span>
              </Link>
            ))}
          </div>
        </section>
        <section className={s.card}>
          <h2>Comment lire le DPS ?</h2>
          <p className={s.hint}>
            Vérifie les hypothèses, les durées de référence et les limites de
            chaque simulation.
          </p>
          <div className={s.row}>
            <Link className={s.link} href="/methode">
              Sources et méthode →
            </Link>
            <Link className={s.link} href="/audit">
              Audit par personnage →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
