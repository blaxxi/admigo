import { isRecord } from "@admigo/core/primitives";
import { Copy01Icon, TranslateIcon, LayoutTwoColumnIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useRef, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  LocaleChips,
  localeProgress,
  outdatedLocales,
  placeholderIssues,
  useContentLocale,
} from "@/entities/resource";
import type { PlaceholderIssues } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import { useNotify } from "@/shared/lib";
import { FIELD_SURFACE } from "@/shared/ui/data";
import {
  Button,
  Textarea,
  Toggle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import { BARE, Shell } from "./field-shell";
import type { FieldInputProps } from "./field-input";

const RTL_LANGUAGES: ReadonlySet<string> = new Set(["ar", "fa", "he", "ur", "yi", "ps", "dv"]);
const NEXT_KEY = "ArrowRight";
const PREVIOUS_KEY = "ArrowLeft";

type Translations = Readonly<Record<string, unknown>>;

function direction(locale: string): "rtl" | "ltr" {
  return RTL_LANGUAGES.has(locale.split("-")[0] ?? locale) ? "rtl" : "ltr";
}

function textOf(values: Translations, locale: string | undefined): string {
  const value = locale === undefined ? undefined : values[locale];
  return typeof value === "string" ? value : "";
}

function translationsOf(value: unknown, source: string): Translations {
  if (isRecord(value)) return value;
  return typeof value === "string" ? { [source]: value } : {};
}

export function usePlaceholderText(): (
  issues: PlaceholderIssues,
  source: string,
) => string | undefined {
  const { t } = useTranslation();
  const { name } = useContentLocale();
  return (issues, source) => {
    const language = name(source);
    if (issues.missing.length > 0) {
      return t(($) => $.content.placeholdersMissing, {
        tokens: issues.missing.join(", "),
        language,
      });
    }
    if (issues.extra.length === 0) return undefined;
    return t(($) => $.content.placeholdersExtra, { tokens: issues.extra.join(", "), language });
  };
}

function marked(set: ReadonlySet<string>, locale: string, on: boolean): ReadonlySet<string> {
  if (set.has(locale) === on) return set;
  const next = new Set(set);
  if (on) next.add(locale);
  else next.delete(locale);
  return next;
}

function MachineButton({
  ready,
  busy,
  language,
  onTranslate,
}: {
  readonly ready: boolean;
  readonly busy: boolean;
  readonly language: string;
  readonly onTranslate: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-xs"
      disabled={!ready || busy}
      aria-busy={busy || undefined}
      onClick={onTranslate}
    >
      <HugeiconsIcon icon={TranslateIcon} strokeWidth={1.5} />
      {t(($) => $.content.translate, { language })}
    </Button>
  );
  if (ready) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{button}</TooltipTrigger>
      <TooltipContent>{t(($) => $.content.translateOff)}</TooltipContent>
    </Tooltip>
  );
}

function startLocale(locales: readonly string[], preferred: string): string {
  return locales.includes(preferred) ? preferred : (locales[0] ?? preferred);
}

function LocaleText({
  id,
  locale,
  long,
  value,
  compact,
  invalid,
  describedBy,
  label,
  readOnly = false,
  onChange,
  onBlur,
  onKeyDown,
}: {
  readonly id?: string;
  readonly locale: string;
  readonly long: boolean;
  readonly value: string;
  readonly compact: boolean;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly label?: string;
  readonly readOnly?: boolean;
  readonly onChange?: (value: string) => void;
  readonly onBlur?: () => void;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}): ReactElement {
  const common = {
    id,
    lang: locale,
    dir: direction(locale),
    value,
    readOnly,
    "aria-label": label,
    "aria-invalid": invalid,
    "aria-describedby": describedBy,
    onBlur,
    onKeyDown,
  };
  if (long) {
    return (
      <Textarea
        {...common}
        rows={4}
        onChange={(event) => onChange?.(event.target.value)}
        className={cn(FIELD_SURFACE, readOnly && "bg-fill-subtle text-text-secondary")}
      />
    );
  }
  return (
    <Shell compact={compact}>
      <input
        {...common}
        type="text"
        autoComplete="off"
        onChange={(event) => onChange?.(event.target.value)}
        className={cn(BARE, readOnly && "text-text-secondary")}
      />
    </Shell>
  );
}

