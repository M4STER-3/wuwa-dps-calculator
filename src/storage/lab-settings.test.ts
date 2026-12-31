import { it, expect } from "vitest";
import { initialSettings, parseLabSettings } from "./lab-settings";
it("sanitizes target and measurement storage while preserving safe variants", () => {
  for (const bad of [
    null,
    "{",
    "{}",
    "22",
    '["stale"]',
    JSON.stringify({ version: 2 }),
  ])
    expect(parseLabSettings(bad)).toEqual(initialSettings);
  const saved = parseLabSettings(
    JSON.stringify({
      version: 1,
      target: {
        level: 100,
        tuneEnemyClass: "1C",
        physicalResistance: -30,
        elementalResistance: { aero: 0.4, electro: "bad" },
      },
      rotations: {
        build: {
          scenarioId: "iuno-hybrid",
          durationSeconds: 6,
          measurements: {
            a: { durationSeconds: 1, offsets: [0.4, 0.7] },
            b: { durationSeconds: 1, offsets: [0.8, 0.7] },
          },
          customActions: ["valid", 0],
        },
      },
    }),
  );
  expect(saved.target).toMatchObject({
    level: 100,
    tuneEnemyClass: "1C",
    physicalResistance: 0.1,
    elementalResistance: { aero: 0.4, electro: 0.1 },
  });
  expect(saved.rotations.build).toEqual({
    scenarioId: "iuno-hybrid",
    durationSeconds: 6,
    measurements: { a: { durationSeconds: 1, offsets: [0.4, 0.7] } },
  });
});
