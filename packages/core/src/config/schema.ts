import { z } from "zod";
import { oneOf } from "../internal/mirror.js";
import type { ShapeOf } from "../internal/mirror.js";
import type {
  ActionConfirm,
  ActionPlacement,
  ActionReview,
  BulkSettings,
  DocumentDef,
  OperationDef,
  SubmitWhen,
  OperationParam,
  OptionSource,
  ParamStyle,
  PickSource,
  Filter,
  Page,
  Query,
  Sort,
  GlobalSearchSettings,
  SavedView,
  ComputeOn,
  FieldCheck,
  FieldDef,
  FieldSurface,
  FieldType,
  FormValidationSettings,
  LiveTrigger,
  OperationValidation,
  RelationDef,
  RelationSettings,
  ReorderSettings,
  ResourceDef,
  ResourceKind,
  ResourceListing,
  ResourceOrigin,
  ResourceParent,
  ResourceRole,
  ResourceWrites,
  RuleFormat,
  RuleSource,
  ServerValidation,
  UnionDef,
  ValidationMode,
  ValidationSettings,
} from "../model/index.js";
import { fieldConstraintsSchema, ruleSchema } from "../internal/field-schemas.js";
import { isRecord } from "../primitives/value.js";
import { propertyPathSchema } from "../internal/property-path.js";
import { FILTER_OPS, FILTER_PERIODS } from "../model/index.js";
import {
  MAX_DEBOUNCE_MS,
  MAX_GLOBAL_SEARCH_LIMIT,
  MAX_MONEY_EXPONENT,
} from "../internal/limits.js";
import { dataSourceProblem } from "./data-source.js";
import type {
  ConfigOverrides,
  DataSource,
  DocumentOverride,
  GeneratedConfig,
  ManualResource,
  OperationOverride,
  RelationOverride,
  ResourceOverride,
} from "./types.js";

type FieldRelation = NonNullable<FieldDef["relation"]>;
type FieldReference = Extract<FieldRelation, { readonly resource: string }>;
type FieldPolymorphic = Extract<FieldRelation, { readonly polymorphic: unknown }>;
type FieldMoney = NonNullable<FieldDef["money"]>;
type ResourceLinkDef = NonNullable<ResourceDef["links"]>[number];
type OptionPaging = NonNullable<Extract<OptionSource, { readonly kind: "operation" }>["paged"]>;

const fieldTypeSchema = oneOf<FieldType>()(
  "string",
  "text",
  "number",
  "integer",
  "boolean",
  "date",
  "datetime",
  "email",
  "url",
  "enum",
  "json",
  "object",
  "list",
  "translatable",
  "relation",
  "file",
  "image",
  "money",
);

const remoteOptionLoadingShape = {
  search: z.boolean().optional(),
  preload: z.boolean().optional(),
  disabledWhen: ruleSchema.optional(),
  hiddenWhen: ruleSchema.optional(),
  preselectWhen: ruleSchema.optional(),
  preselect: z.literal("first").optional(),
  imageField: z.string().min(1).optional(),
  descriptionField: z.string().min(1).optional(),
};

const resourceDependency = z.strictObject({
  field: z.string(),
  filterField: z.string(),
  optional: z.boolean().optional(),
});

const operationDependency = z.strictObject({
  field: z.string(),
  param: z.string(),
  optional: z.boolean().optional(),
});

const optionSourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("static"),
    options: z.array(
      z.strictObject({ value: z.union([z.string(), z.number()]), label: z.string() }),
    ),
    disabledWhen: ruleSchema.optional(),
    hiddenWhen: ruleSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("resource"),
    resource: z.string(),
    valueField: z.string().optional(),
    labelField: z.string(),
    dependsOn: z.union([resourceDependency, z.array(resourceDependency).min(1)]).optional(),
    ...remoteOptionLoadingShape,
  }),
  z.strictObject({
    kind: z.literal("operation"),
    operationId: z.string(),
    path: z.string().min(1).optional(),
    valueField: z.string().optional(),
    labelField: z.string(),
    dependsOn: z.union([operationDependency, z.array(operationDependency).min(1)]).optional(),
    query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    paged: z
      .strictObject({
        param: z.string().min(1).optional(),
        perPage: z.number().int().positive().optional(),
        perPageParam: z.string().min(1).optional(),
        lastPage: z.string().min(1).optional(),
        total: z.string().min(1).optional(),
        mode: oneOf<NonNullable<OptionPaging["mode"]>>()("more", "pages").optional(),
        previous: z.string().min(1).optional(),
        next: z.string().min(1).optional(),
      })
      .optional(),
    searchParam: z.string().min(1).optional(),
    ...remoteOptionLoadingShape,
  }),
  z.strictObject({
    kind: z.literal("meta"),
    path: propertyPathSchema,
    valueField: z.string().optional(),
    labelField: z.string(),
    disabledWhen: ruleSchema.optional(),
    hiddenWhen: ruleSchema.optional(),
    preselectWhen: ruleSchema.optional(),
    preselect: z.literal("first").optional(),
    imageField: z.string().min(1).optional(),
    descriptionField: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("record"),
    from: z.string().min(1).optional(),
    path: z.string().min(1),
    valueField: z.string().optional(),
    labelField: z.string(),
    disabledWhen: ruleSchema.optional(),
    hiddenWhen: ruleSchema.optional(),
    preselectWhen: ruleSchema.optional(),
    preselect: z.literal("first").optional(),
    imageField: z.string().min(1).optional(),
    descriptionField: z.string().min(1).optional(),
  }),
]) satisfies z.ZodType<OptionSource>;

