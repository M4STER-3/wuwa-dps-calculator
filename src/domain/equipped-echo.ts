import type { UserBuild } from "./models";
const aliases = new Map([
  ["echo:6000191", "sigillum"],
  ["echo:6000088", "nightmare-thundering-mephis"],
  ["echo:6000167", "reminiscence-threnodian-leviathan"],
  ["echo:6000060", "fallacy-of-no-return"],
]);
export function equippedEchoId(
  build: Pick<UserBuild, "mainEchoId" | "echoLoadout">,
) {
  const loadout = build.echoLoadout;
  // Legacy presets kept the active id outside the array. Only accept that
  // fallback if the same Echo is still equipped in this exact loadout.
  const legacy = loadout?.echoes.find(
    (e) => (aliases.get(e.echoId) ?? e.echoId) === build.mainEchoId,
  );
  const id = loadout
    ? (loadout.mainEchoId ?? legacy?.echoId)
    : build.mainEchoId;
  return id ? (aliases.get(id) ?? id) : undefined;
}
/** Replacing or explicitly removing a detailed loadout also removes references
 * to the old single-set fallback and its old active skill. */
export function equipEchoes(
  build: UserBuild,
  echoLoadout: UserBuild["echoLoadout"],
): UserBuild {
  const updated = {
    ...build,
    sonataId: undefined,
    mainEchoId: undefined,
    echoLoadout,
  };
  return { ...updated, mainEchoId: equippedEchoId(updated) };
}
