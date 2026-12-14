import { isEmptyValue } from "@admigo/core/primitives";
import { fillTemplate } from "@admigo/core";
import type { ActionDef, TemplateOptions } from "@admigo/core";
import { get } from "es-toolkit/compat";

type Values = Readonly<Record<string, unknown>>;

export interface ActionScope {
  readonly record?: Values;
  readonly form?: Values;
  readonly me?: Values;
  readonly preview?: unknown;
  readonly answer?: unknown;
  readonly page?: Values;
  readonly label?: string;
  readonly message?: string;
}

const SOURCE = /^\$(record|form|me|preview|answer|page|label|message)(?:\.(.+))?$/;

export function scopeValues(scope: ActionScope): Values {
  const { record, ...sources } = scope;
  return {
    ...record,
    $record: record,
    ...Object.fromEntries(Object.entries(sources).map(([name, value]) => [`$${name}`, value])),
  };
}

export type ScopeFormat = NonNullable<TemplateOptions["format"]>;

export function fillAction(template: string, scope: ActionScope, format?: ScopeFormat): string {
  return (
    fillTemplate(template, scopeValues(scope), {
      blank: true,
      format: (read) => format?.(read) ?? (read.style === "label" ? String(read.value) : undefined),
    }) ?? ""
  );
}

function resolved(source: string, scope: ActionScope): unknown {
  const [, name, path] = SOURCE.exec(source) ?? [];
  if (name === undefined) return source;
  const base = scopeValues(scope)[`$${name}`];
  return path === undefined ? base : get(base, path);
}

export function actionInput(input: ActionDef["input"], scope: ActionScope): Values {
  return Object.fromEntries(
    Object.entries(input ?? {}).map(([name, source]) => [
      name,
      typeof source === "string"
        ? resolved(source, scope)
        : Array.isArray(source)
          ? source
              .map((candidate: string) => resolved(candidate, scope))
              .find((item: unknown) => !isEmptyValue(item))
          : source,
    ]),
  );
}
