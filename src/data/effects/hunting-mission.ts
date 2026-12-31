import type { ActionResourceOperation, CombatAction } from "@/domain/models";
import { Kit, n } from "./kit";

export function deathblade(k: Kit) {
  k.define("deathblade-gear", "Deathblade Gear", {
    triggers: [
      {
        event: "action-start",
        predicates: [k.on("calcharo-liberation")],
        operations: [
          {
            kind: "resource",
            operation: "gain",
            resourceId: "killing-intent",
            amount: n(5),
          },
        ],
      },
    ],
  });
}

// Phantom Etching, I.R.I.S. 1301400, sets Killing Intent to its cap at
// activation. Each subsequent Roar stage earns one point regardless of the
// number of contacts. Legacy energy fields are accounted for separately.
export function bindHuntingMission(actions: readonly CombatAction[]) {
  return actions.map((action) => {
    const meter = (id: string) => id === "cruelty" || id === "killing-intent";
    const ops: ActionResourceOperation[] = [];
    for (const { resource, amount } of action.costs ?? []) {
      if (meter(resource) && amount !== null)
        ops.push({
          operation: "consume",
          stage: "before-action",
          resourceId: resource,
          amount,
        });
    }
    for (const { resource, amount } of action.gains ?? []) {
      if (meter(resource) && amount !== null)
        ops.push({
          operation: "gain",
          stage: "after-action",
          resourceId: resource,
          amount,
        });
    }
    return ops.length
      ? {
          ...action,
          resourceOperations: [...(action.resourceOperations ?? []), ...ops],
        }
      : action;
  });
}
