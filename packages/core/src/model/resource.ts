import type { BulkSettings } from "./bulk.js";
import type { FilterOp, FilterPeriod } from "./query.js";
import type { GlobalSearchSettings } from "./search.js";
import type { OptionSource, PickSource } from "./options.js";
import type { Rule } from "./rule.js";
import type { EmptyCopy } from "./empty.js";
import type { SavedView } from "./view.js";
import type { FieldCheck, LiveTrigger, ValidationSettings } from "./validation.js";

export type FieldType =
  | "string"
  | "text"
  | "number"
  | "integer"
  | "boolean"
  | "date"
  | "datetime"
  | "email"
  | "url"
  | "enum"
  | "json"
  | "object"
  | "list"
  | "translatable"
  | "relation"
  | "file"
  | "image"
  | "money";

export type EnumValue = string | number | boolean;

export type FieldSurface = "list" | "record" | "create" | "update" | "filter";

export interface FieldConstraints {
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
  readonly multipleOf?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly uniqueItems?: boolean;
  readonly formatMinimum?: string;
  readonly formatMaximum?: string;
}

export interface UnionVariant {
  readonly value?: string;
  readonly label: string;
  readonly fields: readonly FieldDef[];
}

export interface UnionDef {
  readonly discriminator?: string;
  readonly variants: readonly UnionVariant[];
  readonly variantsFrom?: {
    readonly operationId: string;
    readonly path?: string;
    readonly value?: string;
    readonly label?: string;
    readonly fields?: string;
  };
}

export type DeriveRule =
  | { readonly template: string }
  | { readonly count: string; readonly where?: Rule }
  | { readonly find: string; readonly where?: Rule; readonly value: string }
  | { readonly flags: Readonly<Record<string, string>> }
  | {
      readonly lookup: {
        readonly ids: string;
        readonly from: string;
        readonly key: string;
        readonly label: string;
      };
    }
  | {
      readonly cases: readonly { readonly when: Rule; readonly value: string }[];
      readonly otherwise?: string;
    };

export type FieldTone = "positive" | "negative" | "warning" | "muted" | "strong";

export interface ToneRule {
  readonly when: Rule;
  readonly tone: FieldTone;
}

export interface ComputeOn {
  readonly operationId: string;
  readonly dependsOn: readonly string[];
  readonly sets: readonly string[];
}

export type Roles = readonly string[];

export interface FieldAccess {
  readonly read?: Roles;
  readonly update?: Roles;
}

export interface ResourceAccess {
  readonly read?: Roles;
  readonly create?: Roles;
  readonly update?: Roles;
  readonly delete?: Roles;
  readonly actions?: Readonly<Record<string, Roles>>;
}

export type Secondary = string | readonly string[];

export interface SurfaceChoices {
  readonly label?: string;
  readonly enumLabels?: Readonly<Record<string, string>>;
}

export interface FieldSurfaces {
  readonly list?: SurfaceChoices & { readonly secondary?: Secondary };
  readonly record?: Pick<
    FieldDef,
    | "format"
    | "unit"
    | "fractionDigits"
    | "durationStyle"
    | "durationSpaced"
    | "dateStyle"
    | "timeStyle"
    | "datePattern"
  > & { readonly label?: string; readonly secondary?: Secondary; readonly summary?: string };
  readonly filter?: SurfaceChoices & {
    readonly picker?: PickerCopy;
    readonly options?: OptionSource;
  };
  readonly form?: SurfaceChoices & { readonly description?: string };
}

export interface PickerCopy {
  readonly label?: string;
  readonly labelWhen?: readonly { readonly when: Rule; readonly suffix: string }[];
  readonly empty?: EmptyCopy;
  readonly create?: boolean;
  readonly unavailable?: {
    readonly text?: string;
    readonly remove?: string;
    readonly from?: {
      readonly path: string;
      readonly valueField?: string;
      readonly labelField?: string;
    };
  };
}