const pickSourceSchema = z
  .strictObject({
    label: z.string().min(1),
    operationId: z.string().min(1),
    from: z.strictObject({ resource: z.string().min(1), param: z.string().min(1) }).optional(),
    search: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
    valueField: z.string().min(1).optional(),
    labelField: z.string().min(1).optional(),
    descriptionField: z.string().min(1).optional(),
    imageField: z.string().min(1).optional(),
    preselectWhen: ruleSchema.optional(),
    item: z
      .strictObject({
        field: z.string().min(1),
        values: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
  } satisfies ShapeOf<PickSource>)
  .refine((source) => (source.from === undefined) !== (source.search === undefined), {
    message: "A pick source takes either from (pick a record) or search (type a term)",
  });

const liveTriggerSchema = z.union([
  oneOf<Exclude<LiveTrigger, object>>()("change", "blur"),
  z.strictObject({ debounceMs: z.number().int().min(0).max(MAX_DEBOUNCE_MS) }),
]) satisfies z.ZodType<LiveTrigger>;

const uniqueFieldNames = z
  .array(z.string().min(1))
  .min(1)
  .refine((names) => new Set(names).size === names.length, "Field names must be unique");

const computeOnSchema = z.strictObject({
  operationId: z.string().min(1),
  dependsOn: uniqueFieldNames,
  sets: uniqueFieldNames,
} satisfies ShapeOf<ComputeOn>);

const fieldCheckSchema = z.strictObject({
  operationId: z.string().min(1),
  param: z.string().min(1).optional(),
  idParam: z.string().min(1).optional(),
  dependsOn: uniqueFieldNames.optional(),
} satisfies ShapeOf<FieldCheck>);

const validationModeSchema = oneOf<ValidationMode>()("client", "server", "both");

const ruleFormatSchema = oneOf<RuleFormat>()("jsonSchema", "fields");

const ruleSourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("operation"),
    operationId: z.string().min(1),
    format: ruleFormatSchema,
    path: propertyPathSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("record"),
    path: propertyPathSchema,
    format: ruleFormatSchema,
  }),
]) satisfies z.ZodType<RuleSource>;

const operationRouteSchema = z.strictObject({ operationId: z.string().min(1) });

const serverValidationSchema = z.union([
  oneOf<Exclude<ServerValidation, object>>()("request", "none"),
  operationRouteSchema,
]) satisfies z.ZodType<ServerValidation>;

const formValidationSchema = z.strictObject({
  mode: validationModeSchema.optional(),
} satisfies ShapeOf<FormValidationSettings>);

const validationSettingsSchema = z.strictObject({
  mode: validationModeSchema.optional(),
  live: liveTriggerSchema.optional(),
  server: serverValidationSchema.optional(),
  rules: ruleSourceSchema.optional(),
  create: formValidationSchema.optional(),
  update: formValidationSchema.optional(),
} satisfies ShapeOf<ValidationSettings>);

const operationValidationSchema = z.strictObject({
  mode: validationModeSchema.optional(),
  server: z.union([z.literal("none"), operationRouteSchema]).optional(),
  rules: ruleSourceSchema.optional(),
} satisfies ShapeOf<OperationValidation>);

const unionSchema: z.ZodType<UnionDef> = z.lazy(() =>
  z.strictObject({
    discriminator: z.string().optional(),
    variants: z.array(
      z.strictObject({
        value: z.string().optional(),
        label: z.string(),
        fields: z.array(fieldDefSchema),
      }),
    ),
    variantsFrom: z
      .strictObject({
        operationId: z.string().min(1),
        path: z.string().min(1).optional(),
        value: z.string().min(1).optional(),
        label: z.string().min(1).optional(),
        fields: z.string().min(1).optional(),
      })
      .optional(),
  }),
);

const nestedFieldSchema: z.ZodType<FieldDef> = z.lazy(() => fieldDefSchema);

const relationSchema = z.union([
  z.strictObject({
    resource: z.string().min(1),
    kind: z.literal("belongsTo"),
    embedding: oneOf<NonNullable<FieldReference["embedding"]>>()("id", "object", "link").optional(),
    exclude: oneOf<NonNullable<FieldReference["exclude"]>>()(
      "self",
      "self-and-descendants",
    ).optional(),
    key: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("belongsTo"),
    polymorphic: z.strictObject({
      location: oneOf<FieldPolymorphic["polymorphic"]["location"]>()("value", "siblings"),
      typeField: z.string().min(1),
      idField: z.string().min(1),
      resources: z.record(z.string().min(1), z.string().min(1)),
    }),
  }),
]);

const rolesSchema = z.array(z.string().min(1));

const resourceAccessSchema = z.strictObject({
  read: rolesSchema.optional(),
  create: rolesSchema.optional(),
  update: rolesSchema.optional(),
  delete: rolesSchema.optional(),
  actions: z.record(z.string(), rolesSchema).optional(),
});

const emptyTextSchema = z.strictObject({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
});

const emptyCopySchema = emptyTextSchema.extend({
  text: z.string().min(1).optional(),
  filtered: z.union([z.string().min(1), emptyTextSchema]).optional(),
});

const surfaceLabelSchema = z.strictObject({ label: z.string().min(1).optional() });
const surfaceFormatSchema = surfaceLabelSchema.extend({
  format: z.string().optional(),
  unit: z.string().min(1).optional(),
  fractionDigits: z.number().int().min(0).max(20).optional(),
  durationStyle: z.literal("precise").optional(),
  durationSpaced: z.literal(true).optional(),
  dateStyle: z.literal("medium").optional(),
  timeStyle: z.literal("seconds").optional(),
  datePattern: z.string().min(1).optional(),
});
const surfaceChoiceSchema = surfaceLabelSchema.extend({
  enumLabels: z.record(z.string(), z.string()).optional(),
});

const linkRouteSchema = z.strictObject({
  resource: z.string().min(1),
  id: z.string().min(1).optional(),
  tab: z.string().min(1).optional(),
  filters: z.record(z.string().min(1), z.string().min(1)).optional(),
});

const linkShape = {
  href: z.string().min(1).optional(),
  to: linkRouteSchema.optional(),
  label: z.string().min(1).optional(),
  when: ruleSchema.optional(),
};

const ONE_TARGET = "A link takes either href or to";

function oneTarget(link: { readonly href?: string; readonly to?: unknown }): boolean {
  return (link.href === undefined) !== (link.to === undefined);
}

const fieldLinkSchema = z.strictObject(linkShape).refine(oneTarget, ONE_TARGET);

