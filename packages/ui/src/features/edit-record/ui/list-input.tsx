import { cn } from "cn";
import { useState } from "react";
import type { ClipboardEvent, KeyboardEvent, ReactElement } from "react";
import type { FieldDef } from "@admigo/core";
import { useTranslation } from "react-i18next";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/shared/ui/shadcn";
import { isPhoneList, transformed } from "@/entities/resource";
import { findKind, kindText, useKindFormat, useSettings } from "@/shared/config";
import type { KindFormat, KindParts } from "@/shared/config";
import { inlineLabel, useFormat, useLabel } from "@/shared/i18n";
import { displayPhone, phoneSearch } from "@/shared/lib";
import { FIELD_SURFACE } from "@/shared/ui/data";
import type { FieldInputProps } from "./field-input";

const ADD_KEYS: ReadonlySet<string> = new Set(["Enter", ",", ";"]);
const SEPARATORS = /[,;\n]+/u;
const SPACED = /[\s,;]+/u;

function itemPattern(field: FieldDef): RegExp | undefined {
  const pattern = field.items?.constraints?.pattern;
  if (pattern === undefined) return undefined;
  try {
    return new RegExp(pattern, "u");
  } catch {
    return undefined;
  }
}

function splitter(pattern: RegExp | undefined): RegExp {
  return pattern !== undefined && !pattern.test("a b") && !pattern.test(" ") ? SPACED : SEPARATORS;
}

function textItems(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.flatMap((item): string[] =>
        typeof item === "string" ? [item] : typeof item === "number" ? [String(item)] : [],
      )
    : [];
}

type Rejection =
  | { readonly kind: "type" }
  | { readonly kind: "minimum" | "maximum"; readonly limit: number }
  | { readonly kind: "item"; readonly reason: string | undefined };

interface ItemCheck {
  readonly kind: KindParts;
  readonly field: FieldDef;
  readonly format: KindFormat;
}

function checked(check: ItemCheck, text: string): string | Rejection {
  const reason = check.kind.validate?.(text, check.field, check.format);
  if (reason !== undefined) return { kind: "item", reason };
  return (
    kindText(check.kind, text, check.field, check.format) ?? { kind: "item", reason: undefined }
  );
}

function rejection(field: FieldDef, text: string): Rejection | undefined {
  const number = Number(text);
  const bounds = field.items?.constraints;
  if (!Number.isInteger(number)) return { kind: "type" };
  if (bounds?.minimum !== undefined && number < bounds.minimum)
    return { kind: "minimum", limit: bounds.minimum };
  if (bounds?.maximum !== undefined && number > bounds.maximum)
    return { kind: "maximum", limit: bounds.maximum };
  return undefined;
}

interface EntryRules {
  readonly field: FieldDef;
  readonly whole: boolean;
  readonly check: ItemCheck | undefined;
  readonly free: boolean;
  readonly items: readonly string[];
  readonly options: readonly string[];
}

interface Refusal {
  readonly text: string;
  readonly found: Rejection;
}

function sortEntries(
  entered: readonly string[],
  { field, whole, check, free, items, options }: EntryRules,
): { readonly fresh: readonly string[]; readonly wrong: readonly Refusal[] } {
  const wrong: Refusal[] = [];
  const typed = entered.flatMap((next) => {
    if (next === "") return [];
    const found = whole ? rejection(field, next) : undefined;
    if (found !== undefined) {
      wrong.push({ text: next, found });
      return [];
    }
    if (check === undefined || !free) return [next];
    const result = checked(check, next);
    if (typeof result === "string") return [result];
    wrong.push({ text: next, found: result });
    return [];
  });
  const fresh = typed
    .filter((next, index, all) => next !== "" && all.indexOf(next) === index)
    .filter((next) => !wrong.some((entry) => entry.text === next))
    .filter((next) => !items.includes(next) && (free || options.includes(next)));
  return { fresh, wrong };
}

