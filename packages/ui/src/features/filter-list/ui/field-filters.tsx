import type { FieldDef, ResourceDef } from "@admigo/core";
import { format as formatDate, isValid, parse } from "date-fns";
import { cn } from "cn";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { dateFacing, FieldIcon, SiteIcon } from "@/entities/resource";
import { statusStyle } from "@/shared/config";
import type { StatusStyles } from "@/shared/config";
import type { Formatters } from "@/shared/i18n";
import { StatusGlyph } from "@/shared/ui/identity";
import type { FilterEditorProps, FilterField } from "@/shared/ui/reui";
import { FIELD_SURFACE } from "@/shared/ui/data";
import {
  Calendar,
  DatePanel,
  DateText,
  PeriodPresets,
  preloadCalendar,
  useCalendarLocale,
} from "@/shared/ui/date";
import { WITHIN, withinPresets, withinValue } from "@/shared/lib";
import type { WithinPreset, WithinValue } from "@/shared/lib";
import type { DateFacing } from "@/shared/ui/date";

const DAY = "yyyy-MM-dd";

function dayOf(value: unknown): Date | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const day = parse(value.slice(0, DAY.length), DAY, new Date());
  return isValid(day) ? day : undefined;
}

function DateEditor({
  value,
  onValueChange,
  commit,
  field,
  facing,
}: FilterEditorProps & { readonly facing: DateFacing }): ReactElement {
  const day = typeof value === "string" && value !== "" ? value.slice(0, DAY.length) : null;
  const pick = (next: string | null) => {
    onValueChange(next ?? undefined);
    commit(next ?? undefined);
  };
  return (
    <div data-slot="filter-editor">
      <DatePanel
        kind="date"
        value={day}
        autoFocus={false}
        facing={facing}
        header={
          <div className="p-2 pb-0">
            <div className={cn(FIELD_SURFACE, "flex h-(--control-h) items-center gap-1.5 px-2")}>
              <DateText
                kind="date"
                value={day}
                label={field.label}
                autoFocus
                onChange={(next) => onValueChange(next ?? undefined)}
                onEnter={() => commit()}
              />
            </div>
          </div>
        }
        onChange={(next, picked) => {
          if (picked) pick(next);
          else onValueChange(next ?? undefined);
        }}
      />
    </div>
  );
}

const CUSTOM = "custom";

function WithinEditor({
  value,
  commit,
  field,
  presets,
}: FilterEditorProps & { readonly presets: readonly WithinPreset[] }): ReactElement {
  const { t } = useTranslation();
  const current = withinValue(value);
  const calendar = useCalendarLocale();
  useEffect(preloadCalendar, []);
  const [custom, setCustom] = useState(current !== undefined && typeof current !== "string");
  const [draft, setDraft] = useState<{ readonly from?: Date; readonly to?: Date } | undefined>(
    current === undefined || typeof current === "string"
      ? undefined
      : { from: parse(current.from, DAY, new Date()), to: parse(current.to, DAY, new Date()) },
  );
  const options = [
    ...presets.map((preset) => ({
      value: preset,
      label: t(($) => $.dashboard.period.presets[preset]),
    })),
    { value: CUSTOM, label: t(($) => $.filters.custom) },
  ];
  return (
    <div data-slot="filter-editor" className="flex w-72 flex-col gap-2 p-2">
      <PeriodPresets
        label={field.label}
        value={custom ? CUSTOM : typeof current === "string" ? current : undefined}
        options={options}
        onChange={(next) => {
          const preset = presets.find((candidate) => candidate === next);
          setCustom(preset === undefined);
          if (preset !== undefined) commit(preset);
        }}
      />
      {custom ? (
        <Calendar
          {...calendar}
          mode="range"
          numberOfMonths={1}
          selected={draft === undefined ? undefined : { from: draft.from, to: draft.to }}
          defaultMonth={draft?.from}
          className="-mx-1 p-0"
          onSelect={(range) => {
            setDraft(range);
            if (range?.from === undefined || range.to === undefined) return;
            if (range.from.getTime() === range.to.getTime() && draft?.from === undefined) return;
            commit({ from: formatDate(range.from, DAY), to: formatDate(range.to, DAY) });
          }}
        />
      ) : null}
    </div>
  );
}

type DateFilterEditor = (props: FilterEditorProps) => ReactElement;

const editors = new Map<string, DateFilterEditor>();

function dateEditor(facing: DateFacing, presets: readonly WithinPreset[]): DateFilterEditor {
  const key = `${facing}:${presets.join(",")}`;
  const known = editors.get(key);
  if (known !== undefined) return known;
  const editor: DateFilterEditor = (props) =>
    props.operator.value === WITHIN ? (
      <WithinEditor {...props} presets={presets} />
    ) : (
      <DateEditor {...props} facing={facing} />
    );
  editors.set(key, editor);
  return editor;
}

function withinText(
  value: WithinValue,
  format: Formatters,
  preset: (value: Exclude<WithinValue, object>) => string,
): string {
  if (typeof value === "string") return preset(value);
  return `${format.listDate(value.from)} – ${format.listDate(value.to)}`;
}

function Placeholder(): ReactElement {
  const { t } = useTranslation();
  return <span className="text-text-tertiary">{t(($) => $.filters.selectPlaceholder)}</span>;
}

export function withFieldPresentation(
  def: ResourceDef,
  fields: readonly FilterField[],
  statuses: StatusStyles,
  format: Formatters,
  presetLabel: (preset: Exclude<WithinValue, object>) => string,
  siteOf: (field: FieldDef, value: unknown) => string | undefined = () => undefined,
): FilterField[] {
  return fields.map((filter) => {
    const field = def.fields.find((candidate) => candidate.name === filter.id);
    if (field === undefined) return filter;
    const options = filter.options?.map((option) => {
      const style = statusStyle(statuses, def.name, field.name, option.value);
      if (style !== undefined)
        return { ...option, icon: <StatusGlyph kind={style.glyph} hue={style.hue} /> };
      const site = siteOf(field, option.value);
      return site === undefined
        ? option
        : { ...option, icon: <SiteIcon domain={site} fallback={null} /> };
    });
    const dated = field.type === "date" || field.type === "datetime";
    const renderValue = filter.renderValue;
    return {
      ...filter,
      icon: <FieldIcon field={field} resource={def.name} />,
      ...(options === undefined ? {} : { options }),
      ...(dated
        ? {
            editor: dateEditor(dateFacing(field), withinPresets(field)),
            valueText: ({
              value,
              operator,
            }: {
              readonly value: unknown;
              readonly operator: { readonly value: string };
            }) => {
              const within = operator.value === WITHIN ? withinValue(value) : undefined;
              if (within !== undefined) return withinText(within, format, presetLabel);
              const day = dayOf(value);
              return day === undefined ? "" : format.listDate(formatDate(day, DAY));
            },
          }
        : {}),
      ...(renderValue === undefined
        ? {}
        : {
            renderValue: (context: Parameters<typeof renderValue>[0]) =>
              context.values.length === 0 ? <Placeholder /> : renderValue(context),
          }),
    };
  });
}
