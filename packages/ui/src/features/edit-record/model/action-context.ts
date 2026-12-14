import type { ActionDef, FieldDef, Id, OperationDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { webUrl } from "@/shared/lib";

type Values = Readonly<Record<string, unknown>>;

type ActionRedirect = NonNullable<ActionDef["redirect"]>;

function holds(field: FieldDef, value: unknown): boolean {
  if (value === undefined || value === null) return false;
  const choices: readonly unknown[] | undefined = field.enumValues;
  return field.type !== "enum" || choices === undefined || choices.includes(value);
}

function storedNull(field: FieldDef, record: Values): boolean {
  return field.nullable && record[field.name] === null;
}

export function prefill(fields: readonly FieldDef[], record: Values | undefined): Values {
  if (record === undefined) return {};
  return Object.fromEntries(
    fields.flatMap((field) =>
      Object.hasOwn(record, field.name) &&
      (holds(field, record[field.name]) || storedNull(field, record))
        ? [[field.name, record[field.name]]]
        : [],
    ),
  );
}

export function answerValue(answer: unknown, path: string | undefined): unknown {
  return path === undefined ? answer : get(answer, path);
}

function operationUrl(
  operation: OperationDef,
  baseUrl: string,
  path: Readonly<Record<string, Id>>,
): URL | undefined {
  const filled = operation.path.replace(/\{([^/{}]+)\}/g, (_match, name: string) =>
    encodeURIComponent(String(path[name] ?? "")),
  );
  return webUrl(`${baseUrl.replace(/\/+$/, "")}${filled}`);
}

export function redirectTarget(input: {
  readonly operation: OperationDef;
  readonly redirect: ActionRedirect;
  readonly baseUrl: string;
  readonly here: string;
  readonly path?: Readonly<Record<string, Id>>;
  readonly answer?: unknown;
}): string | undefined {
  const { operation, redirect, baseUrl, here } = input;
  const url =
    redirect.from === undefined
      ? operationUrl(operation, baseUrl, input.path ?? {})
      : webUrl(answerValue(input.answer, redirect.from));
  if (url === undefined) return undefined;
  if (redirect.returnParam !== undefined) url.searchParams.set(redirect.returnParam, here);
  return url.toString();
}
