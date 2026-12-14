import type { FieldDef, Query } from "@admigo/core";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { isPhone, vocabularyOf, dateFacing } from "@/entities/resource";
import { PickSources } from "./pick-sources";
import { useFieldKind, useKindFormat } from "@/shared/config";
import type { EditedValue } from "@/shared/config";
import { Checkbox, Switch, Textarea } from "@/shared/ui/shadcn";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { DateField } from "@/shared/ui/date";
import { JsonView } from "@/shared/ui/rich";
import { dateBounds } from "../model/date-ranges";
import { isMultiline } from "../model/form-sections";
import { Shell } from "./field-shell";
import { StagedUpload } from "./staged-upload";
import { OptionChecklist } from "./option-checklist";
import { TranslationInput } from "./translation-input";
import { LinesInput, TextInput } from "./text-input";
import { IdOrValueList, RelationInput } from "./relation-input";
import { PhoneInput } from "./phone-input";
import { EnumInput, LocaleInput, SourceInput, TimeZoneInput, TriStateInput } from "./choice-input";
import { UnionInput } from "./union-input";
import { FileInput } from "./file-input";
import { placeholderOf } from "../model/input-values";
import { AmountInput } from "./money-input";

export interface FieldInputProps {
  readonly id: string;
  readonly field: FieldDef;
  readonly value: unknown;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly compact: boolean;
  readonly inline?: boolean;
  readonly status?: ReactNode;
  readonly label?: string;
  readonly icon?: boolean;
  readonly issues?: Readonly<Record<string, string>>;
  readonly choice?: "auto" | "select";
  readonly markOf?: (value: string) => ReactNode;
  readonly enumLabel: (value: string | number | boolean) => string;
  readonly values?: Readonly<Record<string, unknown>>;
  readonly initial?: unknown;
  readonly recordId?: string | number | undefined;
  readonly locale?: string;
  readonly resource?: string;
  readonly filters?: Query["filters"];
  readonly onChange: (value: unknown) => void;
  readonly onPick?: (value: unknown) => void;
  readonly onBlur: () => void;
}

function ListField(props: FieldInputProps): ReactElement {
  if (props.field.format === "lines") return <LinesInput {...props} />;
  const sources = props.field.pick;
  if (sources === undefined || sources.length === 0) return <IdOrValueList {...props} />;
  return (
    <div data-slot="picked-list" className="flex flex-col gap-1.5">
      <IdOrValueList {...props} />
      <PickSources sources={sources} value={props.value} onChange={props.onChange} />
    </div>
  );
}

const NO_VALUES: Readonly<Record<string, unknown>> = {};

function KindInput({
  Input,
  props,
}: {
  readonly Input: ComponentType<EditedValue>;
  readonly props: FieldInputProps;
}): ReactElement {
  const { field } = props;
  const format = useKindFormat(props.resource);
  return (
    <ErrorBoundary fallback={<TextInput {...props} />} resetKeys={[field.name]}>
      <Input
        id={props.id}
        value={props.value}
        field={field}
        label={props.label ?? field.label}
        options={(field.enumValues ?? []).map((value) => ({
          value: String(value),
          label: props.enumLabel(value),
        }))}
        invalid={props.invalid}
        describedBy={props.describedBy}
        compact={props.compact}
        inline={props.inline === true}
        format={format}
        values={props.values ?? NO_VALUES}
        onChange={props.onChange}
        onBlur={props.onBlur}
      />
    </ErrorBoundary>
  );
}

export function FieldInput(props: FieldInputProps): ReactElement {
  const { field, value, invalid, describedBy, onChange, onBlur, id, compact, status } = props;
  const kind = useFieldKind(field, props.resource);
  if (kind?.Input !== undefined) return <KindInput Input={kind.Input} props={props} />;
  if (isPhone(field)) return <PhoneInput {...props} />;
  const vocabulary = vocabularyOf(field);
  if (vocabulary === "timeZone") return <TimeZoneInput props={props} />;
  if (vocabulary === "locale") return <LocaleInput props={props} />;
  if (field.options !== undefined)
    return field.type === "list" ? <OptionChecklist {...props} /> : <SourceInput {...props} />;
  if (field.union !== undefined) return <UnionInput {...props} />;
  if (field.upload !== undefined)
    return (
      <StagedUpload
        id={id}
        field={field}
        label={props.label ?? field.label}
        value={value}
        invalid={invalid}
        describedBy={describedBy}
        onChange={onChange}
        onBlur={onBlur}
      />
    );
  switch (field.type) {
    case "file":
    case "image":
      return <FileInput {...props} />;
    case "list":
      return <ListField {...props} />;
    case "relation":
      return <RelationInput {...props} />;
    case "translatable":
      return <TranslationInput {...props} />;
    case "enum":
      return <EnumInput {...props} />;
    case "boolean":
      if (field.control === "checkbox")
        return (
          <Checkbox
            id={id}
            checked={value === true}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onCheckedChange={(checked) => onChange(checked)}
            onBlur={onBlur}
          />
        );
      if (field.nullable && !field.required) return <TriStateInput {...props} />;
      return (
        <Switch
          id={id}
          checked={value === true}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onCheckedChange={(checked) => onChange(checked)}
          onBlur={onBlur}
        />
      );
    case "text":
    case "string":
      if (!isMultiline(field)) return <TextInput {...props} />;
      return (
        <Textarea
          id={id}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onBlur={onBlur}
          rows={4}
          placeholder={placeholderOf(field, field.emptyText)}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
          className={FIELD_SURFACE}
        />
      );
    case "number":
    case "integer":
    case "money":
      return <AmountInput {...props} />;
    case "date":
    case "datetime":
      return (
        <Shell compact={compact} status={status}>
          <DateField
            id={id}
            kind={field.type}
            facing={dateFacing(field)}
            value={value}
            {...dateBounds(field)}
            invalid={invalid}
            describedBy={describedBy}
            defaultOpen={props.inline === true && field.type === "date"}
            pattern={field.datePattern}
            onChange={onChange}
            onPick={props.onPick}
            onBlur={onBlur}
          />
        </Shell>
      );
    case "json":
      return (
        <JsonView
          id={id}
          value={value}
          label={props.label ?? field.label}
          invalid={invalid}
          describedBy={describedBy}
          onChange={onChange}
          onBlur={onBlur}
        />
      );
    default:
      return <TextInput {...props} />;
  }
}
