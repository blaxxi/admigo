import type { Admin, AdminResource } from "@admigo/core";
import { moveTargets } from "./move";
import type { MoveTarget } from "./move";
import { actionsAt } from "./placement";
import type { PlacedAction } from "./placement";

export interface BulkChoices {
  readonly moves: readonly MoveTarget[];
  readonly placed: readonly PlacedAction[];
  readonly deletes: boolean;
}

export function bulkChoices(admin: Admin, resource: AdminResource): BulkChoices {
  return {
    moves: moveTargets(admin, resource),
    placed: actionsAt(admin, resource, "bulk"),
    deletes: resource.capabilities().bulk !== "none" && resource.def.operations.delete,
  };
}

export function hasBulkChoices(choices: BulkChoices): boolean {
  return choices.moves.length > 0 || choices.placed.length > 0 || choices.deletes;
}
