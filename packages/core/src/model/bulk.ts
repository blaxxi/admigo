import type { Id } from "./id.js";
import type { AdminError } from "../errors.js";
import type { Query } from "./query.js";
import type { Rule } from "./rule.js";

export type BulkSelection =
  | { readonly kind: "ids"; readonly ids: readonly Id[] }
  | { readonly kind: "query"; readonly query: Query; readonly except: readonly Id[] };

export interface BulkFailure {
  readonly id: Id;
  readonly error: AdminError;
}

export interface BulkResult {
  readonly succeeded: readonly Id[];
  readonly failed: readonly BulkFailure[];
  readonly unconfirmed: readonly BulkFailure[];
}

export interface BulkSettings {
  readonly updateOperationId?: string;
  readonly deleteOperationId?: string;
  readonly maxSelectable?: number;
  readonly selectableWhen?: Rule;
}