const secondarySchema = z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]);

const pickerSchema = z.strictObject({
  label: z.string().min(1).optional(),
  labelWhen: z.array(z.strictObject({ when: ruleSchema, suffix: z.string().min(1) })).optional(),
  empty: emptyCopySchema.optional(),
  create: z.boolean().optional(),
  unavailable: z
    .strictObject({
      text: z.string().min(1).optional(),
      remove: z.string().min(1).optional(),
      from: z
        .strictObject({
          path: z.string().min(1),
          valueField: z.string().min(1).optional(),
          labelField: z.string().min(1).optional(),
        })
        .optional(),
    })
    .optional(),
});

const fieldDefSchema = z.strictObject({
  name: z.string(),
  type: fieldTypeSchema,
  format: z.string().optional(),
  unit: z.string().min(1).optional(),
  unitField: z.string().min(1).optional(),
  totalField: z.string().min(1).optional(),
  progressLabel: z.string().min(1).optional(),
  fractionDigits: z.number().int().min(0).max(20).optional(),
  durationStyle: z.literal("precise").optional(),
  durationSpaced: z.literal(true).optional(),
  dateStyle: z.literal("medium").optional(),
  timeStyle: z.literal("seconds").optional(),
  datePattern: z.string().min(1).optional(),
  control: oneOf<NonNullable<FieldDef["control"]>>()(
    "select",
    "segmented",
    "radio",
    "checkbox",
  ).optional(),
  label: z.string(),
  nullable: z.boolean(),
  nullableIn: z
    .array(oneOf<NonNullable<FieldDef["nullableIn"]>[number]>()("create", "update"))
    .optional(),
  readOnly: z.boolean(),
  required: z.boolean(),
  enumValues: z.array(z.union([z.string(), z.number(), z.boolean()])).optional(),
  enumLabels: z.record(z.string(), z.string()).optional(),
  enumDescriptions: z.record(z.string(), z.string()).optional(),
  picker: pickerSchema.optional(),
  surfaces: z
    .strictObject({
      list: surfaceChoiceSchema.extend({ secondary: secondarySchema.optional() }).optional(),
      record: surfaceFormatSchema
        .extend({ secondary: secondarySchema.optional(), summary: z.string().min(1).optional() })
        .optional(),
      filter: surfaceChoiceSchema
        .extend({ picker: pickerSchema.optional(), options: optionSourceSchema.optional() })
        .optional(),
      form: surfaceChoiceSchema.extend({ description: z.string().optional() }).optional(),
    })
    .optional(),
  lifecycle: z
    .strictObject({
      transitions: z.record(z.string(), z.array(z.string())),
      actions: z.record(z.string(), z.string().min(1)).optional(),
      steps: z.record(z.string(), z.record(z.string(), z.string().min(1))).optional(),
      allowedFrom: z.string().min(1).optional(),
      confirm: z.string().min(1).optional(),
    })
    .optional(),
  constraints: fieldConstraintsSchema.optional(),
  default: z.unknown().optional(),
  defaultIn: z
    .array(oneOf<NonNullable<FieldDef["defaultIn"]>[number]>()("create", "update"))
    .min(1)
    .optional(),
  fixed: z.unknown().optional(),
  file: z
    .strictObject({
      accept: z.array(z.string().min(1)).min(1).optional(),
      maxBytes: z.number().int().positive().optional(),
    })
    .optional(),
  initial: z
    .strictObject({
      from: z.array(z.string().min(1)).min(1).optional(),
      by: z.string().min(1).optional(),
      templates: z.record(z.string(), z.unknown()).optional(),
    })
    .refine((initial) => (initial.by === undefined) === (initial.templates === undefined), {
      message: "initial.by and initial.templates go together",
    })
    .optional(),
  writeOnly: z.boolean().optional(),
  description: z.string().optional(),
  emptyText: z.string().min(1).optional(),
  emptyValues: z
    .array(z.union([z.string(), z.number()]))
    .min(1)
    .optional(),
  emptyHint: z.string().min(1).optional(),
  placeholder: z.union([z.string().min(1), z.literal(false)]).optional(),
  fields: z.array(nestedFieldSchema).optional(),
  items: nestedFieldSchema.optional(),
  locales: z.array(z.string().min(1)).optional(),
  requiredLocales: z.array(z.string().min(1)).optional(),
  money: z
    .strictObject({
      scale: oneOf<FieldMoney["scale"]>()("minor", "decimal"),
      exponent: z.number().int().min(0).max(MAX_MONEY_EXPONENT).optional(),
      encoding: oneOf<NonNullable<FieldMoney["encoding"]>>()("number", "string").optional(),
      sign: oneOf<NonNullable<FieldMoney["sign"]>>()("auto", "always").optional(),
      currency: z.string().min(1).optional(),
      currencyField: z.string().min(1).optional(),
      fractionDigits: z.number().int().min(0).max(20).optional(),
      zero: z.string().min(1).optional(),
    })
    .optional(),
  visibleWhen: ruleSchema.optional(),
  removableWhen: ruleSchema.optional(),
  disabledWhen: ruleSchema.optional(),
  requiredWhen: ruleSchema.optional(),
  constraintsWhen: z
    .array(z.strictObject({ when: ruleSchema, constraints: fieldConstraintsSchema }))
    .optional(),
  descriptionWhen: z
    .array(z.strictObject({ when: ruleSchema, text: z.string().min(1) }))
    .optional(),
  exclusiveWith: z.array(z.string().min(1)).min(1).optional(),
  requiredTogether: z.array(z.string().min(1)).min(1).optional(),
  maximumFrom: z.string().min(1).optional(),
  minimumFrom: z.string().min(1).optional(),
  messages: z.record(z.string().min(1), z.string().min(1)).optional(),
  placeholderWhen: z
    .array(z.strictObject({ when: ruleSchema, text: z.string().min(1) }))
    .optional(),
  options: optionSourceSchema.optional(),
  pick: z.array(pickSourceSchema).optional(),
  live: liveTriggerSchema.optional(),
  computeOn: computeOnSchema.optional(),
  derive: z
    .union([
      z.strictObject({ template: z.string().min(1) }),
      z.strictObject({ count: z.string().min(1), where: ruleSchema.optional() }),
      z.strictObject({
        find: z.string().min(1),
        where: ruleSchema.optional(),
        value: z.string().min(1),
      }),
      z.strictObject({ flags: z.record(z.string().min(1), z.string().min(1)) }),
      z.strictObject({
        lookup: z.strictObject({
          ids: z.string().min(1),
          from: z.string().min(1),
          key: z.string().min(1),
          label: z.string().min(1),
        }),
      }),
      z.strictObject({
        cases: z.array(z.strictObject({ when: ruleSchema, value: z.string() })).min(1),
        otherwise: z.string().optional(),
      }),
    ])
    .optional(),
  tones: z
    .array(
      z.strictObject({
        when: ruleSchema,
        tone: oneOf<NonNullable<FieldDef["tones"]>[number]["tone"]>()(
          "positive",
          "negative",
          "warning",
          "muted",
          "strong",
        ),
      }),
    )
    .optional(),
  secondary: secondarySchema.optional(),
  helpLink: z.strictObject({ label: z.string().min(1), href: z.string().min(1) }).optional(),
  secondaryLayout: oneOf<NonNullable<FieldDef["secondaryLayout"]>>()(
    "inline",
    "below",
    "before",
  ).optional(),
  secondaryFormat: z.literal("code").optional(),
  prefix: z.string().min(1).optional(),
  link: z.union([z.string().min(1), fieldLinkSchema]).optional(),
  editVia: z
    .strictObject({ operation: z.string().min(1), param: z.string().min(1).optional() })
    .optional(),
  disabledReason: z.string().min(1).optional(),
  upload: z
    .strictObject({
      operation: z.string().min(1),
      param: z.string().min(1).optional(),
      key: z.string().min(1),
      url: z.string().min(1).optional(),
      groupBy: z.string().min(1).optional(),
      readOnlyWhen: ruleSchema.optional(),
    })
    .optional(),
  suggestFrom: z.string().min(1).optional(),
  defaultFrom: z.string().min(1).optional(),
  overriddenFrom: z.string().min(1).optional(),
  warningsFrom: z.string().min(1).optional(),
  fillFrom: z
    .strictObject({
      resource: z.string().min(1),
      fields: z.record(z.string().min(1), z.string().min(1)),
    })
    .optional(),
  generate: z
    .union([
      z.strictObject({
        alphabet: z.string().min(2).optional(),
        length: z.number().int().min(1).max(256),
      }),
      z.strictObject({ kind: z.literal("uuid"), auto: z.literal("submission") }),
    ])
    .optional(),
  transform: oneOf<NonNullable<FieldDef["transform"]>>()(
    "uppercase",
    "lowercase",
    "trim",
    "negate",
  ).optional(),
  invert: z.boolean().optional(),
  replace: z.record(z.string().min(1), z.string()).optional(),
  markers: oneOf<NonNullable<FieldDef["markers"]>>()("citations").optional(),
  check: fieldCheckSchema.optional(),
  relation: relationSchema.optional(),
  union: unionSchema.optional(),
  sortable: z.boolean().optional(),
  unique: z.boolean().optional(),
  filterOps: z
    .array(z.enum(FILTER_OPS))
    .refine((ops) => new Set(ops).size === ops.length, "Filter operators must be unique")
    .optional(),
  filterParams: z.partialRecord(z.enum(FILTER_OPS), z.string().min(1)).optional(),
  filterPeriods: z
    .array(z.enum(FILTER_PERIODS))
    .min(1)
    .refine((periods) => new Set(periods).size === periods.length, "Periods must be unique")
    .optional(),
  sortKey: z.string().min(1).optional(),
  sensitive: z.literal("masked").optional(),
  itemOperations: z
    .strictObject({
      create: z.string().min(1).optional(),
      update: z.string().min(1).optional(),
      delete: z.string().min(1).optional(),
      key: z.string().min(1).optional(),
      confirmDelete: z.boolean().optional(),
      titles: z
        .strictObject({
          create: z.string().min(1).optional(),
          update: z.string().min(1).optional(),
        })
        .optional(),
      description: z.string().min(1).optional(),
      toggle: z.boolean().optional(),
    })
    .optional(),
  catalog: z.strictObject({ key: z.string().min(1) }).optional(),
  filterPath: z.string().min(1).optional(),
  filterPresets: z
    .array(
      z.strictObject({
        label: z.string().min(1),
        values: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1),
      }),
    )
    .optional(),
  sortDirection: oneOf<NonNullable<FieldDef["sortDirection"]>>()("asc", "desc").optional(),
  absentFrom: z
    .array(oneOf<FieldSurface>()("list", "record", "create", "update", "filter"))
    .refine((surfaces) => new Set(surfaces).size === surfaces.length, "Surfaces must be unique")
    .optional(),
  access: z
    .strictObject({ read: rolesSchema.optional(), update: rolesSchema.optional() })
    .optional(),
} satisfies ShapeOf<FieldDef>);

