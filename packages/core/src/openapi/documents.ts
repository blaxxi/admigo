import type { DocumentDef, OperationDef } from "../model/index.js";
import { segmentsOf, responseSchema, unwrapEnvelope } from "./collections.js";
import { labelFromName } from "../primitives/name.js";
import { dig } from "./refs.js";

const WRITE_METHODS: readonly OperationDef["method"][] = ["put", "patch", "post"];

function idLess(operation: OperationDef): boolean {
  return (
    operation.scope === "other" &&
    operation.resource === undefined &&
    operation.params.every((param) => param.in !== "path")
  );
}

function sharedLead(paths: readonly string[]): number {
  const split = paths.map(segmentsOf);
  const first = split[0] ?? [];
  let lead = 0;
  while (
    lead < first.length - 1 &&
    split.every((segments) => segments.length > lead + 1 && segments[lead] === first[lead])
  ) {
    lead += 1;
  }
  return lead;
}

export function documentsOf(
  spec: unknown,
  operations: readonly OperationDef[],
  envelopeKey: string,
): DocumentDef[] {
  const free = operations.filter(idLess);
  const lead = sharedLead(operations.map((operation) => operation.path));
  return free
    .filter((operation) => operation.method === "get")
    .flatMap((read): DocumentDef[] => {
      const write = WRITE_METHODS.flatMap(
        (method) => free.find((o) => o.method === method && o.path === read.path) ?? [],
      )[0];
      const actions = free.filter(
        (o) =>
          o.method === "post" &&
          o !== write &&
          o.path.startsWith(`${read.path}/`) &&
          segmentsOf(o.path).length === segmentsOf(read.path).length + 1,
      );
      if (write === undefined && actions.length === 0) return [];
      const name = segmentsOf(read.path).slice(lead).join("-");
      const schema = responseSchema(spec, dig(spec, "paths", read.path, "get"));
      const wrapped = unwrapEnvelope(spec, schema, envelopeKey) !== schema;
      return [
        {
          name,
          label: labelFromName(name),
          read: read.id,
          ...(write !== undefined && { write: write.id }),
          actions: actions.map((action) => action.id),
          ...(wrapped && { itemPath: envelopeKey }),
        },
      ];
    });
}
