import { isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useContentLocale } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { opensWide } from "../model/inline";
import { FieldInput } from "./field-input";

const SURFACE: LabelSurface = "form";

const PICKED: ReadonlySet<FieldDef["type"]> = new Set(["enum", "relation"]);
const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money"]);
const SEAM_PX = 4;
const POPUPS = '[role="listbox"], [role="dialog"], [data-slot="popover-content"]';

export interface InlineEditorProps {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly initialText?: string;
  readonly error?: string;
  readonly locale?: string;
  readonly onCommit: (value: unknown, refocus: boolean) => Promise<boolean>;
  readonly onCancel: () => void;
  readonly onTab: (back: boolean, value: unknown) => Promise<boolean>;
}

function typed(field: FieldDef, text: string): unknown {
  if (!NUMERIC.has(field.type)) return text;
  const parsed = Number(text);
  return Number.isNaN(parsed) ? null : parsed;
}

function startDraft(
  field: FieldDef,
  value: unknown,
  initialText: string | undefined,
  locale: string,
): unknown {
  if (initialText === undefined || picks(field)) return value;
  if (field.type === "translatable")
    return { ...(isRecord(value) ? value : {}), [locale]: initialText };
  return typed(field, initialText);
}

function picks(field: FieldDef): boolean {
  return PICKED.has(field.type) || field.options !== undefined;
}

function inside(element: HTMLElement | null, target: EventTarget | null): boolean {
  return element !== null && target instanceof Node && element.contains(target);
}

export function InlineEditor({
  def,
  field,
  value,
  initialText,
  error,
  locale: fixed,
  onCommit,
  onCancel,
  onTab,
}: InlineEditorProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const id = useId();
  const hint = `${id}-hint`;
  const problem = `${id}-error`;
  const box = useRef<HTMLDivElement>(null);
  const wide = opensWide(field);
  const [flush, setFlush] = useState(false);
  useLayoutEffect(() => {
    const cell = box.current?.closest("td, [role=gridcell]");
    if (cell instanceof HTMLElement)
      box.current?.style.setProperty("--cell-h", `${String(cell.offsetHeight)}px`);
  }, []);
  useLayoutEffect(() => {
    const element = box.current;
    const cell = element?.parentElement;
    if (!wide || element === null || cell === null || cell === undefined) return;
    const overhang = element.getBoundingClientRect().right - cell.getBoundingClientRect().right;
    if (overhang > 0 && overhang < SEAM_PX) setFlush(true);
  }, [wide]);
  const done = useRef(false);
  const { locale: active } = useContentLocale();
  const locale = fixed ?? active;
  const [draft, setDraft] = useState<unknown>(() => startDraft(field, value, initialText, locale));
  const finish = (run: () => Promise<boolean> | void) => {
    if (done.current) return;
    done.current = true;
    void Promise.resolve(run()).then((closed) => {
      if (closed === false) done.current = false;
    });
  };
  useEffect(() => {
    if (picks(field)) return;
    const control = box.current?.querySelector<HTMLElement>(
      'input[type="tel"], input, textarea, button',
    );
    control?.focus();
    if (control instanceof HTMLInputElement && control.type === "text") {
      const end = control.value.length;
      control.setSelectionRange(end, end);
    }
  }, [field]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (!inside(box.current, event.target) || event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      finish(onCancel);
    } else if (event.key === "Tab") {
      event.preventDefault();
      finish(() => onTab(event.shiftKey, draft));
    } else if (
      event.key === "Enter" &&
      !picks(field) &&
      !(field.type === "text" && event.shiftKey) &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      finish(() => onCommit(draft, true));
    }
  };
  return (
    <div
      ref={box}
      data-slot="inline-editor"
      onKeyDown={onKeyDown}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onBlur={(event) => {
        if (picks(field) || inside(box.current, event.relatedTarget)) return;
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (inside(box.current, active)) return;
          if (active instanceof Element && active.closest(POPUPS) !== null) return;
          finish(() => onCommit(draft, false));
        });
      }}
      className={cn(
        "absolute -start-px -top-px z-40 flex min-w-[calc(100%+2px)] flex-col in-[td:last-child]:min-w-[calc(100%+1px)] bg-background [&>[data-slot=field-shell]]:h-[calc(var(--cell-h,var(--row-h))+1px)] [&>[data-slot=record-picker]]:h-[calc(var(--cell-h,var(--row-h))+1px)] [&>[data-slot=select-trigger]]:h-[calc(var(--cell-h,var(--row-h))+1px)] [&>div:has([data-slot=field-shell])>[data-slot=field-shell]]:h-[calc(var(--cell-h,var(--row-h))+1px)]",
        wide && !flush ? "w-72" : "w-full",
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label.field(def, field, SURFACE)}
      </label>
      <FieldInput
        id={id}
        field={field}
        value={draft}
        invalid={error !== undefined}
        describedBy={error === undefined ? hint : `${problem} ${hint}`}
        compact
        inline
        locale={locale}
        resource={def.name}
        enumLabel={(option) => label.enumValue(def, field, option, SURFACE)}
        onChange={(next) => {
          setDraft(next);
          if (picks(field)) finish(() => onCommit(next, true));
        }}
        onPick={(next) => {
          setDraft(next);
          finish(() => onCommit(next, true));
        }}
        onBlur={() => {
          if (picks(field)) finish(onCancel);
        }}
      />
      <span id={hint} className="sr-only">
        {t(($) => $.inlineEdit.hint, { field: label.field(def, field, SURFACE) })}
      </span>
      {error === undefined ? null : (
        <span
          id={problem}
          role="alert"
          data-slot="inline-error"
          className="absolute start-0 top-full mt-0.5 w-max max-w-72 rounded-md bg-background px-2 py-1 text-xs text-destructive shadow-pop"
        >
          {error}
        </span>
      )}
    </div>
  );
}
