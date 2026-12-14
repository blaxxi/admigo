import type {
  ActionBehavior,
  ActionConfirm,
  ActionDef,
  ActionPlacement,
  ActionVariant,
  BulkSettings,
  DocumentDef,
  FieldDef,
  GlobalSearchSettings,
  OperationDef,
  OperationValidation,
  ResourceDef,
  ResourceListing,
  ResourceWrites,
  Rule,
  SavedView,
  ValidationSettings,
} from "../model/index.js";

type DataSourceKind = "openapi" | "rest" | (string & {});

export interface DataSource {
  readonly kind: DataSourceKind;
  readonly baseUrl: string;
  readonly specUrl?: string;
}

export interface GeneratedConfig {
  readonly version: 1;
  readonly dataSource: DataSource;
  readonly resources: readonly ResourceDef[];
  readonly operations: readonly OperationDef[];
  readonly documents?: readonly DocumentDef[];
}

export type DocumentOverride = Partial<Omit<DocumentDef, "name">>;

export interface ActionPlacementOverride {
  readonly resource: string;
  readonly placement?: readonly ActionPlacement[];
  readonly input?: ActionBehavior["input"];
  readonly variants?: readonly ActionVariant[];
}

export interface OperationOverride extends ActionBehavior {
  readonly label?: string;
  readonly refetchAfter?: OperationDef["refetchAfter"];
  readonly resource?: string;
  readonly scope?: OperationDef["scope"];
  readonly hidden?: boolean;
  readonly placement?: readonly ActionPlacement[];
  readonly destructive?: boolean;
  readonly confirm?: ActionConfirm;
  readonly visibleWhen?: Rule;
  readonly successMessage?: string | false;
  readonly successLink?: ActionDef["successLink"];
  readonly menu?: string;
  readonly menuHeading?: string;
  readonly validation?: OperationValidation;
  readonly fields?: Readonly<Record<string, FieldOverride>>;
  readonly variants?: readonly ActionVariant[];
  readonly placements?: readonly ActionPlacementOverride[];
  readonly errors?: OperationDef["errors"];
  readonly acknowledge?: string | NonNullable<OperationDef["acknowledge"]>;
  readonly form?: {
    readonly order?: readonly string[];
    readonly submitWhen?: OperationDef["submitWhen"];
    readonly dirtyHint?: string;
    readonly errorSummary?: OperationDef["errorSummary"];
    readonly width?: OperationDef["formWidth"];
    readonly sections?: OperationDef["sections"];
  };
}

export interface RelationOverride {
  readonly label?: string;
  readonly hidden?: boolean;
  readonly columns?: readonly string[];
  readonly showEmpty?: boolean;
  readonly filters?: boolean;
  readonly search?: boolean;
  readonly inline?: boolean;
  readonly pageSize?: number;
  readonly moreLabel?: string;
  readonly summary?: string;
  readonly empty?: ResourceDef["empty"];
  readonly param?: string;
  readonly url?: ResourceDef["url"];
}

export type FieldOverride = Partial<Omit<FieldDef, "name" | "relation">> & {
  readonly relation?: FieldDef["relation"] | null;
};

export interface ResourceOverride {
  readonly label?: string;
  readonly kind?: ResourceDef["kind"];
  readonly role?: ResourceDef["role"];
  readonly parent?: ResourceDef["parent"];
  readonly access?: ResourceDef["access"];
  readonly idField?: string;
  readonly titleField?: string;
  readonly imageField?: string;
  readonly links?: ResourceDef["links"];
  readonly description?: string;
  readonly empty?: ResourceDef["empty"];
  readonly noun?: ResourceDef["noun"];
  readonly url?: ResourceDef["url"];
  readonly search?: boolean;
  readonly fields?: Readonly<Record<string, FieldOverride>>;
  readonly hiddenFields?: readonly string[];
  readonly listing?: ResourceListing & { readonly unset?: readonly (keyof ResourceListing)[] };
  readonly relations?: Readonly<Record<string, RelationOverride>>;
  readonly operations?: Partial<ResourceDef["operations"]>;
  readonly bulk?: BulkSettings;
  readonly globalSearch?: GlobalSearchSettings;
  readonly views?: readonly SavedView[];
  readonly validation?: ValidationSettings;
  readonly writes?: ResourceWrites;
  readonly confirmDelete?: ResourceDef["confirmDelete"];
  readonly refresh?: ResourceDef["refresh"];
  readonly reorder?: ResourceDef["reorder"];
}

export interface DataSourceOverride {
  readonly kind?: DataSourceKind;
  readonly specUrl?: string;
  readonly baseUrl?: string;
}

export type ManualResource = Omit<ResourceDef, "name" | "origin"> & {
  readonly hiddenFields?: readonly string[];
};

export interface ConfigOverrides {
  readonly dataSource?: DataSourceOverride;
  readonly resources?: Readonly<Record<string, ResourceOverride | ManualResource>>;
  readonly operations?: Readonly<Record<string, OperationOverride>>;
  readonly documents?: Readonly<Record<string, DocumentOverride>>;
  readonly exclude?: readonly string[];
  readonly order?: readonly string[];
}

export interface ResolvedConfig<
  N extends string = string,
  O extends string = string,
> extends GeneratedConfig {
  readonly resources: readonly (ResourceDef & { readonly name: N })[];
  readonly operations: readonly (OperationDef & { readonly id: O })[];
  readonly actions: readonly ActionDef[];
  readonly documents: readonly DocumentDef[];
}

export const CONFIG_ISSUE_CODES = [
  "settings.unknownResource",
  "rule.unknownField",
  "rule.invalidValue",
  "rule.tooDeep",
  "options.unknownResource",
  "action.unknownResource",
  "action.unknownOperation",
  "options.unknownField",
  "options.unknownOperation",
  "options.unknownParam",
  "options.unknownDependency",
  "field.invalidPattern",
  "field.reservedName",
  "field.invalidMetadata",
  "field.crowdedSecondary",
  "link.unknownTarget",
  "template.unknownFilter",
  "live.invalidDebounce",
  "computeOn.unknownOperation",
  "computeOn.selfDependency",
  "computeOn.unknownDependency",
  "computeOn.unknownTarget",
  "computeOn.readOnlyTarget",
  "reactive.cycle",
  "validation.unknownOperation",
  "validation.unsupported",
  "validation.multiplePathParams",
  "check.unknownOperation",
  "check.multiplePathParams",
  "check.unknownDependency",
  "check.selfDependency",
  "globalSearch.unknownField",
  "globalSearch.unsupported",
  "bulk.invalidOperation",
  "writes.unknownOperation",
  "writes.unknownField",
  "view.resourceMismatch",
  "view.unknownFilterField",
  "view.unknownFilterOperator",
  "view.invalidFilterValue",
  "view.unknownSortField",
  "view.unsortableSortField",
  "view.unsupportedFilterOperator",
  "view.unknownColumn",
  "view.duplicateDefault",
  "view.duplicateId",
  "override.unknownResource",
  "override.unknownField",
  "override.unknownRelation",
  "override.hiddenInUse",
  "override.unknownOperation",
  "override.duplicateResource",
  "resource.unknownField",
  "resource.codeTitle",
  "adapter.configuration",
  "resource.noFields",
] as const;

export type ConfigIssueCode = (typeof CONFIG_ISSUE_CODES)[number];

export interface ConfigIssue {
  readonly code: ConfigIssueCode;
  readonly resource: string;
  readonly field: string;
  readonly path: string;
  readonly message: string;
  readonly severity?: "warning";
}
