import type { Admin, AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { isPerson, relationResource, titleField } from "@/entities/resource";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

export interface FeedPlan {
  readonly body: FieldDef;
  readonly author: FieldDef;
  readonly authors: AdminResource;
  readonly time: FieldDef;
}

const CREATED = /(^|_)created(_at|_on)?$/i;

export function feedPlan(
  admin: Admin,
  def: ResourceDef,
  relation: RelationDef,
): FeedPlan | undefined {
  if (relation.kind !== "hasMany" || titleField(def) !== undefined) return undefined;
  const body = def.fields.find((field) => field.type === "text" && field.writeOnly !== true);
  const time = def.fields.find((field) => field.type === "datetime" && CREATED.test(field.name));
  const people = def.fields.flatMap((field) => {
    if (field.name === relation.foreignKey) return [];
    const target = admin.findResource(relationResource(field));
    return target !== undefined && isPerson(target.def) ? [{ field, target }] : [];
  });
  const [first] = people;
  if (body === undefined || time === undefined || first === undefined) return undefined;
  return { body, time, author: first.field, authors: first.target };
}