export interface LinkRoute {
  readonly resource: string;
  readonly id?: string;
  readonly tab?: string;
  readonly filters?: Readonly<Record<string, string>>;
}

export interface FieldLink {
  readonly href?: string;
  readonly to?: LinkRoute;
  readonly label?: string;
  readonly when?: Rule;
}

export interface FieldDef {
  readonly name: string;
  readonly type: FieldType;
  readonly format?: string;
  readonly unit?: string;
  readonly unitField?: string;
  readonly totalField?: string;
  readonly progressLabel?: string;
  readonly fractionDigits?: number;
  readonly durationStyle?: "precise";
  readonly durationSpaced?: true;
  readonly dateStyle?: "medium";
  readonly timeStyle?: "seconds";
  readonly datePattern?: string;
  readonly control?: "select" | "segmented" | "radio" | "checkbox";
  readonly label: string;
  readonly nullable: boolean;
  readonly nullableIn?: readonly ("create" | "update")[];
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly enumValues?: readonly EnumValue[];
  readonly enumLabels?: Readonly<Record<string, string>>;
  readonly enumDescriptions?: Readonly<Record<string, string>>;
  readonly surfaces?: FieldSurfaces;
  readonly picker?: PickerCopy;
  readonly lifecycle?: {
    readonly transitions: Readonly<Record<string, readonly string[]>>;
    readonly allowedFrom?: string;
    readonly confirm?: string;
    readonly actions?: Readonly<Record<string, string>>;
    readonly steps?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  };
  readonly constraints?: FieldConstraints;
  readonly default?: unknown;
  readonly defaultIn?: readonly ("create" | "update")[];
  readonly fixed?: unknown;
  readonly file?: { readonly accept?: readonly string[]; readonly maxBytes?: number };
  readonly initial?: {
    readonly from?: readonly string[];
    readonly by?: string;
    readonly templates?: Readonly<Record<string, unknown>>;
  };
  readonly writeOnly?: boolean;
  readonly description?: string;
  readonly emptyText?: string;
  readonly emptyValues?: readonly (string | number)[];
  readonly emptyHint?: string;
  readonly placeholder?: string | false;
  readonly fields?: readonly FieldDef[];
  readonly items?: FieldDef;
  readonly locales?: readonly string[];
  readonly requiredLocales?: readonly string[];
  readonly money?: {
    readonly scale: "minor" | "decimal";
    readonly exponent?: number;
    readonly encoding?: "number" | "string";
    readonly sign?: "auto" | "always";
    readonly currency?: string;
    readonly currencyField?: string;
    readonly fractionDigits?: number;
    readonly zero?: string;
  };
  readonly visibleWhen?: Rule;
  readonly removableWhen?: Rule;
  readonly disabledWhen?: Rule;
  readonly requiredWhen?: Rule;
  readonly constraintsWhen?: readonly {
    readonly when: Rule;
    readonly constraints: FieldConstraints;
  }[];
  readonly descriptionWhen?: readonly { readonly when: Rule; readonly text: string }[];
  readonly exclusiveWith?: readonly string[];
  readonly requiredTogether?: readonly string[];
  readonly maximumFrom?: string;
  readonly minimumFrom?: string;
  readonly messages?: Readonly<Record<string, string>>;
  readonly placeholderWhen?: readonly { readonly when: Rule; readonly text: string }[];
  readonly options?: OptionSource;
  readonly pick?: readonly PickSource[];
  readonly live?: LiveTrigger;
  readonly computeOn?: ComputeOn;
  readonly derive?: DeriveRule;
  readonly tones?: readonly ToneRule[];
  readonly secondary?: Secondary;
  readonly helpLink?: { readonly label: string; readonly href: string };
  readonly secondaryLayout?: "inline" | "below" | "before";
  readonly secondaryFormat?: "code";
  readonly prefix?: string;
  readonly link?: string | FieldLink;
  readonly generate?:
    | { readonly alphabet?: string; readonly length: number }
    | { readonly kind: "uuid"; readonly auto: "submission" };
  readonly editVia?: { readonly operation: string; readonly param?: string };
  readonly upload?: {
    readonly operation: string;
    readonly param?: string;
    readonly key: string;
    readonly url?: string;
    readonly groupBy?: string;
    readonly readOnlyWhen?: Rule;
  };
  readonly disabledReason?: string;
  readonly suggestFrom?: string;
  readonly defaultFrom?: string;
  readonly overriddenFrom?: string;
  readonly warningsFrom?: string;
  readonly fillFrom?: {
    readonly resource: string;
    readonly fields: Readonly<Record<string, string>>;
  };
  readonly transform?: "uppercase" | "lowercase" | "trim" | "negate";
  readonly invert?: boolean;
  readonly replace?: Readonly<Record<string, string>>;
  readonly markers?: "citations";
  readonly check?: FieldCheck;
  readonly relation?:
    | {
        readonly resource: string;
        readonly kind: "belongsTo";
        readonly embedding?: "id" | "object" | "link";
        readonly key?: string;
        readonly exclude?: "self" | "self-and-descendants";
      }
    | {
        readonly kind: "belongsTo";
        readonly polymorphic: {
          readonly location: "value" | "siblings";
          readonly typeField: string;
          readonly idField: string;
          readonly resources: Readonly<Record<string, string>>;
        };
      };
  readonly union?: UnionDef;
  readonly sortable?: boolean;
  readonly unique?: boolean;
  readonly sortKey?: string;
  readonly sensitive?: "masked";
  readonly itemOperations?: {
    readonly create?: string;
    readonly update?: string;
    readonly delete?: string;
    readonly key?: string;
    readonly confirmDelete?: boolean;
    readonly titles?: { readonly create?: string; readonly update?: string };
    readonly description?: string;
    readonly toggle?: boolean;
  };
  readonly catalog?: { readonly key: string };
  readonly filterPath?: string;
  readonly filterPresets?: readonly {
    readonly label: string;
    readonly values: readonly EnumValue[];
  }[];
  readonly sortDirection?: "asc" | "desc";
  readonly filterOps?: readonly FilterOp[];
  readonly filterParams?: Readonly<Partial<Record<FilterOp, string>>>;
  readonly filterPeriods?: readonly FilterPeriod[];
  readonly absentFrom?: readonly FieldSurface[];
  readonly access?: FieldAccess;
}