function useMachine(
  props: FieldInputProps,
  source: string,
  onText: (locale: string, text: string) => void,
): { readonly busy: boolean; readonly machine: (to: string, text: string) => Promise<void> } {
  const { name } = useContentLocale();
  const { translate } = useSettings();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | undefined>(undefined);
  const notify = useNotify();
  const machine = async (to: string, sourceText: string) => {
    if (translate === undefined) return;
    pending.current?.abort();
    const abort = new AbortController();
    pending.current = abort;
    setBusy(true);
    try {
      const text = await translate({
        text: sourceText,
        from: source,
        to,
        field: props.field.name,
        ...(props.resource === undefined ? {} : { resource: props.resource }),
        signal: abort.signal,
      });
      if (!abort.signal.aborted) onText(to, text);
    } catch {
      if (!abort.signal.aborted)
        notify.error(($) => $.content.translateFailed, { language: name(to) });
    } finally {
      if (pending.current === abort) setBusy(false);
    }
  };
  return { busy, machine };
}

interface LocaleActionsProps {
  readonly source: string;
  readonly sourceText: string;
  readonly active: string;
  readonly activeText: string;
  readonly many: boolean;
  readonly paired: boolean;
  readonly busy: boolean;
  readonly onPair: (paired: boolean) => void;
  readonly onTranslate: () => void;
  readonly onCopy: () => void;
}

function LocaleActions({
  source,
  sourceText,
  active,
  activeText,
  many,
  paired,
  busy,
  onPair,
  onTranslate,
  onCopy,
}: LocaleActionsProps): ReactElement {
  const { t } = useTranslation();
  const { name } = useContentLocale();
  const { translate } = useSettings();
  return (
    <span className="ms-auto flex items-center gap-1">
      {active !== source && sourceText !== "" ? (
        <MachineButton
          ready={translate !== undefined}
          busy={busy}
          language={name(source)}
          onTranslate={onTranslate}
        />
      ) : null}
      {active !== source && activeText === "" && sourceText !== "" ? (
        <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={onCopy}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.5} />
          {t(($) => $.content.copyFrom, { language: name(source) })}
        </Button>
      ) : null}
      {many ? (
        <Toggle
          size="sm"
          pressed={paired}
          onPressedChange={onPair}
          className="h-7 min-w-7 gap-1 px-2 text-xs text-text-secondary transition-colors duration-instant hover:text-text-strong aria-pressed:text-text-strong"
        >
          <HugeiconsIcon icon={LayoutTwoColumnIcon} strokeWidth={1.5} className="size-3.5" />
          {t(($) => $.content.sideBySide)}
        </Toggle>
      ) : null}
    </span>
  );
}

interface NoteInput {
  readonly source: string;
  readonly active: string;
  readonly sourceText: string;
  readonly activeText: string;
  readonly marks: { readonly outdated: ReadonlySet<string>; readonly review: ReadonlySet<string> };
}

function useLocaleNote(): (input: NoteInput) => string | undefined {
  const { t } = useTranslation();
  const { name } = useContentLocale();
  const placeholderText = usePlaceholderText();
  return ({ source, active, sourceText, activeText, marks }) => {
    const placeholderNote =
      active === source || activeText === ""
        ? undefined
        : placeholderText(placeholderIssues(sourceText, activeText), source);
    return (
      placeholderNote ??
      (marks.review.has(active)
        ? t(($) => $.content.reviewNote)
        : marks.outdated.has(active)
          ? t(($) => $.content.outdatedNote, { language: name(source) })
          : undefined)
    );
  };
}

function joinIds(ids: readonly (string | undefined)[]): string | undefined {
  return ids.filter((part) => part !== undefined).join(" ") || undefined;
}

