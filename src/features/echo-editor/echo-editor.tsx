"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { resonators } from "@/data/lab-catalog";
import { emptyCharacterBox, updateBuild } from "@/domain/character-box";
import type { UserBuild } from "@/domain/models";
import {
  createBrowserCharacterBoxStorage,
  getBrowserCharacterBoxSnapshot,
  subscribeToBrowserCharacterBox,
} from "@/storage/character-box-storage";
import { useLabSettings } from "@/features/lab/controls";
import { display, nameOf } from "@/features/lab/samples";
import {
  useBuildWorkshop,
  SaveWorkshop,
  EchoEquipment,
  EquipmentReview,
} from "@/features/character-box/workshop";
import s from "@/features/lab/lab.module.css";

const empty = emptyCharacterBox();
export function EchoEditor() {
  const box = useSyncExternalStore(
    subscribeToBrowserCharacterBox,
    getBrowserCharacterBoxSnapshot,
    () => empty,
  );
  const { selectedBuildId } = useLabSettings();
  const [chosen, setChosen] = useState("");
  const [saved, setSaved] = useState("");
  const builds = box.builds.filter((b) =>
    resonators.some((r) => r.id === b.resonatorId),
  );
  const build =
    builds.find((b) => b.id === (chosen || selectedBuildId)) ?? builds[0];
  function save(next: UserBuild) {
    const storage = createBrowserCharacterBoxStorage();
    storage.save(updateBuild(storage.load(), next));
    setSaved(next.updatedAt);
  }
  return (
    <div className={s.page}>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Équipement · Ma Box</p>
          <h1>Atelier d’Échos</h1>
        </div>
        <div className={s.row}>
          <Link className={s.button} href="/character-box">
            Ma Box
          </Link>
          <Link href="/personal-dps" className={s.primary}>
            DPS personnel →
          </Link>
        </div>
      </header>
      {build ? (
        <Editor
          key={build.id + build.updatedAt}
          build={build}
          builds={builds}
          choose={setChosen}
          save={save}
          success={saved === build.updatedAt}
        />
      ) : (
        <section className={s.hero}>
          <p className={s.kicker}>Premier équipement</p>
          <h2>Choisis un personnage dans ta Box</h2>
          <p>
            Prépare ses cinq Échos, compare le DPS et enregistre la combinaison
            qui te convient.
          </p>
          <div className={s.row}>
            <Link className={s.primary} href="/character-box">
              Ajouter un personnage
            </Link>
            <Link className={s.button} href="/data?tab=echoes">
              Parcourir les Échos
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
function Editor({
  build,
  builds,
  choose,
  save,
  success,
}: {
  build: UserBuild;
  builds: UserBuild[];
  choose: (id: string) => void;
  save: (b: UserBuild) => void;
  success: boolean;
}) {
  const w = useBuildWorkshop(build, save);
  return (
    <>
      <section className={s.card}>
        <div className={s.rowBetween}>
          <label className={s.field}>
            Personnage
            <select
              value={build.id}
              onChange={(e) => {
                if (w.checkClose()) choose(e.target.value);
              }}
            >
              {builds.map((b) => (
                <option value={b.id} key={b.id}>
                  {display(b)}
                </option>
              ))}
            </select>
          </label>
          <p className={s.hint}>
            Les deux simulateurs reprennent cette fiche après enregistrement.
          </p>
        </div>
        {success && !w.dirty && !w.pendingEcho && (
          <p role="status" className={s.success}>
            Équipement enregistré pour {nameOf(build)}.
          </p>
        )}
      </section>
      <section className={s.card}>
        <EchoEquipment workshop={w} open />
      </section>
      <section className={s.card}>
        <h2>Impact sur la fiche de {nameOf(build)}</h2>
        <EquipmentReview workshop={w} />
        <div className={s.row}>
          <SaveWorkshop workshop={w} />
        </div>
      </section>
    </>
  );
}