const operationsSchema = z.strictObject({
  list: z.boolean(),
  get: z.boolean(),
  create: z.boolean(),
  update: z.boolean(),
  delete: z.boolean(),
  duplicate: z.boolean().optional(),
} satisfies ShapeOf<ResourceDef["operations"]>);

const listUrlSchema = z.strictObject({
  page: z
    .string()
    .regex(/^[A-Za-z][\w-]*$/)
    .optional(),
});

const relationDefSchema = z.strictObject({
  name: z.string(),
  label: z.string(),
  resource: z.string(),
  foreignKey: z.string(),
  kind: oneOf<RelationDef["kind"]>()("hasMany", "manyToMany"),
  through: z.string().min(1).optional(),
  operationId: z.string().optional(),
  param: z.string().min(1).optional(),
  attachOperationId: z.string().min(1).optional(),
  detachOperationId: z.string().min(1).optional(),
  pivot: z.array(nestedFieldSchema).optional(),
  columns: z.array(z.string()).optional(),
  showEmpty: z.boolean().optional(),
  filters: z.boolean().optional(),
  search: z.boolean().optional(),
  inline: z.boolean().optional(),
  pageSize: z.number().int().positive().optional(),
  moreLabel: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  empty: emptyCopySchema.optional(),
  url: listUrlSchema.optional(),
} satisfies ShapeOf<RelationDef>);

