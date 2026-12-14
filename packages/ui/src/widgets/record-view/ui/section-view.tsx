import type { LabelSurface } from "@/shared/i18n";
import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GalleryManager } from "@/features/manage-gallery";
import {
  MessageThread,
  threadPlan,
  EmbeddedCard,
  embeddedDef,
  galleryImages,
  LocaleChips,
  TranslatedText,
  useTranslated,
  useContentLocale,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { FieldDisplay } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { idOf } from "@/shared/lib";
import { Button } from "@/shared/ui/shadcn";
import type { RecordLayout, RecordSection } from "../model/layout";
import { Section } from "./record-header";
import { CatalogSection } from "./catalog-section";
import { ListSection } from "./record-lists";
import { ItemsTable, ObjectFacts } from "./record-items";

const SURFACE: LabelSurface = "record";

type Row = Readonly<Record<string, unknown>>;

const PROSE = "max-w-[72ch] text-sm text-pretty whitespace-pre-line text-text";

export function TranslatedSection({
  title,
  field,
  value,
  clamp,
}: {
  readonly title: string;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly clamp?: FieldClamp | undefined;
}): ReactElement {
  const { locale, setLocale } = useContentLocale();
  const shown = useTranslated(field, value);
  const prose = (
    <p className={PROSE}>
      <TranslatedText field={field} value={value} />
    </p>
  );
  return (
    <Section
      title={title}
      action={<LocaleChips field={field} value={value} active={locale} onPick={setLocale} />}
    >
      {clamp === undefined ? (
        prose
      ) : (
        <Clamped clamp={clamp} text={shown?.text}>
          {prose}
        </Clamped>
      )}
    </Section>
  );
}

type FieldClamp = NonNullable<FieldDisplay["clamp"]>;

const WORD_BREAK = /\s+\S*$/;

function shorten(text: string, chars: number): string {
  const cut = text.slice(0, chars);
  return `${cut.replace(WORD_BREAK, "") || cut}…`;
}

function Clamped({
  clamp,
  text,
  children,
}: {
  readonly clamp: FieldClamp;
  readonly text: string | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const byChars = clamp.chars !== undefined && text !== undefined;
  const cut =
    byChars && clamp.chars !== undefined && text.length > clamp.chars
      ? shorten(text, clamp.chars)
      : undefined;
  const lines = byChars ? undefined : clamp.lines;
  useLayoutEffect(() => {
    const node = box.current;
    if (node === null || lines === undefined || open) return undefined;
    const measure = () => setOverflows(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [lines, open]);
  const clamped = !open && (cut !== undefined || (lines !== undefined && overflows));
  return (
    <div data-slot="clamped" className="flex min-w-0 flex-col items-start gap-1">
      <div
        ref={box}
        className={cn("min-w-0", !open && lines !== undefined && "line-clamp-(--clamp-lines)")}
        style={lines === undefined ? undefined : ({ "--clamp-lines": lines } as CSSProperties)}
      >
        {!open && cut !== undefined ? <p className={PROSE}>{cut}</p> : children}
      </div>
      {clamped || open ? (
        <Button
          variant="link"
          size="xs"
          className="h-auto px-0 text-text-secondary"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? t(($) => $.record.showLess) : (clamp.more ?? t(($) => $.record.showMore))}
        </Button>
      ) : null}
    </div>
  );
}

export function SectionView({
  def,
  layout,
  record,
  section,
  value,
  limit,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly section: RecordSection;
  readonly value: unknown;
  readonly limit: number;
}): ReactElement | null {
  const label = useLabel();
  const admin = useAdmin();
  const resource = admin.resources.find((candidate) => candidate.def === def);
  const recordId = idOf(record[def.idField]);
  if (section.field.catalog !== undefined && resource !== undefined && recordId !== undefined)
    return (
      <CatalogSection
        def={def}
        resource={resource}
        field={section.field}
        record={record}
        parentId={recordId}
      />
    );
  if (isEmptyValue(value)) return null;
  if ((section.kind === "list" || section.kind === "items") && threadPlan(section.field)) {
    return (
      <Section
        title={label.field(def, section.field, SURFACE)}
        count={Array.isArray(value) ? value.length : undefined}
      >
        <MessageThread def={def} field={section.field} value={value} />
      </Section>
    );
  }
  if (section.kind === "list") {
    return <ListSection def={def} field={section.field} value={value} limit={limit} />;
  }
  if (section.kind === "gallery") {
    return recordId === undefined || resource === undefined ? null : (
      <Section
        title={label.field(def, section.field, SURFACE)}
        count={galleryImages(section.field, value).length}
      >
        <GalleryManager
          resource={resource}
          recordId={recordId}
          field={section.field}
          value={value}
        />
      </Section>
    );
  }
  if (section.kind === "object") {
    if (!isRecord(value)) return null;
    return (
      <Section title={label.field(def, section.field, SURFACE)}>
        {embeddedDef(section.field) === undefined ? (
          <ObjectFacts def={def} field={section.field} value={value} />
        ) : (
          <EmbeddedCard field={section.field} value={value} />
        )}
      </Section>
    );
  }
  if (section.kind === "items") {
    return (
      <ItemsTable
        def={def}
        layout={layout}
        field={section.field}
        record={record}
        value={value}
        limit={limit}
      />
    );
  }
  if (section.field.type === "translatable") {
    return (
      <TranslatedSection
        title={label.field(def, section.field, SURFACE)}
        field={section.field}
        value={value}
      />
    );
  }
  return typeof value === "string" ? (
    <Section title={label.field(def, section.field, SURFACE)}>
      <p className={PROSE}>{value}</p>
    </Section>
  ) : null;
}

export function ClampedProse({
  clamp,
  text,
}: {
  readonly clamp: FieldClamp | undefined;
  readonly text: string;
}): ReactElement {
  const prose = <p className={PROSE}>{text}</p>;
  return clamp === undefined ? (
    prose
  ) : (
    <Clamped clamp={clamp} text={text}>
      {prose}
    </Clamped>
  );
}
