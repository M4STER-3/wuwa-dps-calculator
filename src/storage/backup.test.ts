import { it, describe, expect, vi, afterEach } from "vitest";
import { createLocalStore, writeLocalRecords } from "./browser-store";
import { initialLibrary, readLibrary } from "./saved-teams";
import { initialSettings } from "./lab-settings";
import { emptyTeam } from "./team-rotation-storage";
import {
  serializeBackup,
  parseBackup,
  addMissingBuilds,
  type WorkspaceData,
} from "./backup";
import { samples } from "@/features/lab/samples";
import { readCharacterBox } from "@/domain/character-box";
const data: WorkspaceData = {
  box: {
    schemaVersion: 1,
    builds: [
      { ...samples[0], id: "aa" },
      {
        ...samples.find((x) => x.resonatorId !== samples[0].resonatorId)!,
        id: "bb",
      },
    ],
  },
  team: {
    ...emptyTeam,
    actorIds: ["a"],
    startingActorId: "a",
    selectedBuildIds: ["aa"],
    observedEnergyByActorId: { a: 120 },
    trialByBuildId: {
      aa: {
        target: 140,
        allowReplacement: true,
        updatedAt: samples[0].updatedAt,
      },
    },
    sequencesByActorId: { a: 2 },
  },
  settings: {
    ...initialSettings,
    selectedBuildId: "aa",
    rotations: {
      aa: {
        scenarioId: "a",
        measurements: { hit: { durationSeconds: 1.5, offsets: [0, 0.3] } },
      },
    },
  },
  library: initialLibrary,
};
const library = {
  version: 1 as const,
  teams: [
    { id: "saved", name: "Tour", date: "2026-12-31T12:00Z", draft: data.team },
  ],
};
const full = { ...data, library };
const raw = serializeBackup(full);
describe("local backup", () => {
  it("round trips all sections, timings, energy and saved sequences", () => {
    expect(parseBackup(raw)).toEqual(full);
    expect(parseBackup(JSON.stringify(data.box))).toEqual({ box: data.box });
    expect(
      addMissingBuilds({ ...data.box, builds: [data.box.builds[0]] }, data.box),
    ).toEqual(data.box);
    expect(addMissingBuilds(data.box, data.box)).toEqual(data.box);
  });
  it("refuses incompatible or malformed saves without partially accepting the file", () => {
    for (const bad of [
      null,
      {},
      [],
      { ...full, format: "wuwa-lab", version: 2 },
      ...["team", "settings", "box", "library"].map((key) => ({
        ...JSON.parse(raw),
        [key]: null,
      })),
    ]) {
      expect(() => parseBackup(JSON.stringify(bad))).toThrow();
    }
    for (const id of ["aa", "__proto__", "constructor"]) {
      expect(
        readCharacterBox(
          JSON.stringify({
            ...data.box,
            builds: [data.box.builds[0], { ...data.box.builds[1], id }],
          }),
        ),
      ).toBeUndefined();
    }
    expect(
      readLibrary(
        JSON.stringify({
          ...library,
          teams: [...library.teams, ...library.teams],
        }),
      ),
    ).toBeUndefined();
    expect(() => parseBackup(raw.replace('"a":2', '"a":9'))).toThrow();
  });
});
describe("resilient local stores", () => {
  afterEach(() => vi.unstubAllGlobals());
  const make = (key: string) =>
    createLocalStore(key, 0, (s) => (/^\d+$/.test(s) ? Number(s) : undefined));
  const mock = () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, v: string) => {
        if (key === "full") throw Error("quota");
        values.set(key, v);
      },
      removeItem: (key: string) => values.delete(key),
    };
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), { localStorage: storage }),
    );
    return values;
  };
  it("keeps a denied store in memory even if the storage getter throws", async () => {
    vi.stubGlobal(
      "window",
      Object.defineProperty(new EventTarget(), "localStorage", {
        get() {
          throw new Error("blocked");
        },
      }),
    );
    const a = make("denied");
    expect(a.get()).toBe(0);
    expect(a.save(1)).toBe(false);
    expect(a.get()).toBe(1);
    expect(a.isTemporary()).toBe(true);
    await Promise.resolve();
  });
  it("protects a malformed local value while allowing an explicit restore", async () => {
    const values = mock();
    values.set("damaged", "?");
    const a = make("damaged");
    expect(a.save(5)).toBe(false);
    expect(values.get("damaged")).toBe("?");
    expect(a.get()).toBe(5);
    expect(writeLocalRecords([a.change(6)], true)).toBe(true);
    expect(a.get()).toBe(6);
    expect(values.get("damaged")).toBe("6");
    await Promise.resolve();
  });
  it("rolls back earlier writes on quota errors and publishes one consistent temporary copy", async () => {
    const values = mock();
    values.set("first", "9");
    const a = make("first"),
      b = make("full");
    expect(writeLocalRecords([a.change(10), b.change(11)])).toBe(false);
    expect(values.get("first")).toBe("9");
    expect(values.has("full")).toBe(false);
    expect([a.get(), b.get()]).toEqual([10, 11]);
    await Promise.resolve();
  });
});