const relationSettingsSchema = relationDefSchema
  .pick({
    label: true,
    columns: true,
    showEmpty: true,
    filters: true,
    search: true,
    inline: true,
    pageSize: true,
    moreLabel: true,
    summary: true,
    empty: true,
    url: true,
  } satisfies Record<keyof RelationSettings, true>)
  .partial() satisfies z.ZodType<RelationSettings>;

const bulkSettingsSchema = z.strictObject({
  updateOperationId: z.string().min(1).optional(),
  deleteOperationId: z.string().min(1).optional(),
  maxSelectable: z.number().int().positive().optional(),
  selectableWhen: ruleSchema.optional(),
} satisfies ShapeOf<BulkSettings>);

const deleteCopySchema = z.strictObject({
  label: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  body: z.string().min(1).optional(),
  submit: z.string().min(1).optional(),
});

const MIN_REFRESH_SECONDS = 1;

const reorderSchema = z.strictObject({
  strategy: oneOf<ReorderSettings["strategy"]>()("move", "positions", "tree-rebuild"),
  operation: z.string().min(1),
  param: z.string().min(1).optional(),
});

const refreshSchema = z.strictObject({
  every: z.number().int().min(MIN_REFRESH_SECONDS),
  while: ruleSchema.optional(),
  otherwise: z.number().int().min(MIN_REFRESH_SECONDS).optional(),
});

const globalSearchSchema = z.strictObject({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(MAX_GLOBAL_SEARCH_LIMIT).optional(),
  group: z.string().min(1).optional(),
  icon: oneOf<NonNullable<GlobalSearchSettings["icon"]>>()("resource", "record").optional(),
  subtitleStyle: oneOf<NonNullable<GlobalSearchSettings["subtitleStyle"]>>()(
    "inline",
    "end",
    "mono-end",
  ).optional(),
} satisfies ShapeOf<GlobalSearchSettings>);

const positiveIntegerSchema = z.number().int().positive();

const filterSchema = z.strictObject({
  field: z.string(),
  op: z.enum(FILTER_OPS),
  value: z.unknown(),
} satisfies ShapeOf<Filter>);

const sortSchema = z.strictObject({
  field: z.string(),
  dir: oneOf<Sort["dir"]>()("asc", "desc"),
} satisfies ShapeOf<Sort>);

const pageSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("offset"),
    page: positiveIntegerSchema,
    perPage: positiveIntegerSchema,
  }),
  z.strictObject({
    kind: z.literal("cursor"),
    first: positiveIntegerSchema,
    after: z.string().optional(),
  }),
]) satisfies z.ZodType<Page>;

const querySchema = z.strictObject({
  filters: z.array(filterSchema),
  sort: z.array(sortSchema),
  page: pageSchema,
  search: z.string().optional(),
} satisfies ShapeOf<Query>);

const globalViewSchema = z.strictObject({
  id: z.string().min(1),
  resource: z.string().min(1),
  name: z.string().min(1),
  scope: z.literal("global"),
  query: querySchema,
  columns: z.array(z.string()).optional(),
  isDefault: z.boolean().optional(),
  attention: z.boolean().optional(),
  empty: emptyCopySchema.optional(),
} satisfies ShapeOf<SavedView>);

const writesSchema = z.strictObject({
  update: z
    .strictObject({ operation: z.string().min(1), partial: z.boolean().optional() })
    .optional(),
  create: z
    .strictObject({
      operation: z.string().min(1),
      input: z.record(z.string(), z.string().min(1)).optional(),
    })
    .optional(),
  transitions: z
    .array(
      z.strictObject({
        field: z.string().min(1),
        operation: z.string().min(1),
        input: z.strictObject({ id: z.string().min(1), value: z.string().min(1) }),
        bulk: z
          .strictObject({
            operation: z.string().min(1),
            input: z.strictObject({
              ids: z.string().min(1),
              value: z.string().min(1),
              from: z.string().min(1).optional(),
            }),
          })
          .optional(),
      }),
    )
    .optional(),
} satisfies ShapeOf<ResourceWrites>);

const listingSchema = z.strictObject({
  tree: z.strictObject({ children: z.string().min(1), parent: z.string().min(1) }).optional(),
  sort: z
    .strictObject({
      param: z.string().min(1),
      directionParam: z.string().min(1).optional(),
    })
    .optional(),
  sortOptions: z
    .array(
      z.strictObject({
        value: z.string().min(1),
        label: z.string().min(1),
        default: z.boolean().optional(),
      }),
    )
    .min(1)
    .optional(),
  items: z.string().optional(),
  total: z.string().min(1).optional(),
  paginated: z.boolean().optional(),
  pageSize: z.union([positiveIntegerSchema, z.literal("server")]).optional(),
  maxPageSize: positiveIntegerSchema.optional(),
  page: z
    .discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("offset"),
        pageParam: z.string().min(1),
        perPageParam: z.string().min(1),
      }),
      z.strictObject({
        kind: z.literal("cursor"),
        afterParam: z.string().min(1),
        firstParam: z.string().min(1),
      }),
    ])
    .optional(),
  nextCursor: propertyPathSchema.optional(),
  search: z.string().min(1).optional(),
  meta: z.record(z.string().min(1), propertyPathSchema).optional(),
  ignored: z.array(z.string().min(1)).optional(),
  entries: z.boolean().optional(),
  rank: z
    .array(z.strictObject({ when: ruleSchema, rank: z.number() }))
    .min(1)
    .optional(),
  filterList: z
    .strictObject({
      param: z.string().min(1),
      field: z.string().min(1),
      values: z.string().min(1),
      exclude: z.string().min(1).optional(),
      fields: z.array(z.string().min(1)).optional(),
    })
    .optional(),
} satisfies ShapeOf<ResourceListing>);

