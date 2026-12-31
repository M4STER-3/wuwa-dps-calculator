import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  readGuide,
  labelText,
  iconPath,
  searchRows,
  searchIndex,
  templates,
} from "./model";
import {
  characterPoint,
  weaponPoint,
  weaponKey,
  characterRecord,
} from "@/data/lab-projection";

const guide = readGuide(
  JSON.parse(readFileSync("public/data/wuwa/lab-guide-v1.json", "utf8")),
);
const rows = searchIndex(guide);
describe("local catalog", () => {
  it("exposes one playable template per character, with all ten attribute columns", () => {
    expect(guide.characters).toHaveLength(56);
    expect(rows).toHaveLength(388);
    expect(new Set(rows.map((r) => r.item.id)).size).toBe(rows.length);
    for (const c of guide.characters) {
      const template = templates.get(c.id)!;
      const record = characterRecord(template.resonatorId)!;
      expect(record.art ?? "").not.toContain("2f051217acea3c231a96");
      expect(characterPoint(template.resonatorId, 90)?.attack).toBeGreaterThan(
        0,
      );
      expect(c.sequences).toHaveLength(6);
      for (const skill of c.skills)
        expect(skill.values.every((row) => row.length === 11)).toBe(true);
    }
    for (const w of guide.weapons)
      expect(weaponPoint(weaponKey(w.id), 90)?.baseAttack).toBeGreaterThan(0);
    for (const e of guide.echoes) {
      expect(e.sets.every((id) => guide.sets.some((s) => s.id === id))).toBe(
        true,
      );
      expect(e.cooldown).toBeGreaterThan(0);
    }
  });
  it("uses only local images and search names, weapon effects and localized categories", () => {
    expect(iconPath("https://example.com/image.jpg")).toBeUndefined();
    expect(new Set(guide.echoes.map((e) => e.icon)).size).toBeGreaterThan(140);
    expect(searchRows(rows, "Sanhua")[0].item.name).toBe("Sanhua");
    expect(searchRows(rows, "lame large").length).toBeGreaterThan(5);
    expect(searchRows(rows, "ÉLECTRO").length).toBeGreaterThan(3);
    expect(searchRows(rows, "Rover: ").length).toBe(4);
    expect(
      searchRows(rows, "Freezing Frost").some((e) => e.category === "echoes"),
    ).toBe(true);
  });
  it("selects passive rank text for display without changing numbers elsewhere", () => {
    expect(
      labelText("At 10s, 2/4/6/8/10 stacks · 2.5%/5%/7.5%/10%/12.5%", 3),
    ).toBe("At 10s, 6 stacks · 7.5%");
    expect(labelText("10/12/14/16/18% · 5/10", 2)).toBe("12% · 5/10");
    expect(labelText(JSON.stringify(guide))).not.toContain("{Cus:");
  });
});
