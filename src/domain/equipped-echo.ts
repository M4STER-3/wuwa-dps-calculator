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
  const id = loadout ? loadout.mainEchoId : build.mainEchoId;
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
