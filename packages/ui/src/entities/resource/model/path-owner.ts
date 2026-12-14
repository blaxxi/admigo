import type { ResourceDef } from "@admigo/core";

type Find = (name: string) => ResourceDef | undefined;

const SEPARATOR = ".";

export function pathOwner(
  def: ResourceDef,
  path: string,
  find: Find,
): { readonly def: ResourceDef; readonly name: string } {
  const names = path.split(SEPARATOR);
  let owner = def;
  let fields = def.fields;
  for (const name of names.slice(0, -1)) {
    const field = fields.find((candidate) => candidate.name === name);
    const target =
      field?.relation !== undefined && "resource" in field.relation
        ? find(field.relation.resource)
        : undefined;
    if (target !== undefined) owner = target;
    fields = target?.fields ?? field?.fields ?? [];
  }
  return owner === def ? { def, name: path } : { def: owner, name: names.at(-1) ?? path };
}
