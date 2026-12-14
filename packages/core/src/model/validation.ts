export type LiveTrigger = "change" | "blur" | { readonly debounceMs: number };

export type ValidationMode = "client" | "server" | "both";

export type RuleFormat = "jsonSchema" | "fields";

export type RuleSource =
  | {
      readonly kind: "operation";
      readonly operationId: string;
      readonly format: RuleFormat;
      readonly path?: string;
    }
  | { readonly kind: "record"; readonly path: string; readonly format: RuleFormat };

export type ServerValidation = "request" | "none" | { readonly operationId: string };

export interface FormValidationSettings {
  readonly mode?: ValidationMode;
}

export interface ValidationSettings {
  readonly mode?: ValidationMode;
  readonly live?: LiveTrigger;
  readonly server?: ServerValidation;
  readonly rules?: RuleSource;
  readonly create?: FormValidationSettings;
  readonly update?: FormValidationSettings;
}

export interface OperationValidation {
  readonly mode?: ValidationMode;
  readonly server?: "none" | { readonly operationId: string };
  readonly rules?: RuleSource;
}

export interface FieldCheck {
  readonly operationId: string;
  readonly param?: string;
  readonly idParam?: string;
  readonly dependsOn?: readonly string[];
}
