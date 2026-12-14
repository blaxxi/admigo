import type { FieldDef, Id, OperationDef, Query } from "@admigo/core";
import type { ReactNode } from "react";

type Row = Readonly<Record<string, unknown>>;

export interface FieldChange {
  readonly field: FieldDef;
  readonly label: string;
  readonly before: unknown;
  readonly after: unknown;
}

export interface AfterSave {
  readonly to?: "record" | "list" | (string & {});
  readonly path?: string | ((record: Row) => string | undefined);
  readonly id?: (record: Row) => Id | null | undefined;
  readonly filters?: (record: Row) => Query["filters"];
}

export type FormValues = Readonly<Record<string, unknown>>;

export type FormPreview =
  | { readonly title?: string; readonly render: (values: FormValues) => ReactNode }
  | {
      readonly title?: string;
      readonly resource: string;
      readonly filters: (values: FormValues) => Query["filters"] | undefined;
      readonly limit?: number;
    };

export interface FormNotice {
  readonly when: NonNullable<FieldDef["visibleWhen"]>;
  readonly title: string;
  readonly body?: string;
  readonly tone?: "info" | "warning" | "destructive";
  readonly blocksSubmit?: boolean;
}

export interface FormStepCopy {
  readonly title?: string;
  readonly description?: string;
  readonly submit?: string;
  readonly submitting?: string;
  readonly uploading?: string;
  readonly done?: string;
}

export interface FormCopy {
  readonly create?: FormStepCopy & { readonly label?: string };
  readonly edit?: FormStepCopy;
  readonly invalid?: string;
}

export interface CreateFormContext {
  readonly filters: Query["filters"];
  readonly values: FormValues;
  readonly close: () => void;
}

export interface CreateFormSlot {
  readonly render: (context: CreateFormContext) => ReactNode;
}

export interface FormSettings {
  readonly copy?: FormCopy;
  readonly preview?: FormPreview;
  readonly aside?: (context: {
    readonly values: FormValues;
    readonly record: Readonly<Record<string, unknown>> | undefined;
  }) => ReactNode;
  readonly notices?: readonly FormNotice[];
  readonly autosave?: boolean;
  readonly describeChange?: (changes: readonly FieldChange[]) => string;
  readonly afterSave?: AfterSave;
  readonly create?: "dialog" | "page" | CreateFormSlot;
  readonly edit?: "dialog" | "page";
  readonly open?: "record" | "edit";
  readonly prefill?: readonly string[];
  readonly sections?: OperationDef["sections"];
  readonly layout?: "sections" | "steps";
  readonly optionalMark?: boolean;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly oneOf?: readonly {
    readonly label: string;
    readonly control?: "select" | "segmented" | "radio";
    readonly options: readonly { readonly label: string; readonly fields: readonly string[] }[];
  }[];
}

export interface PickDisplay {
  readonly option?: (row: unknown) => ReactNode;
}

export type PickSettings = Readonly<Record<string, PickDisplay>>;

export interface DocumentSetting {
  readonly poll?: number | false;
}

export type DocumentSettings = Readonly<Record<string, DocumentSetting>>;
