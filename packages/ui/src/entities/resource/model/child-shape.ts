import { nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import type { FindResource } from "./archetype";
import { isPerson, relationResource } from "./presentation";
import { messagePlan } from "./thread";

export type ChildShape = "thread" | "work" | "audit";

const TIMES: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const ACTOR_WORDS: ReadonlySet<string> = new Set([
  "actor",
  "admin",
  "author",
  "by",
  "editor",
  "operator",
  "reader",
  "staff",
  "user",
  "viewer",
]);
const ACTOR_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["email", "string", "relation"]);

function isActor(field: FieldDef, find: FindResource): boolean {
  if (field.type === "email") return true;
  const target = relationResource(field);
  const person = target === undefined ? undefined : find(target);
  if (person !== undefined && isPerson(person)) return true;
  return ACTOR_TYPES.has(field.type) && nameWords(field.name).some((word) => ACTOR_WORDS.has(word));
}

export function childShape(child: ResourceDef, parentKey: string, find: FindResource): ChildShape {
  if (messagePlan(child.fields) !== undefined) return "thread";
  const keys = new Set([child.idField, parentKey, ...(child.key ?? [])]);
  const own = child.fields.filter((field) => !keys.has(field.name));
  const times = own.filter((field) => TIMES.has(field.type));
  const actors = own.filter((field) => !TIMES.has(field.type) && isActor(field, find));
  return times.length > 0 && actors.length > 0 && times.length + actors.length === own.length
    ? "audit"
    : "work";
}
