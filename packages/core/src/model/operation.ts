import type { ActionConfirm, ActionInputSource } from "./action.js";
import type { FieldDef } from "./resource.js";
import type { Rule } from "./rule.js";
import type { OperationValidation } from "./validation.js";

export type SubmitWhen = "valid" | "changed" | { readonly when: Rule };

export interface OperationFormSection {
  readonly title?: string;
  readonly description?: string;
  readonly fields: readonly (string | readonly string[])[];
}

export type ParamStyle = "form" | "spaceDelimited" | "pipeDelimited" | "deepObject";

export interface OperationParam {
  readonly name: string;
  readonly in: "path" | "query" | "header";
  readonly required: boolean;
  readonly style?: ParamStyle;
  readonly explode?: boolean;
  readonly key?: string;
  readonly field: FieldDef;
}

export type OperationErrorCopy =
  | string
  | {
      readonly message: string;
      readonly reload?: boolean;
      readonly reloadLabel?: string;
      readonly success?: boolean;
      readonly field?: string;
    };

export interface OperationDef {
  readonly id: string;
  readonly method: "get" | "post" | "put" | "patch" | "delete";
  readonly path: string;
  readonly label: string;
  readonly summary?: string;
  readonly tags: readonly string[];
  readonly params: readonly OperationParam[];
  readonly body?: {
    readonly contentTypes: readonly string[];
    readonly fields: readonly FieldDef[];
    readonly fieldsByContentType: Readonly<Record<string, readonly FieldDef[]>>;
    readonly required: boolean;
  };
  readonly resource?: string;
  readonly scope: "collection" | "member" | "other";
  readonly crud?: "list" | "get" | "create" | "update" | "delete";
  readonly caution?: "destructive" | "confirm";
  readonly validation?: OperationValidation;
  readonly download?: true;
  readonly errors?: Readonly<Record<string, OperationErrorCopy>>;
  readonly input?: Readonly<Record<string, ActionInputSource>>;
  readonly submitWhen?: SubmitWhen;
  readonly dirtyHint?: string;
  readonly errorSummary?: "submit" | "server";
  readonly formWidth?: "sm" | "md" | "lg";
  readonly sections?: readonly OperationFormSection[];
  readonly confirm?: ActionConfirm;
  readonly acknowledge?: { readonly label: string; readonly resetOn?: readonly string[] };
  readonly refetchAfter?: readonly number[];
}