export interface RelationDef {
  readonly name: string;
  readonly label: string;
  readonly resource: string;
  readonly foreignKey: string;
  readonly kind: "hasMany" | "manyToMany";
  readonly through?: string;
  readonly operationId?: string;
  readonly param?: string;
  readonly attachOperationId?: string;
  readonly detachOperationId?: string;
  readonly pivot?: readonly FieldDef[];
  readonly columns?: readonly string[];
  readonly showEmpty?: boolean;
  readonly filters?: boolean;
  readonly search?: boolean;
  readonly inline?: boolean;
  readonly pageSize?: number;
  readonly moreLabel?: string;
  readonly summary?: string;
  readonly empty?: EmptyCopy;
  readonly url?: { readonly page?: string };
}

export type RelationSettings = Partial<
  Pick<
    RelationDef,
    | "label"
    | "columns"
    | "showEmpty"
    | "filters"
    | "search"
    | "inline"
    | "pageSize"
    | "moreLabel"
    | "summary"
    | "empty"
    | "url"
  >
>;

export type ResourceOrigin = "openapi" | "code" | "probe" | "manual";

export type ResourceKind = "records" | "report";

export type ResourceRole = "entity" | "child" | "monitor" | "stats" | "reference";

export interface ResourceParent {
  readonly resource: string;
  readonly field?: string;
  readonly key?: string;
}

export interface CreateRoute {
  readonly operation: string;
  readonly input?: Readonly<Record<string, string>>;
}