export function TranslationInput(props: FieldInputProps): ReactElement {
  const { t } = useTranslation();
  const { locale: contentLocale, name } = useContentLocale();
  const localeNote = useLocaleNote();
  const { field, compact } = props;
  const locales = field.locales ?? [];
  const source = locales[0] ?? contentLocale;
  const [chosen, setChosen] = useState(() => startLocale(locales, contentLocale));
  const [paired, setPaired] = useState(false);
  const [review, setReview] = useState<ReadonlySet<string>>(() => new Set());
  const values = translationsOf(props.value, source);
  const active = paired && chosen === source ? (locales[1] ?? source) : chosen;
  const long = field.items?.type === "text";
  const issues = props.issues ?? {};
  const invalid = new Set(locales.filter((locale) => issues[locale] !== undefined));
  const issue = issues[active];
  const errorId = `${props.id}-locale-error`;
  const marks = {
    outdated: outdatedLocales(field, translationsOf(props.initial, source), values),
    review,
  };
  const progress = localeProgress(field, values, marks);
  const write = (locale: string, text: string, machine = false) => {
    props.onChange({ ...values, [locale]: text });
    setReview((current) => marked(current, locale, machine));
  };
  const step = (offset: number) => {
    const index = locales.indexOf(active);
    const next = locales[(index + offset + locales.length) % locales.length];
    if (next !== undefined) setChosen(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!event.altKey || (event.key !== NEXT_KEY && event.key !== PREVIOUS_KEY)) return;
    event.preventDefault();
    step(event.key === NEXT_KEY ? 1 : -1);
  };
  const sourceText = textOf(values, source);
  const { busy, machine } = useMachine(props, source, (to, text) => write(to, text, true));
  if (props.inline === true) {
    const locale = props.locale ?? startLocale(locales, contentLocale);
    return (
      <LocaleText
        id={props.id}
        locale={locale}
        long={false}
        value={textOf(values, locale)}
        compact
        invalid={props.invalid}
        describedBy={props.describedBy}
        onChange={(text) => write(locale, text)}
        onBlur={props.onBlur}
      />
    );
  }
  const note =
    issue === undefined
      ? localeNote({ source, active, sourceText, activeText: textOf(values, active), marks })
      : undefined;
  const noteId = `${props.id}-locale-note`;
  const describedBy = joinIds([
    props.describedBy,
    issue === undefined ? undefined : errorId,
    note === undefined ? undefined : noteId,
  ]);
  const target = (
    <LocaleText
      id={props.id}
      locale={active}
      long={long}
      value={textOf(values, active)}
      compact={compact}
      invalid={props.invalid && (issue !== undefined || invalid.size === 0)}
      describedBy={describedBy}
      onChange={(text) => write(active, text)}
      onBlur={props.onBlur}
      onKeyDown={onKeyDown}
    />
  );
  return (
    <div data-slot="translation-input" className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <LocaleChips
          field={field}
          value={values}
          active={active}
          invalid={invalid}
          marks={marks}
          onPick={setChosen}
        />
        <span className="text-xs text-text-tertiary tabular-nums">
          {t(($) => $.content.count, { filled: progress.filled, total: progress.total })}
        </span>
        <LocaleActions
          source={source}
          sourceText={sourceText}
          active={active}
          activeText={textOf(values, active)}
          many={locales.length > 1}
          paired={paired}
          busy={busy}
          onPair={setPaired}
          onTranslate={() => void machine(active, sourceText)}
          onCopy={() => write(active, sourceText)}
        />
      </div>
      {paired && active !== source ? (
        <div className="grid min-w-0 gap-1.5 @min-[34rem]:grid-cols-2">
          <LocaleText
            locale={source}
            long={long}
            value={sourceText}
            compact={compact}
            invalid={false}
            readOnly
            label={t(($) => $.content.sourceInput, {
              field: props.label ?? field.label,
              language: name(source),
            })}
          />
          {target}
        </div>
      ) : (
        target
      )}
      {note === undefined ? null : (
        <p id={noteId} className="text-xs text-warning-foreground">
          {note}
        </p>
      )}
      {issue === undefined ? null : (
        <p
          id={errorId}
          className="text-xs text-destructive-foreground transition-[opacity,translate] duration-fast starting:-translate-y-1 starting:opacity-0 motion-reduce:starting:translate-y-0"
        >
          {issue}
        </p>
      )}
    </div>
  );
}