const nounSchema = z.strictObject({
  one: z.string().min(1).optional(),
  other: z.string().min(1).optional(),
});

const resourceRoleSchema = oneOf<ResourceRole>()(
  "entity",
  "child",
  "monitor",
  "stats",
  "reference",
);

const resourceParentSchema = z.strictObject({
  resource: z.string().min(1),
  field: z.string().min(1).optional(),
  key: z.string().min(1).optional(),
} satisfies ShapeOf<ResourceParent>);

const resourceLinkSchema = z
  .strictObject({
    ...linkShape,
    label: z.string().min(1),
    placement: z
      .array(oneOf<NonNullable<ResourceLinkDef["placement"]>[number]>()("record", "row"))
      .min(1)
      .optional(),
    icon: z.string().min(1).optional(),
    variant: oneOf<NonNullable<ResourceLinkDef["variant"]>>()("text", "button").optional(),
  })
  .refine(oneTarget, ONE_TARGET);

const resourceDefSchema = z.strictObject({
  name: z.string(),
  label: z.string(),
  path: z.string(),
  idField: z.string(),
  key: z
    .array(z.string().min(1))
    .refine((names) => new Set(names).size === names.length, "Key fields must be unique")
    .optional(),
  titleField: z.string().min(1).optional(),
  imageField: z.string().min(1).optional(),
  links: z.array(resourceLinkSchema).optional(),
  description: z.string().min(1).optional(),
  empty: emptyCopySchema.optional(),
  noun: nounSchema.optional(),
  url: listUrlSchema.optional(),
  origin: oneOf<ResourceOrigin>()("openapi", "code", "probe", "manual").optional(),
  kind: oneOf<ResourceKind>()("records", "report").optional(),
  role: resourceRoleSchema.optional(),
  parent: resourceParentSchema.optional(),
  access: resourceAccessSchema.optional(),
  search: z.boolean().optional(),
  listing: listingSchema.optional(),
  fields: z.array(fieldDefSchema),
  hiddenPaths: z.array(z.string().min(1)).optional(),
  hiddenRelations: z.array(z.string().min(1)).optional(),
  hiddenOwnRelations: z.array(z.string().min(1)).optional(),
  relations: z.array(relationDefSchema).optional(),
  relationSettings: z.record(z.string(), relationSettingsSchema).optional(),
  bulk: bulkSettingsSchema.optional(),
  globalSearch: globalSearchSchema.optional(),
  views: z.array(globalViewSchema).optional(),
  validation: validationSettingsSchema.optional(),
  writes: writesSchema.optional(),
  confirmDelete: deleteCopySchema.optional(),
  refresh: refreshSchema.optional(),
  reorder: reorderSchema.optional(),
  operations: operationsSchema,
} satisfies ShapeOf<ResourceDef>);

const operationParamSchema = z.strictObject({
  name: z.string(),
  in: oneOf<OperationParam["in"]>()("path", "query", "header"),
  required: z.boolean(),
  style: oneOf<ParamStyle>()("form", "spaceDelimited", "pipeDelimited", "deepObject").optional(),
  explode: z.boolean().optional(),
  key: z.string().min(1).optional(),
  field: fieldDefSchema,
} satisfies ShapeOf<OperationParam>);

const operationErrorsSchema = z.record(
  z.string().regex(/^\d{3}(?::.+)?$/),
  z.union([
    z.string().min(1),
    z.strictObject({
      message: z.string().min(1),
      reload: z.boolean().optional(),
      reloadLabel: z.string().min(1).optional(),
      success: z.boolean().optional(),
      field: z.string().min(1).optional(),
    }),
  ]),
);

const submitWhenSchema = z.union([
  oneOf<Exclude<SubmitWhen, object>>()("valid", "changed"),
  z.strictObject({ when: ruleSchema }),
]) satisfies z.ZodType<SubmitWhen>;

const errorSummarySchema = oneOf<NonNullable<OperationDef["errorSummary"]>>()("submit", "server");

const refetchDelaysSchema = z.array(z.number().int().nonnegative()).min(1);

const actionFactsSchema = z
  .array(
    z.strictObject({
      label: z.string().min(1),
      value: z.string().min(1),
      aside: z.string().min(1).optional(),
    }),
  )
  .min(1);

const actionConfirmSchema = z.strictObject({
  title: z.string(),
  titleTranslation: z
    .strictObject({ key: z.string().min(1), params: z.record(z.string(), z.string()) })
    .optional(),
  body: z.string().optional(),
  typeToConfirm: z.string().optional(),
  preview: z.string().min(1).optional(),
  submit: z.string().min(1).optional(),
  pending: z.string().min(1).optional(),
  facts: actionFactsSchema.optional(),
  factsLayout: oneOf<NonNullable<ActionConfirm["factsLayout"]>>()("rows", "stacked").optional(),
  closeOnError: z.boolean().optional(),
} satisfies ShapeOf<ActionConfirm>);

const actionInputSchema = z.record(
  z.string().min(1),
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string()).min(1)]),
);

const formWidthSchema = oneOf<NonNullable<OperationDef["formWidth"]>>()("sm", "md", "lg");

const formSectionsSchema = z
  .array(
    z.strictObject({
      title: z.string().min(1).optional(),
      description: z.string().min(1).optional(),
      fields: z.array(z.union([z.string().min(1), z.array(z.string().min(1)).min(2)])).min(1),
    }),
  )
  .min(1);