export interface TransitionRoute {
  readonly field: string;
  readonly operation: string;
  readonly input: { readonly id: string; readonly value: string };
  readonly bulk?: {
    readonly operation: string;
    readonly input: { readonly ids: string; readonly value: string; readonly from?: string };
  };
}

export interface UpdateRoute {
  readonly operation: string;
  readonly partial?: boolean;
}

export interface SortOption {
  readonly value: string;
  readonly label: string;
  readonly default?: boolean;
}

export interface ResourceListing {
  readonly tree?: { readonly children: string; readonly parent: string };
  readonly sort?: { readonly param: string; readonly directionParam?: string };
  readonly sortOptions?: readonly SortOption[];
  readonly items?: string;
  readonly total?: string;
  readonly paginated?: boolean;
  readonly pageSize?: number | "server";
  readonly maxPageSize?: number;
  readonly page?:
    | { readonly kind: "offset"; readonly pageParam: string; readonly perPageParam: string }
    | { readonly kind: "cursor"; readonly afterParam: string; readonly firstParam: string };
  readonly nextCursor?: string;
  readonly search?: string;
  readonly meta?: Readonly<Record<string, string>>;
  readonly ignored?: readonly string[];
  readonly entries?: boolean;
  readonly rank?: readonly { readonly when: Rule; readonly rank: number }[];
  readonly filterList?: {
    readonly param: string;
    readonly field: string;
    readonly values: string;
    readonly exclude?: string;
    readonly fields?: readonly string[];
  };
}

export interface ResourceWrites {
  readonly create?: CreateRoute;
  readonly update?: UpdateRoute;
  readonly transitions?: readonly TransitionRoute[];
}

export interface DeleteCopy {
  readonly label?: string;
  readonly title?: string;
  readonly body?: string;
  readonly submit?: string;
}

export interface ReorderSettings {
  readonly strategy: "move" | "positions" | "tree-rebuild";
  readonly operation: string;
  readonly param?: string;
}

export interface RefreshSettings {
  readonly every: number;
  readonly while?: Rule;
  readonly otherwise?: number;
}

export interface ResourceLink extends FieldLink {
  readonly label: string;
  readonly placement?: readonly ("record" | "row")[];
  readonly icon?: string;
  readonly variant?: "text" | "button";
}

export interface ResourceDef {
  readonly name: string;
  readonly label: string;
  readonly path: string;
  readonly idField: string;
  readonly key?: readonly string[];
  readonly titleField?: string;
  readonly imageField?: string;
  readonly links?: readonly ResourceLink[];
  readonly description?: string;
  readonly empty?: EmptyCopy;
  readonly noun?: { readonly one?: string; readonly other?: string };
  readonly url?: { readonly page?: string };
  readonly origin?: ResourceOrigin;
  readonly kind?: ResourceKind;
  readonly role?: ResourceRole;
  readonly parent?: ResourceParent;
  readonly access?: ResourceAccess;
  readonly search?: boolean;
  readonly listing?: ResourceListing;
  readonly fields: readonly FieldDef[];
  readonly hiddenPaths?: readonly string[];
  readonly hiddenRelations?: readonly string[];
  readonly hiddenOwnRelations?: readonly string[];
  readonly relations?: readonly RelationDef[];
  readonly relationSettings?: Readonly<Record<string, RelationSettings>>;
  readonly bulk?: BulkSettings;
  readonly globalSearch?: GlobalSearchSettings;
  readonly views?: readonly SavedView[];
  readonly validation?: ValidationSettings;
  readonly writes?: ResourceWrites;
  readonly confirmDelete?: DeleteCopy;
  readonly refresh?: RefreshSettings;
  readonly reorder?: ReorderSettings;
  readonly operations: {
    readonly list: boolean;
    readonly get: boolean;
    readonly create: boolean;
    readonly update: boolean;
    readonly delete: boolean;
    readonly duplicate?: boolean;
  };
}
