import { isRecord } from "@admigo/core/primitives";

type Row = Readonly<Record<string, unknown>>;

function filled(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.some(filled);
  if (isRecord(value)) return Object.values(value).some(filled);
  return true;
}

export function rowDetails(row: Row, fields: readonly string[] | undefined): Row | undefined {
  if (fields === undefined || !fields.some((name) => filled(row[name]))) return undefined;
  return fields.reduce<Row>((shown, name) => {
    const value = row[name];
    return isRecord(value) ? { ...shown, ...value } : { ...shown, [name]: value };
  }, {});
}