const operationDefSchema = z.strictObject({
  id: z.string(),
  method: oneOf<OperationDef["method"]>()("get", "post", "put", "patch", "delete"),
  path: z.string(),
  label: z.string(),
  summary: z.string().optional(),
  tags: z.array(z.string()),
  params: z.array(operationParamSchema),
  body: z
    .strictObject({
      contentTypes: z.array(z.string()),
      fields: z.array(fieldDefSchema),
      fieldsByContentType: z.record(z.string(), z.array(fieldDefSchema)),
      required: z.boolean(),
    })
    .optional(),
  resource: z.string().optional(),
  scope: oneOf<OperationDef["scope"]>()("collection", "member", "other"),
  crud: oneOf<NonNullable<OperationDef["crud"]>>()(
    "list",
    "get",
    "create",
    "update",
    "delete",
  ).optional(),
  caution: oneOf<NonNullable<OperationDef["caution"]>>()("destructive", "confirm").optional(),
  validation: operationValidationSchema.optional(),
  download: z.literal(true).optional(),
  errors: operationErrorsSchema.optional(),
  input: actionInputSchema.optional(),
  submitWhen: submitWhenSchema.optional(),
  dirtyHint: z.string().min(1).optional(),
  errorSummary: errorSummarySchema.optional(),
  formWidth: formWidthSchema.optional(),
  sections: formSectionsSchema.optional(),
  confirm: actionConfirmSchema.optional(),
  acknowledge: z
    .strictObject({
      label: z.string().min(1),
      resetOn: z.array(z.string().min(1)).min(1).optional(),
    })
    .optional(),
  refetchAfter: refetchDelaysSchema.optional(),
} satisfies ShapeOf<OperationDef>);

const actionReviewSchema = z.strictObject({
  title: z.string().min(1).optional(),
  body: z.string().min(1).optional(),
  bodyWhen: z.array(z.strictObject({ when: ruleSchema, text: z.string().min(1) })).optional(),
  values: z
    .record(
      z.string().min(1),
      z.strictObject({ sum: z.array(z.string().min(1)).min(1), abs: z.boolean().optional() }),
    )
    .optional(),
  checks: z
    .array(
      z.strictObject({
        when: ruleSchema,
        message: z.string().min(1),
        field: z.string().min(1).optional(),
      }),
    )
    .optional(),
  notices: z.array(z.strictObject({ when: ruleSchema, text: z.string().min(1) })).optional(),
  facts: actionFactsSchema.optional(),
  submit: z.string().min(1).optional(),
  fresh: z.boolean().optional(),
} satisfies ShapeOf<ActionReview>);

const actionSafetyShape = {
  review: actionReviewSchema.optional(),
  idempotencyKey: z
    .strictObject({ field: z.string().min(1), prefix: z.string().optional() })
    .optional(),
  conflict: z
    .strictObject({
      lookup: z.string().min(1),
      query: z.record(z.string().min(1), z.string().min(1)).optional(),
      items: z.string().min(1).optional(),
      where: ruleSchema.optional(),
      match: z.array(z.string().min(1)).min(1),
      found: z.string().min(1).optional(),
      mismatch: z.string().min(1).optional(),
      missing: z.string().min(1).optional(),
      unresolved: z.strictObject({ when: ruleSchema, text: z.string().min(1) }).optional(),
    })
    .optional(),
  lockAfterAmbiguous: z.array(z.string().min(1)).min(1).optional(),
} satisfies Partial<ShapeOf<OperationOverride>>;

const actionBehaviorShape = {
  ...actionSafetyShape,
  input: actionInputSchema.optional(),
  items: z.string().min(1).optional(),
  params: z.record(z.string().min(1), z.strictObject({ resource: z.string().min(1) })).optional(),
  result: z
    .strictObject({
      path: z.string().min(1).optional(),
      copy: z.boolean().optional(),
      once: z.boolean().optional(),
      title: z.string().min(1).optional(),
      description: z.string().min(1).optional(),
      warning: z
        .strictObject({ title: z.string().min(1), body: z.string().min(1).optional() })
        .optional(),
      done: z.string().min(1).optional(),
    })
    .optional(),
  redirect: z
    .strictObject({
      from: z.string().min(1).optional(),
      returnParam: z.string().min(1).optional(),
    })
    .optional(),
  disabledWhen: ruleSchema.optional(),
  disabledReason: z.string().min(1).optional(),
} satisfies Partial<ShapeOf<OperationOverride>>;

const fieldOverrideSchema = fieldDefSchema
  .omit({ name: true, relation: true })
  .partial()
  .extend({ relation: relationSchema.nullable().optional() });

const successLinkSchema = z.strictObject({
  label: z.string().min(1),
  href: z.string().min(1),
});

const actionVariantSchema = z.strictObject({
  label: z.string().min(1),
  hint: z.string().min(1).optional(),
  input: actionInputSchema.optional(),
  visibleWhen: ruleSchema.optional(),
  disabledWhen: ruleSchema.optional(),
  disabledReason: z.string().min(1).optional(),
  destructive: z.boolean().optional(),
  confirm: actionConfirmSchema.optional(),
  successMessage: z.union([z.string(), z.literal(false)]).optional(),
  successLink: successLinkSchema.optional(),
  fields: z.record(z.string(), fieldOverrideSchema.omit({ relation: true })).optional(),
  ...actionSafetyShape,
});

const operationOverrideSchema = z.strictObject({
  label: z.string().optional(),
  refetchAfter: refetchDelaysSchema.optional(),
  resource: z.string().min(1).optional(),
  scope: oneOf<OperationDef["scope"]>()("collection", "member", "other").optional(),
  hidden: z.boolean().optional(),
  placement: z
    .array(oneOf<ActionPlacement>()("list", "row", "detail", "menu", "bulk"))
    .refine((values) => new Set(values).size === values.length, "Placements must be unique")
    .optional(),
  destructive: z.boolean().optional(),
  confirm: actionConfirmSchema.optional(),
  visibleWhen: ruleSchema.optional(),
  successMessage: z.union([z.string(), z.literal(false)]).optional(),
  successLink: successLinkSchema.optional(),
  menu: z.string().min(1).optional(),
  menuHeading: z.string().min(1).optional(),
  validation: operationValidationSchema.optional(),
  fields: z.record(z.string(), fieldOverrideSchema).optional(),
  variants: z.array(actionVariantSchema).min(1).optional(),
  placements: z
    .array(
      z.strictObject({
        resource: z.string().min(1),
        placement: z
          .array(oneOf<ActionPlacement>()("list", "row", "detail", "menu", "bulk"))
          .min(1)
          .optional(),
        input: actionInputSchema.optional(),
        variants: z.array(actionVariantSchema).min(1).optional(),
      }),
    )
    .min(1)
    .optional(),
  errors: operationErrorsSchema.optional(),
  form: z
    .strictObject({
      order: z.array(z.string().min(1)).optional(),
      submitWhen: submitWhenSchema.optional(),
      dirtyHint: z.string().min(1).optional(),
      errorSummary: errorSummarySchema.optional(),
      width: formWidthSchema.optional(),
      sections: formSectionsSchema.optional(),
    })
    .optional(),
  acknowledge: z
    .union([
      z.string().min(1),
      z.strictObject({
        label: z.string().min(1),
        resetOn: z.array(z.string().min(1)).min(1).optional(),
      }),
    ])
    .optional(),
  ...actionBehaviorShape,
} satisfies ShapeOf<OperationOverride>);

