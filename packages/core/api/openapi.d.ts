declare const FILTER_OPS: readonly ["eq", "neq", "lt", "lte", "gt", "gte", "in", "notIn", "contains", "startsWith", "isNull", "hasAny", "hasAll", "hasNone"];
type FilterOp = (typeof FILTER_OPS)[number];
declare const FILTER_PERIODS: readonly ["today", "yesterday", "week", "7d", "30d", "90d", "month", "last_month", "year"];
type FilterPeriod = (typeof FILTER_PERIODS)[number];
interface Filter {
  readonly field: string;
  readonly op: FilterOp;
  readonly value: unknown;
}
interface Sort {
  readonly field: string;
  readonly dir: "asc" | "desc";
}
type Page = {
  readonly kind: "offset";
  readonly page: number;
  readonly perPage: number;
} | {
  readonly kind: "cursor";
  readonly first: number;
  readonly after?: string;
};
interface Query {
  readonly filters: readonly Filter[];
  readonly sort: readonly Sort[];
  readonly page: Page;
  readonly search?: string;
}
type PlainRecord = Record<string, unknown>;
interface ListResult<T extends object = PlainRecord> {
  readonly items: readonly T[];
  readonly total?: number;
  readonly nextCursor?: string;
  readonly pagination?: {
    readonly next?: Page;
    readonly prev?: Page;
    readonly last?: Page;
  };
  readonly meta?: Readonly<Record<string, unknown>>;
}
type AggregateFn = "count" | "sum" | "avg" | "min" | "max";
type TimeBucket = "day" | "week" | "month";
interface AggregateRequest {
  readonly metric: {
    readonly fn: AggregateFn;
    readonly field?: string;
  };
  readonly groupBy?: {
    readonly field: string;
    readonly bucket?: TimeBucket | "hour";
  };
  readonly filters?: readonly Filter[];
}
interface AggregateBucket {
  readonly key: string | null;
  readonly value: number;
}
interface Translation {
  readonly key: string;
  readonly params: Readonly<Record<string, string>>;
}
type Id = string | number;
type AdminErrorKind = "validation" | "unauthorized" | "forbidden" | "notFound" | "conflict" | "unsupported" | "server" | "network";
type AdminErrorDelivery = "notSent" | "sent" | "answered";
type FieldErrors = Readonly<Record<string, readonly string[]>>;
interface AdminErrorOptions {
  readonly status?: number;
  readonly fieldErrors?: FieldErrors;
  readonly formError?: string;
  readonly code?: string;
  readonly cause?: unknown;
  readonly delivery?: AdminErrorDelivery;
}
declare class AdminError extends Error {
  readonly kind: AdminErrorKind;
  readonly status?: number;
  readonly fieldErrors?: FieldErrors;
  readonly formError?: string;
  readonly code?: string;
  readonly delivery?: AdminErrorDelivery;
  constructor(kind: AdminErrorKind, message: string, opts?: AdminErrorOptions);
}
type RuleOp = "eq" | "neq" | "in" | "notIn" | "gt" | "gte" | "lt" | "lte" | "empty" | "notEmpty" | "some" | "startsWith" | "matches";
interface RuleCondition {
  readonly field: string;
  readonly op: RuleOp;
  readonly value?: unknown;
  readonly valueField?: string;
  readonly where?: Rule;
}
type Rule = RuleCondition | {
  readonly all: readonly Rule[];
} | {
  readonly any: readonly Rule[];
} | {
  readonly not: Rule;
};
type BulkSelection = {
  readonly kind: "ids";
  readonly ids: readonly Id[];
} | {
  readonly kind: "query";
  readonly query: Query;
  readonly except: readonly Id[];
};
interface BulkFailure {
  readonly id: Id;
  readonly error: AdminError;
}
interface BulkResult {
  readonly succeeded: readonly Id[];
  readonly failed: readonly BulkFailure[];
  readonly unconfirmed: readonly BulkFailure[];
}
interface BulkSettings {
  readonly updateOperationId?: string;
  readonly deleteOperationId?: string;
  readonly maxSelectable?: number;
  readonly selectableWhen?: Rule;
}
interface GlobalSearchSettings {
  readonly title: string;
  readonly subtitle?: string;
  readonly limit?: number;
  readonly group?: string;
  readonly icon?: "resource" | "record";
  readonly subtitleStyle?: "inline" | "end" | "mono-end";
}
interface StaticOption {
  readonly value: string | number;
  readonly label: string;
}
interface RemoteOptionLoading {
  readonly search?: boolean;
  readonly preload?: boolean;
  readonly disabledWhen?: Rule;
  readonly hiddenWhen?: Rule;
  readonly preselectWhen?: Rule;
  readonly preselect?: "first";
  readonly imageField?: string;
  readonly descriptionField?: string;
}
interface OptionPaging {
  readonly param?: string;
  readonly perPage?: number;
  readonly perPageParam?: string;
  readonly lastPage?: string;
  readonly total?: string;
  readonly mode?: "more" | "pages";
  readonly previous?: string;
  readonly next?: string;
}
type OneOrMore<T> = T | readonly T[];
type OptionSource = {
  readonly kind: "static";
  readonly options: readonly StaticOption[];
  readonly disabledWhen?: Rule;
  readonly hiddenWhen?: Rule;
} | ({
  readonly kind: "resource";
  readonly resource: string;
  readonly valueField?: string;
  readonly labelField: string;
  readonly dependsOn?: OneOrMore<{
    readonly field: string;
    readonly filterField: string;
    readonly optional?: boolean;
  }>;
} & RemoteOptionLoading) | ({
  readonly kind: "operation";
  readonly operationId: string;
  readonly path?: string;
  readonly valueField?: string;
  readonly labelField: string;
  readonly dependsOn?: OneOrMore<{
    readonly field: string;
    readonly param: string;
    readonly optional?: boolean;
  }>;
  readonly query?: Readonly<Record<string, string | number | boolean>>;
  readonly paged?: OptionPaging;
  readonly searchParam?: string;
} & RemoteOptionLoading) | {
  readonly kind: "meta";
  readonly path: string;
  readonly valueField?: string;
  readonly labelField: string;
  readonly disabledWhen?: Rule;
  readonly hiddenWhen?: Rule;
  readonly preselectWhen?: Rule;
  readonly preselect?: "first";
  readonly imageField?: string;
  readonly descriptionField?: string;
} | {
  readonly kind: "record";
  readonly from?: string;
  readonly path: string;
  readonly valueField?: string;
  readonly labelField: string;
  readonly disabledWhen?: Rule;
  readonly hiddenWhen?: Rule;
  readonly preselectWhen?: Rule;
  readonly preselect?: "first";
  readonly imageField?: string;
  readonly descriptionField?: string;
};
interface PickSource {
  readonly label: string;
  readonly operationId: string;
  readonly from?: {
    readonly resource: string;
    readonly param: string;
  };
  readonly search?: string;
  readonly path?: string;
  readonly valueField?: string;
  readonly labelField?: string;
  readonly descriptionField?: string;
  readonly imageField?: string;
  readonly preselectWhen?: Rule;
  readonly item?: {
    readonly field: string;
    readonly values?: Readonly<Record<string, unknown>>;
  };
}
interface EmptyText {
  readonly title?: string;
  readonly description?: string;
}
interface EmptyCopy extends EmptyText {
  readonly text?: string;
  readonly filtered?: string | EmptyText;
}
interface SavedView {
  readonly id: string;
  readonly resource: string;
  readonly name: string;
  readonly scope: "user" | "role" | "global";
  readonly query: Query;
  readonly columns?: readonly string[];
  readonly isDefault?: boolean;
  readonly attention?: boolean;
  readonly empty?: EmptyCopy;
}
type LiveTrigger = "change" | "blur" | {
  readonly debounceMs: number;
};
type ValidationMode = "client" | "server" | "both";
type RuleFormat = "jsonSchema" | "fields";
type RuleSource = {
  readonly kind: "operation";
  readonly operationId: string;
  readonly format: RuleFormat;
  readonly path?: string;
} | {
  readonly kind: "record";
  readonly path: string;
  readonly format: RuleFormat;
};
type ServerValidation = "request" | "none" | {
  readonly operationId: string;
};
interface FormValidationSettings {
  readonly mode?: ValidationMode;
}
interface ValidationSettings {
  readonly mode?: ValidationMode;
  readonly live?: LiveTrigger;
  readonly server?: ServerValidation;
  readonly rules?: RuleSource;
  readonly create?: FormValidationSettings;
  readonly update?: FormValidationSettings;
}
interface OperationValidation {
  readonly mode?: ValidationMode;
  readonly server?: "none" | {
    readonly operationId: string;
  };
  readonly rules?: RuleSource;
}
interface FieldCheck {
  readonly operationId: string;
  readonly param?: string;
  readonly idParam?: string;
  readonly dependsOn?: readonly string[];
}
type FieldType = "string" | "text" | "number" | "integer" | "boolean" | "date" | "datetime" | "email" | "url" | "enum" | "json" | "object" | "list" | "translatable" | "relation" | "file" | "image" | "money";
type EnumValue = string | number | boolean;
type FieldSurface = "list" | "record" | "create" | "update" | "filter";
interface FieldConstraints {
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
interface UnionVariant {
  readonly value?: string;
  readonly label: string;
  readonly fields: readonly FieldDef[];
}
interface UnionDef {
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
type DeriveRule = {
  readonly template: string;
} | {
  readonly count: string;
  readonly where?: Rule;
} | {
  readonly find: string;
  readonly where?: Rule;
  readonly value: string;
} | {
  readonly flags: Readonly<Record<string, string>>;
} | {
  readonly lookup: {
    readonly ids: string;
    readonly from: string;
    readonly key: string;
    readonly label: string;
  };
} | {
  readonly cases: readonly {
    readonly when: Rule;
    readonly value: string;
  }[];
  readonly otherwise?: string;
};
type FieldTone = "positive" | "negative" | "warning" | "muted" | "strong";
interface ToneRule {
  readonly when: Rule;
  readonly tone: FieldTone;
}
interface ComputeOn {
  readonly operationId: string;
  readonly dependsOn: readonly string[];
  readonly sets: readonly string[];
}
type Roles = readonly string[];
interface FieldAccess {
  readonly read?: Roles;
  readonly update?: Roles;
}
interface ResourceAccess {
  readonly read?: Roles;
  readonly create?: Roles;
  readonly update?: Roles;
  readonly delete?: Roles;
  readonly actions?: Readonly<Record<string, Roles>>;
}
type Secondary = string | readonly string[];
interface SurfaceChoices {
  readonly label?: string;
  readonly enumLabels?: Readonly<Record<string, string>>;
}
interface FieldSurfaces {
  readonly list?: SurfaceChoices & {
    readonly secondary?: Secondary;
  };
  readonly record?: Pick<FieldDef, "format" | "unit" | "fractionDigits" | "durationStyle" | "durationSpaced" | "dateStyle" | "timeStyle" | "datePattern"> & {
    readonly label?: string;
    readonly secondary?: Secondary;
    readonly summary?: string;
  };
  readonly filter?: SurfaceChoices & {
    readonly picker?: PickerCopy;
    readonly options?: OptionSource;
  };
  readonly form?: SurfaceChoices & {
    readonly description?: string;
  };
}
interface PickerCopy {
  readonly label?: string;
  readonly labelWhen?: readonly {
    readonly when: Rule;
    readonly suffix: string;
  }[];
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
interface LinkRoute {
  readonly resource: string;
  readonly id?: string;
  readonly tab?: string;
  readonly filters?: Readonly<Record<string, string>>;
}
interface FieldLink {
  readonly href?: string;
  readonly to?: LinkRoute;
  readonly label?: string;
  readonly when?: Rule;
}
interface FieldDef {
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
  readonly file?: {
    readonly accept?: readonly string[];
    readonly maxBytes?: number;
  };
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
  readonly descriptionWhen?: readonly {
    readonly when: Rule;
    readonly text: string;
  }[];
  readonly exclusiveWith?: readonly string[];
  readonly requiredTogether?: readonly string[];
  readonly maximumFrom?: string;
  readonly minimumFrom?: string;
  readonly messages?: Readonly<Record<string, string>>;
  readonly placeholderWhen?: readonly {
    readonly when: Rule;
    readonly text: string;
  }[];
  readonly options?: OptionSource;
  readonly pick?: readonly PickSource[];
  readonly live?: LiveTrigger;
  readonly computeOn?: ComputeOn;
  readonly derive?: DeriveRule;
  readonly tones?: readonly ToneRule[];
  readonly secondary?: Secondary;
  readonly helpLink?: {
    readonly label: string;
    readonly href: string;
  };
  readonly secondaryLayout?: "inline" | "below" | "before";
  readonly secondaryFormat?: "code";
  readonly prefix?: string;
  readonly link?: string | FieldLink;
  readonly generate?: {
    readonly alphabet?: string;
    readonly length: number;
  } | {
    readonly kind: "uuid";
    readonly auto: "submission";
  };
  readonly editVia?: {
    readonly operation: string;
    readonly param?: string;
  };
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
  readonly relation?: {
    readonly resource: string;
    readonly kind: "belongsTo";
    readonly embedding?: "id" | "object" | "link";
    readonly key?: string;
    readonly exclude?: "self" | "self-and-descendants";
  } | {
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
    readonly titles?: {
      readonly create?: string;
      readonly update?: string;
    };
    readonly description?: string;
    readonly toggle?: boolean;
  };
  readonly catalog?: {
    readonly key: string;
  };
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
interface RelationDef {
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
  readonly url?: {
    readonly page?: string;
  };
}
type RelationSettings = Partial<Pick<RelationDef, "label" | "columns" | "showEmpty" | "filters" | "search" | "inline" | "pageSize" | "moreLabel" | "summary" | "empty" | "url">>;
type ResourceOrigin = "openapi" | "code" | "probe" | "manual";
type ResourceKind = "records" | "report";
type ResourceRole = "entity" | "child" | "monitor" | "stats" | "reference";
interface ResourceParent {
  readonly resource: string;
  readonly field?: string;
  readonly key?: string;
}
interface CreateRoute {
  readonly operation: string;
  readonly input?: Readonly<Record<string, string>>;
}
interface TransitionRoute {
  readonly field: string;
  readonly operation: string;
  readonly input: {
    readonly id: string;
    readonly value: string;
  };
  readonly bulk?: {
    readonly operation: string;
    readonly input: {
      readonly ids: string;
      readonly value: string;
      readonly from?: string;
    };
  };
}
interface UpdateRoute {
  readonly operation: string;
  readonly partial?: boolean;
}
interface SortOption {
  readonly value: string;
  readonly label: string;
  readonly default?: boolean;
}
interface ResourceListing {
  readonly tree?: {
    readonly children: string;
    readonly parent: string;
  };
  readonly sort?: {
    readonly param: string;
    readonly directionParam?: string;
  };
  readonly sortOptions?: readonly SortOption[];
  readonly items?: string;
  readonly total?: string;
  readonly paginated?: boolean;
  readonly pageSize?: number | "server";
  readonly maxPageSize?: number;
  readonly page?: {
    readonly kind: "offset";
    readonly pageParam: string;
    readonly perPageParam: string;
  } | {
    readonly kind: "cursor";
    readonly afterParam: string;
    readonly firstParam: string;
  };
  readonly nextCursor?: string;
  readonly search?: string;
  readonly meta?: Readonly<Record<string, string>>;
  readonly ignored?: readonly string[];
  readonly entries?: boolean;
  readonly rank?: readonly {
    readonly when: Rule;
    readonly rank: number;
  }[];
  readonly filterList?: {
    readonly param: string;
    readonly field: string;
    readonly values: string;
    readonly exclude?: string;
    readonly fields?: readonly string[];
  };
}
interface ResourceWrites {
  readonly create?: CreateRoute;
  readonly update?: UpdateRoute;
  readonly transitions?: readonly TransitionRoute[];
}
interface DeleteCopy {
  readonly label?: string;
  readonly title?: string;
  readonly body?: string;
  readonly submit?: string;
}
interface ReorderSettings {
  readonly strategy: "move" | "positions" | "tree-rebuild";
  readonly operation: string;
  readonly param?: string;
}
interface RefreshSettings {
  readonly every: number;
  readonly while?: Rule;
  readonly otherwise?: number;
}
interface ResourceLink extends FieldLink {
  readonly label: string;
  readonly placement?: readonly ("record" | "row")[];
  readonly icon?: string;
  readonly variant?: "text" | "button";
}
interface ResourceDef {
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
  readonly noun?: {
    readonly one?: string;
    readonly other?: string;
  };
  readonly url?: {
    readonly page?: string;
  };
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
type ActionPlacement = "list" | "row" | "detail" | "menu" | "bulk";
interface ActionConfirm {
  readonly title: string;
  readonly titleTranslation?: Translation;
  readonly body?: string;
  readonly typeToConfirm?: string;
  readonly preview?: string;
  readonly submit?: string;
  readonly pending?: string;
  readonly facts?: readonly {
    readonly label: string;
    readonly value: string;
    readonly aside?: string;
  }[];
  readonly factsLayout?: "rows" | "stacked";
  readonly closeOnError?: boolean;
}
type ActionInputSource = string | number | boolean | null | readonly string[];
interface ActionParamSource {
  readonly resource: string;
}
interface ActionResult {
  readonly path?: string;
  readonly copy?: boolean;
  readonly once?: boolean;
  readonly title?: string;
  readonly description?: string;
  readonly warning?: {
    readonly title: string;
    readonly body?: string;
  };
  readonly done?: string;
}
interface ActionRedirect {
  readonly from?: string;
  readonly returnParam?: string;
}
interface ActionSuccessLink {
  readonly label: string;
  readonly href: string;
}
interface ActionReviewValue {
  readonly sum: readonly string[];
  readonly abs?: boolean;
}
interface ActionReview {
  readonly title?: string;
  readonly body?: string;
  readonly bodyWhen?: readonly {
    readonly when: Rule;
    readonly text: string;
  }[];
  readonly values?: Readonly<Record<string, ActionReviewValue>>;
  readonly checks?: readonly {
    readonly when: Rule;
    readonly message: string;
    readonly field?: string;
  }[];
  readonly notices?: readonly {
    readonly when: Rule;
    readonly text: string;
  }[];
  readonly facts?: ActionConfirm["facts"];
  readonly submit?: string;
  readonly fresh?: boolean;
}
interface ActionIdempotencyKey {
  readonly field: string;
  readonly prefix?: string;
}
interface ActionConflict {
  readonly lookup: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly items?: string;
  readonly where?: Rule;
  readonly match: readonly string[];
  readonly found?: string;
  readonly mismatch?: string;
  readonly missing?: string;
  readonly unresolved?: {
    readonly when: Rule;
    readonly text: string;
  };
}
interface ActionSafety {
  readonly review?: ActionReview;
  readonly idempotencyKey?: ActionIdempotencyKey;
  readonly conflict?: ActionConflict;
  readonly lockAfterAmbiguous?: readonly string[];
}
type ActionFieldPatch = Partial<Omit<FieldDef, "name" | "relation">>;
interface ActionBehavior extends ActionSafety {
  readonly input?: Readonly<Record<string, ActionInputSource>>;
  readonly params?: Readonly<Record<string, ActionParamSource>>;
  readonly result?: ActionResult;
  readonly redirect?: ActionRedirect;
  readonly disabledWhen?: Rule;
  readonly disabledReason?: string;
  readonly items?: string;
}
interface ActionDef extends ActionBehavior {
  readonly operationId: string;
  readonly resource?: string;
  readonly label: string;
  readonly placement: readonly ActionPlacement[];
  readonly destructive: boolean;
  readonly confirm?: ActionConfirm;
  readonly visibleWhen?: Rule;
  readonly successMessage?: string | false;
  readonly successLink?: ActionSuccessLink;
  readonly menu?: string;
  readonly menuHeading?: string;
  readonly hint?: string;
  readonly explicit?: true;
  readonly fields?: Readonly<Record<string, ActionFieldPatch>>;
}
interface DocumentDef {
  readonly name: string;
  readonly label: string;
  readonly read: string;
  readonly write?: string;
  readonly actions: readonly string[];
  readonly itemPath?: string;
}
type SubmitWhen = "valid" | "changed" | {
  readonly when: Rule;
};
interface OperationFormSection {
  readonly title?: string;
  readonly description?: string;
  readonly fields: readonly (string | readonly string[])[];
}
type ParamStyle = "form" | "spaceDelimited" | "pipeDelimited" | "deepObject";
interface OperationParam {
  readonly name: string;
  readonly in: "path" | "query" | "header";
  readonly required: boolean;
  readonly style?: ParamStyle;
  readonly explode?: boolean;
  readonly key?: string;
  readonly field: FieldDef;
}
type OperationErrorCopy = string | {
  readonly message: string;
  readonly reload?: boolean;
  readonly reloadLabel?: string;
  readonly success?: boolean;
  readonly field?: string;
};
interface OperationDef {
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
  readonly acknowledge?: {
    readonly label: string;
    readonly resetOn?: readonly string[];
  };
  readonly refetchAfter?: readonly number[];
}
type DataSourceKind = "openapi" | "rest" | (string & {});
interface DataSource {
  readonly kind: DataSourceKind;
  readonly baseUrl: string;
  readonly specUrl?: string;
}
interface GeneratedConfig {
  readonly version: 1;
  readonly dataSource: DataSource;
  readonly resources: readonly ResourceDef[];
  readonly operations: readonly OperationDef[];
  readonly documents?: readonly DocumentDef[];
}
interface ResolvedConfig<N extends string = string, O extends string = string> extends GeneratedConfig {
  readonly resources: readonly (ResourceDef & {
    readonly name: N;
  })[];
  readonly operations: readonly (OperationDef & {
    readonly id: O;
  })[];
  readonly actions: readonly ActionDef[];
  readonly documents: readonly DocumentDef[];
}
interface IntrospectOptions {
  readonly specUrl: string;
  readonly baseUrl: string;
  readonly envelopeKey?: string;
  readonly mapping?: string | Readonly<Record<string, unknown>>;
  readonly onWarning?: (message: string) => void;
}
export declare function introspectOpenApi(spec: unknown, opts: IntrospectOptions): GeneratedConfig;
interface AdapterRequestOptions {
  readonly signal?: AbortSignal;
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly previousData?: Readonly<Record<string, unknown>>;
  readonly onUploadProgress?: (loaded: number, total: number) => void;
}
interface AdapterCapabilities {
  readonly getMany: "native" | "filterIn" | "fanout" | (string & {});
  readonly bulk: "native" | "fanout" | "none" | (string & {});
  readonly selectAllMatching: boolean;
  readonly search: boolean;
  readonly cursor: boolean;
  readonly total: boolean;
  readonly writes?: boolean;
  readonly validateOnly?: boolean;
  readonly filterOps?: readonly FilterOp[];
  readonly aggregate?: "native" | "counts" | "none" | (string & {});
  readonly hourBuckets?: boolean;
}
interface RelatedListRequest extends Pick<AdapterRequestOptions, "signal" | "meta"> {
  readonly parent: ResourceDef;
  readonly parentId: Id;
  readonly relation: RelationDef;
  readonly child: ResourceDef;
  readonly query: Query;
}
interface GetManyResult<T extends object = PlainRecord> {
  readonly records: readonly T[];
  readonly missing: readonly Id[];
}
interface InvokeInput {
  readonly path?: Readonly<Record<string, string | number>>;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}
interface Permission {
  readonly allowed: boolean;
  readonly reason?: string;
}
interface PermissionGrant {
  readonly read?: boolean | Permission;
  readonly create?: boolean | Permission;
  readonly update?: boolean | Permission;
  readonly delete?: boolean | Permission;
  readonly actions?: Readonly<Record<string, boolean | Permission>>;
}
interface DataAdapter<T extends object = PlainRecord> {
  capabilities(r: ResourceDef): AdapterCapabilities;
  diagnostics?(r: ResourceDef): readonly {
    readonly path: string;
    readonly message: string;
  }[];
  list(r: ResourceDef, q: Query, opts?: AdapterRequestOptions): Promise<ListResult<T>>;
  get(r: ResourceDef, id: Id, opts?: AdapterRequestOptions): Promise<T>;
  getMany?(r: ResourceDef, ids: readonly Id[], opts?: AdapterRequestOptions): Promise<GetManyResult<T>>;
  create?(r: ResourceDef, data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  update?(r: ResourceDef, id: Id, data: Partial<T>, opts?: AdapterRequestOptions): Promise<T>;
  delete?(r: ResourceDef, id: Id, opts?: AdapterRequestOptions): Promise<void>;
  updateMany?(r: ResourceDef, selection: BulkSelection, data: Partial<T>, opts?: AdapterRequestOptions): Promise<BulkResult>;
  deleteMany?(r: ResourceDef, selection: BulkSelection, opts?: AdapterRequestOptions): Promise<BulkResult>;
  listRelated?(request: RelatedListRequest): Promise<ListResult<T>>;
  invoke?(op: OperationDef, input?: InvokeInput, opts?: AdapterRequestOptions): Promise<unknown>;
  aggregate?(r: ResourceDef, request: AggregateRequest, opts?: AdapterRequestOptions): Promise<readonly AggregateBucket[]>;
  permissions?(r: ResourceDef, opts?: Pick<AdapterRequestOptions, "signal">): Promise<PermissionGrant>;
  validate?(r: ResourceDef, request: {
    readonly mode: "create" | "update";
    readonly id?: Id;
    readonly data: Partial<T>;
    readonly fields?: readonly string[];
  }, opts?: AdapterRequestOptions): Promise<void>;
}
type FilterMapping = {
  readonly param: string;
  readonly ops: { readonly [Op in FilterOp]?: string; };
  readonly opStyle: "suffix" | "value-prefix" | "param-template";
  readonly arraySeparator: string;
  readonly booleans?: {
    readonly true: string;
    readonly false: string;
  };
  readonly arrayParams?: "join" | "repeat" | "brackets";
};
type SortMapping = {
  readonly param: string;
  readonly descPrefix: string;
  readonly separator: string;
  readonly directionParam?: string;
};
type PageMapping = {
  readonly kind: "offset";
  readonly pageParam: string;
  readonly perPageParam: string;
} | {
  readonly kind: "cursor";
  readonly afterParam: string;
  readonly firstParam: string;
};
type ItemEnvelope = {
  readonly key: string;
  readonly siblings: readonly string[];
};
type ResponseMapping = {
  readonly itemsPath: string;
  readonly totalPath?: string;
  readonly totalHeader?: "X-Total-Count";
  readonly linksHeader?: "Link";
  readonly nextCursorPath?: string;
  readonly itemEnvelope?: ItemEnvelope;
};
type FormEncoding = {
  readonly trueValue: string;
  readonly falseValue: string;
  readonly nullValue: string;
  readonly nestedKey: string;
};
type MethodOverride = {
  readonly field?: string;
  readonly header?: string;
};
type WritesMapping = {
  readonly multipartUpdate?: "put";
  readonly form?: FormEncoding;
} | {
  readonly multipartUpdate: "methodOverride";
  readonly methodOverride: MethodOverride;
  readonly form?: FormEncoding;
};
type KeyPath = readonly string[];
type ErrorFormat = {
  readonly errorsKey: string;
  readonly messageKeys: readonly string[];
  readonly codePaths: readonly KeyPath[];
  readonly validationMessageKeys: readonly string[];
  readonly formMessageKeys: readonly string[];
  readonly formErrorKeys: readonly string[];
  readonly entryFieldKeys: readonly string[];
  readonly entryPointerPaths: readonly KeyPath[];
  readonly entryMessageKeys: readonly string[];
  readonly entryFormMessageKeys: readonly string[];
  readonly pointerPrefixes: readonly KeyPath[];
  readonly statusKinds: Readonly<Record<string, AdminErrorKind>>;
};
type ErrorFormatOverrides = Partial<ErrorFormat>;
type FilterListMapping = {
  readonly param: string;
  readonly field: string;
  readonly values: string;
  readonly exclude?: string;
  readonly fields?: readonly string[];
};
type RestQueryMapping = {
  readonly filter: FilterMapping;
  readonly filterList?: FilterListMapping;
  readonly search?: {
    readonly param: string;
  };
  readonly sort: SortMapping;
  readonly page: PageMapping;
  readonly response: ResponseMapping;
  readonly writes?: WritesMapping;
  readonly errors?: ErrorFormatOverrides;
};
type RestValidateOnly = {
  readonly headers?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly fields?: {
    readonly header: string;
  } | {
    readonly param: string;
  };
  readonly fieldSeparator?: string;
  readonly confirm: {
    readonly header: string;
    readonly value?: string;
  };
};
type StaticAuth = {
  readonly kind: "basic";
  readonly user: string;
  readonly password: string;
} | {
  readonly kind: "apiKey";
  readonly name: string;
  readonly value: string;
  readonly in?: "header" | "query";
};
type RestAdapterConfig<N extends string> = Pick<ResolvedConfig<N>, "dataSource" | "operations" | "resources">;
type RequestValues = Readonly<Record<string, string>>;
interface ResourceOptions extends Partial<Pick<AdapterCapabilities, "filterOps" | "search" | "cursor" | "total">> {
  readonly mapping?: string | RestQueryMapping;
  readonly listParams?: (query: Query) => URLSearchParams | Readonly<Record<string, string | readonly string[]>>;
  readonly list?: (body: unknown, headers: Headers) => Omit<ListResult, "items"> & {
    readonly items: readonly unknown[];
  };
  readonly decode?: (raw: unknown) => Record<string, unknown>;
  readonly encode?: (record: Readonly<Record<string, unknown>>, mode: "create" | "update") => unknown;
}
interface RestAdapterOptions<N extends string = string> {
  readonly mapping?: string | RestQueryMapping;
  readonly validateOnly?: string | RestValidateOnly;
  readonly resources?: Readonly<Partial<Record<N, ResourceOptions>>>;
  readonly fetch?: typeof fetch;
  readonly headers?: () => RequestValues | Promise<RequestValues>;
  readonly query?: () => RequestValues | Promise<RequestValues>;
  readonly credentials?: NonNullable<RequestInit["credentials"]>;
  readonly recover?: (error: AdminError) => Promise<boolean>;
  readonly auth?: StaticAuth;
  readonly warn?: (message: string) => void;
}
export declare function createRestAdapter<N extends string>(config: RestAdapterConfig<N>, opts?: RestAdapterOptions<NoInfer<N>>): Required<Omit<DataAdapter, "permissions">>;
export declare const presets: Readonly<Record<"generic" | "laravel", RestQueryMapping>>;
export type { RestAdapterOptions, RestQueryMapping, RestValidateOnly };