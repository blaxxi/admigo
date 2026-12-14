import { isRecord } from "../primitives/value.js";

function without(value: unknown, path: readonly string[]): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => without(item, path));
  if (!isRecord(value) || !Object.hasOwn(value, head)) return value;
  if (rest.length === 0) {
    const { [head]: _hidden, ...kept } = value;
    void _hidden;
    return kept;
  }
  return { ...value, [head]: without(value[head], rest) };
}

export function redact<T>(record: T, paths: readonly string[] | undefined): T {
  if (paths === undefined || paths.length === 0) return record;
  return paths.reduce<unknown>((row, path) => without(row, path.split(".")), record) as T;
}
