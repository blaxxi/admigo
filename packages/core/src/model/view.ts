import type { Query } from "./query.js";
import type { EmptyCopy } from "./empty.js";

export interface SavedView {
  readonly id: string;
  readonly resource: string;
  readonly name: string;
  readonly scope: "user" | "role" | "global";
  readonly query: Query;
  readonly columns?: readonly string[];
  readonly isDefault?: boolean;
  readonly attention?: boolean;
  readonly empty?: EmptyCopy;
}