export function ListInput(props: FieldInputProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { id, field, label, value, invalid, describedBy, issues, enumLabel, onChange, onBlur } =
    props;
  const format = useFormat();
  const settings = useSettings();
  const kindFormat = useKindFormat(props.resource);
  const phones = isPhoneList(field);
  const itemKind =
    field.items === undefined ? undefined : findKind(settings, field.items, props.resource);
  const check: ItemCheck | undefined =
    itemKind === undefined || itemKind.native || field.items === undefined
      ? undefined
      : { kind: itemKind, field: field.items, format: kindFormat };
  const anchor = useComboboxAnchor();
  const [draft, setDraft] = useState("");
  const [refused, setRefused] = useState<readonly string[]>([]);
  const items = textItems(value);
  const options = (field.items?.enumValues ?? []).map(String);
  const free = options.length === 0;
  const labels = useLabel();
  const name = labels.item(field) ?? inlineLabel(label ?? field.label, i18n.language);
  const pattern = itemPattern(field);
  const whole = field.items?.type === "integer";
  const split = whole ? SPACED : splitter(pattern);
  const send = (next: readonly string[]) => onChange(whole ? next.map(Number) : [...next]);
  const normal = async (text: string) => {
    const typed = text.trim();
    if (phones) return phoneSearch(typed, format.phoneCountry);
    return field.items === undefined ? typed : transformed(field.items, typed);
  };
  const reason = (found: Rejection) =>
    found.kind === "item"
      ? (found.reason ?? t(($) => $.validation.custom))
      : found.kind === "type"
        ? t(($) => $.validation.type, { expected: "integer" })
        : found.kind === "minimum"
          ? t(($) => $.validation.minimum, { limit: found.limit })
          : t(($) => $.validation.maximum, { limit: found.limit });
  const add = async (text: string) => {
    const entered = await Promise.all(text.split(free ? split : SEPARATORS).map(normal));
    const { fresh, wrong } = sortEntries(entered, { field, whole, check, free, items, options });
    setDraft(wrong.map((entry) => entry.text).join(" "));
    setRefused(
      wrong.map((entry) =>
        t(($) => $.form.notAdded, { value: entry.text, reason: reason(entry.found) }),
      ),
    );
    if (fresh.length > 0) send([...items, ...fresh]);
  };
  const spaced = split === SPACED;
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const adds = ADD_KEYS.has(event.key) || (spaced && event.key === " ");
    if (!free || !adds || draft.trim() === "") return;
    event.preventDefault();
    void add(draft);
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!free || !SPACED.test(text.trim())) return;
    event.preventDefault();
    void add(`${draft}${text}`);
  };
  const broken = (item: string) => pattern !== undefined && !pattern.test(item);
  const shown = (item: string) => {
    if (!free) return enumLabel(item);
    return phones ? displayPhone(item, format.phoneCountry).text : item;
  };
  const combobox = (
    <Combobox
      multiple
      items={options}
      value={[...items]}
      onValueChange={(next: string[]) => send(next)}
      inputValue={draft}
      onInputValueChange={(next: string, details: { readonly reason: string }) => {
        if (free && details.reason === "input-clear") return;
        setDraft(next);
        if (next.trim() === "") setRefused([]);
      }}
    >
      <ComboboxChips
        ref={anchor}
        data-slot="list-input"
        className={cn(FIELD_SURFACE, "min-h-(--field-h) px-1.5")}
      >
        {items.map((item, index) => (
          <ComboboxChip
            key={item}
            data-invalid={issues?.[String(index)] === undefined && !broken(item) ? undefined : true}
            title={issues?.[String(index)]}
            removeLabel={t(($) => $.links.remove, { title: shown(item) })}
            className="data-invalid:bg-destructive/10 data-invalid:text-destructive-foreground"
          >
            {shown(item)}
          </ComboboxChip>
        ))}
        <ComboboxChipsInput
          id={id}
          aria-invalid={invalid || refused.length > 0}
          aria-describedby={describedBy}
          placeholder={items.length === 0 ? t(($) => $.form.addValue, { item: name }) : undefined}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => {
            if (free) void add(draft);
            onBlur();
          }}
          className="h-5 min-w-24 bg-transparent px-1 text-sm text-text-strong placeholder:text-text-tertiary"
        />
      </ComboboxChips>
      {free ? null : (
        <ComboboxContent anchor={anchor}>
          <ComboboxList>
            {(option: string) => (
              <ComboboxItem key={option} value={option}>
                {enumLabel(option)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      )}
    </Combobox>
  );
  return (
    <>
      {combobox}
      {refused.length === 0 ? null : (
        <p
          role="alert"
          data-slot="list-input-refused"
          className="text-xs text-destructive-foreground"
        >
          {refused.join(" · ")}
        </p>
      )}
    </>
  );
}
