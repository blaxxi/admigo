import type { Query, ResourceDef, SavedView } from "@admigo/core";
import { activeView } from "./defaults";

type Copy = NonNullable<ResourceDef["empty"]>;

export interface EmptyCopy {
  readonly narrowed: boolean;
  readonly title?: string;
  readonly description?: string;
}

interface Text {
  readonly title?: string;
  readonly description?: string;
}

function own(copy: Copy | undefined): Text | undefined {
  const title = copy?.title ?? copy?.text;
  if (title === undefined && copy?.description === undefined) return undefined;
  return {
    ...(title === undefined ? {} : { title }),
    ...(copy?.description === undefined ? {} : { description: copy.description }),
  };
}

function filtered(copy: Copy | undefined): Text | undefined {
  const value = copy?.filtered;
  return typeof value === "string" ? { title: value } : value;
}

function narrowedBy(def: ResourceDef, query: Query, view: SavedView | undefined): boolean {
  if ((query.search ?? "") !== "") return true;
  return query.filters.length > 0 && view === undefined;
}

export function emptyCopy(def: ResourceDef, query?: Query): EmptyCopy {
  const view = query === undefined ? undefined : activeView(def, query);
  const narrowed = query !== undefined && narrowedBy(def, query, view);
  const text = narrowed
    ? (filtered(view?.empty) ?? filtered(def.empty))
    : (own(view?.empty) ?? own(def.empty));
  return { narrowed, ...text };
}