const dataSourceKindSchema = z.string().min(1);

const dataSourceSchema = z
  .strictObject({
    kind: dataSourceKindSchema,
    baseUrl: z.string(),
    specUrl: z.string().optional(),
  } satisfies ShapeOf<DataSource>)
  .superRefine((source, ctx) => {
    const problem = dataSourceProblem(source);
    if (problem !== undefined)
      ctx.addIssue({ code: "custom", message: problem, path: ["specUrl"] });
  });

const documentDefSchema = z.strictObject({
  name: z.string().min(1),
  label: z.string(),
  read: z.string().min(1),
  write: z.string().min(1).optional(),
  actions: z.array(z.string().min(1)).default([]),
  itemPath: z.string().min(1).optional(),
} satisfies ShapeOf<DocumentDef>);

const documentOverrideSchema = z.strictObject({
  label: z.string().optional(),
  read: z.string().min(1).optional(),
  write: z.string().min(1).optional(),
  actions: z.array(z.string().min(1)).optional(),
  itemPath: z.string().min(1).optional(),
} satisfies ShapeOf<DocumentOverride>);

export const generatedConfigSchema = z.strictObject({
  version: z.literal(1),
  dataSource: dataSourceSchema,
  resources: z.array(resourceDefSchema),
  operations: z.array(operationDefSchema).default([]),
  documents: z.array(documentDefSchema).optional(),
} satisfies ShapeOf<GeneratedConfig>);

const relationOverrideSchema = z.strictObject({
  label: z.string().optional(),
  hidden: z.boolean().optional(),
  columns: z.array(z.string().min(1)).optional(),
  showEmpty: z.boolean().optional(),
  filters: z.boolean().optional(),
  search: z.boolean().optional(),
  inline: z.boolean().optional(),
  pageSize: z.number().int().positive().optional(),
  moreLabel: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  empty: emptyCopySchema.optional(),
  param: z.string().min(1).optional(),
  url: listUrlSchema.optional(),
} satisfies ShapeOf<RelationOverride>);

const resourceOverrideSchema = z.strictObject({
  label: z.string().optional(),
  kind: oneOf<ResourceKind>()("records", "report").optional(),
  role: resourceRoleSchema.optional(),
  parent: resourceParentSchema.optional(),
  access: resourceAccessSchema.optional(),
  idField: z.string().optional(),
  titleField: z.string().min(1).optional(),
  imageField: z.string().min(1).optional(),
  links: z.array(resourceLinkSchema).optional(),
  description: z.string().min(1).optional(),
  empty: emptyCopySchema.optional(),
  noun: nounSchema.optional(),
  url: listUrlSchema.optional(),
  search: z.boolean().optional(),
  fields: z.record(z.string(), fieldOverrideSchema).optional(),
  hiddenFields: z.array(z.string()).optional(),
  listing: listingSchema.extend({ unset: z.array(listingSchema.keyof()).optional() }).optional(),
  relations: z.record(z.string(), relationOverrideSchema).optional(),
  operations: operationsSchema.partial().optional(),
  bulk: bulkSettingsSchema.optional(),
  globalSearch: globalSearchSchema.optional(),
  views: z.array(globalViewSchema).optional(),
  validation: validationSettingsSchema.optional(),
  writes: writesSchema.optional(),
  confirmDelete: deleteCopySchema.optional(),
  refresh: refreshSchema.optional(),
  reorder: reorderSchema.optional(),
} satisfies ShapeOf<ResourceOverride>);

type ManualDropped = Record<Exclude<keyof ResourceDef, keyof ManualResource>, true>;
type ManualAdded = ShapeOf<Omit<ManualResource, keyof ResourceDef>>;

const manualResourceSchema = resourceDefSchema
  .omit({ name: true, origin: true } satisfies ManualDropped)
  .extend({
    hiddenFields: z.array(z.string()).optional(),
  } satisfies ManualAdded) satisfies z.ZodType<ManualResource>;

export function isManualResource(entry: unknown): entry is ManualResource {
  return isRecord(entry) && ("path" in entry || Array.isArray(entry["fields"]));
}

const resourceEntrySchema = z.unknown().transform((value, ctx) => {
  const schema = isManualResource(value) ? manualResourceSchema : resourceOverrideSchema;
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  for (const { message, path } of result.error.issues) {
    ctx.addIssue({ code: "custom", message, path });
  }
  return z.NEVER;
});

export const configOverridesSchema = z.strictObject({
  dataSource: z
    .strictObject({
      kind: dataSourceKindSchema.optional(),
      specUrl: z.string().optional(),
      baseUrl: z.string().optional(),
    })
    .optional(),
  resources: z.record(z.string(), resourceEntrySchema).optional(),
  operations: z.record(z.string(), operationOverrideSchema).optional(),
  documents: z.record(z.string(), documentOverrideSchema).optional(),
  exclude: z.array(z.string()).optional(),
  order: z
    .array(z.string().min(1))
    .refine((names) => new Set(names).size === names.length, "Resource names must be unique")
    .optional(),
} satisfies ShapeOf<ConfigOverrides>);
