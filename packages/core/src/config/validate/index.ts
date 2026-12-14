import type { DataAdapter } from "../../adapter/types.js";
import type {
  ActionDef,
  FieldLink,
  OperationDef,
  OptionSource,
  PickSource,
  FieldDef,
  ResourceDef,
  SavedView,
  Rule,
  RuleCondition,
} from "../../model/index.js";
import { BULK_KINDS, lookupBulkOperation } from "../../operations/native-bulk.js";
import { compilePattern } from "../../internal/compile-pattern.js";
import { isManualResource } from "../schema.js";
import type {
  ConfigOverrides,
  ConfigIssue,
  ConfigIssueCode,
  GeneratedConfig,
  ResolvedConfig,
  ResourceOverride,
} from "../types.js";
import { FILTER_OPS } from "../../model/index.js";
import { filterValueIssue } from "../../query/url-value.js";
import { relativeMoment } from "../../rules/compare.js";
import { MAX_RULE_DEPTH } from "../../rules/evaluate.js";
import { isIsoDateString } from "../../internal/iso-date.js";
import { globalSearchIssues } from "./global-search.js";
import { validateBodyFields, validateFieldMetadata } from "./field-metadata.js";
import { invertedIssues } from "./inverted.js";
import { eachDependsOn, optionDependencies } from "./option-dependency.js";
import { reactiveIssues } from "./reactive.js";
import { operationValidationIssues, resourceValidationIssues } from "./validation.js";
import { hasColumnPath } from "./view-columns.js";
import { hasPath, pathCandidates, suggestion } from "./overrides.js";
import { templatePaths, unknownFilters } from "../../rules/template.js";
import { oneValueIssues } from "./one-value.js";

const RULE_KEYS = ["visibleWhen", "disabledWhen", "requiredWhen"] as const;
const RESERVED_FIELD_NAMES = new Set(["__proto__"]);

type OperationSource = Extract<OptionSource, { kind: "operation" }>;
type ResourceSource = Extract<OptionSource, { kind: "resource" }>;

interface Context {
  resourceName: string;
  fieldName: string;
  fieldNames: Set<string>;
  parentFieldNames?: ReadonlySet<string>;
  scopes?: readonly string[];
  issues: ConfigIssue[];
}

interface Catalog {
  resources: readonly ResourceDef[];
  operations: ReadonlyMap<string, OperationDef>;
}

function report(ctx: Context, code: ConfigIssueCode, path: string, message: string): void {
  ctx.issues.push({ code, resource: ctx.resourceName, field: ctx.fieldName, path, message });
}

function isOrderingValue(value: unknown): boolean {
  return typeof value === "number" || isIsoDateString(value) || relativeMoment(value) !== undefined;
}

function conditionValueProblem(rule: RuleCondition): string | undefined {
  switch (rule.op) {
    case "eq":
    case "neq":
      return rule.value === undefined ? `Operator "${rule.op}" requires a value` : undefined;
    case "in":
    case "notIn":
      return Array.isArray(rule.value)
        ? undefined
        : `Operator "${rule.op}" requires an array value`;
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return isOrderingValue(rule.value)
        ? undefined
        : `Operator "${rule.op}" requires a number, an ISO date or now with an offset`;
    case "startsWith":
      return typeof rule.value === "string"
        ? undefined
        : `Operator "${rule.op}" requires a string value`;
    case "matches":
      return typeof rule.value === "string" && compilePattern(rule.value) !== undefined
        ? undefined
        : `Operator "${rule.op}" requires a valid regular expression`;
    case "empty":
    case "notEmpty":
    case "some":
      return undefined;
  }
}

const RULE_PATH = /^([^.[\]]+)(?:\[\])?(?:\.|$)/;

const PICKED = "$picked.";
const CHOICE = "$choice.";
const PARENT = "$parent.";
const NEGATIVE = "-";
const REVIEW_SCOPES = ["$form.", "$review.", "$found.", "$record."];
const COUNT = "#";

function ruleHead(field: string): string {
  const picked = field.startsWith(PICKED) ? field.slice(PICKED.length) : field;
  const own = picked.startsWith(COUNT) ? picked.slice(COUNT.length) : picked;
  return RULE_PATH.exec(own)?.[1] ?? own;
}

function knownPath(name: string, ctx: Context): boolean {
  if (name.startsWith(CHOICE) || ctx.scopes?.some((scope) => name.startsWith(scope)) === true)
    return true;
  const parent = name.startsWith(PARENT) ? name.slice(PARENT.length) : undefined;
  if (parent !== undefined && ctx.parentFieldNames === undefined) return true;
  const names = parent === undefined ? ctx.fieldNames : ctx.parentFieldNames;
  const own = parent ?? name;
  return names !== undefined && (names.has(own) || names.has(ruleHead(own)));
}

function checkPath(name: string, path: string, ctx: Context): void {
  if (!knownPath(name, ctx))
    report(ctx, "rule.unknownField", path, `Rule references unknown field "${name}"`);
}

function checkCondition(rule: RuleCondition, path: string, ctx: Context): void {
  for (const name of [rule.field, ...(rule.valueField === undefined ? [] : [rule.valueField])])
    checkPath(name, path, ctx);
  const problem = rule.valueField === undefined ? conditionValueProblem(rule) : undefined;
  if (problem !== undefined) report(ctx, "rule.invalidValue", path, problem);
}

function walkRule(rule: Rule, path: string, depth: number, ctx: Context): void {
  if (depth > MAX_RULE_DEPTH) {
    report(ctx, "rule.tooDeep", path, `Rule nesting exceeds ${MAX_RULE_DEPTH} levels`);
    return;
  }
  if ("all" in rule) {
    rule.all.forEach((child, i) => walkRule(child, `${path}.all[${i}]`, depth + 1, ctx));
    return;
  }
  if ("any" in rule) {
    rule.any.forEach((child, i) => walkRule(child, `${path}.any[${i}]`, depth + 1, ctx));
    return;
  }
  if ("not" in rule) {
    walkRule(rule.not, `${path}.not`, depth + 1, ctx);
    return;
  }
  checkCondition(rule, path, ctx);
}

function checkTargetField(
  target: ResourceDef,
  name: string | undefined,
  path: string,
  ctx: Context,
): void {
  if (name === undefined || target.fields.some((f) => f.name === name)) return;
  report(
    ctx,
    "options.unknownField",
    path,
    `Field "${name}" does not exist on resource "${target.name}"`,
  );
}

function checkResourceSource(
  source: ResourceSource,
  path: string,
  ctx: Context,
  catalog: Catalog,
): void {
  const target = catalog.resources.find((r) => r.name === source.resource);
  if (target === undefined) {
    report(
      ctx,
      "options.unknownResource",
      path,
      `Option source references unknown resource "${source.resource}"`,
    );
    return;
  }
  checkTargetField(target, source.valueField, `${path}.valueField`, ctx);
  checkTargetField(target, source.labelField, `${path}.labelField`, ctx);
  for (const { filterField } of eachDependsOn(source.dependsOn))
    checkTargetField(target, filterField, `${path}.dependsOn.filterField`, ctx);
}

function checkOperationSource(
  source: OperationSource,
  path: string,
  ctx: Context,
  catalog: Catalog,
): void {
  const operation = catalog.operations.get(source.operationId);
  if (operation === undefined) {
    report(
      ctx,
      "options.unknownOperation",
      path,
      `Option source references unknown operation "${source.operationId}"`,
    );
    return;
  }
  for (const { param } of eachDependsOn(source.dependsOn)) {
    if (operation.params.some((p) => p.name === param)) continue;
    report(
      ctx,
      "options.unknownParam",
      `${path}.dependsOn.param`,
      `Param "${param}" does not exist on operation "${operation.id}"`,
    );
  }
}

function checkDependsOnField(source: OptionSource, path: string, ctx: Context): void {
  for (const dependency of optionDependencies(source)) {
    if (ctx.fieldNames.has(dependency.field)) continue;
    report(
      ctx,
      "options.unknownDependency",
      `${path}.${dependency.suffix}`,
      `${dependency.suffix} references unknown field "${dependency.named}"`,
    );
  }
}

function checkOptions(source: OptionSource, path: string, ctx: Context, catalog: Catalog): void {
  switch (source.kind) {
    case "resource":
      checkResourceSource(source, path, ctx, catalog);
      break;
    case "operation":
      checkOperationSource(source, path, ctx, catalog);
      break;
    case "static":
    case "meta":
    case "record":
      break;
  }
  checkDependsOnField(source, path, ctx);
}

function checkPick(source: PickSource, path: string, ctx: Context, catalog: Catalog): void {
  const operation = catalog.operations.get(source.operationId);
  if (operation === undefined) {
    report(
      ctx,
      "options.unknownOperation",
      `${path}.operationId`,
      `Pick source references unknown operation "${source.operationId}"`,
    );
    return;
  }
  const from = source.from;
  if (from !== undefined && !catalog.resources.some((r) => r.name === from.resource)) {
    report(
      ctx,
      "options.unknownResource",
      `${path}.from.resource`,
      `Pick source references unknown resource "${from.resource}"`,
    );
  }
  const param = from?.param ?? source.search;
  if (param === undefined || operation.params.some((p) => p.name === param)) return;
  report(
    ctx,
    "options.unknownParam",
    `${path}.${from === undefined ? "search" : "from.param"}`,
    `Param "${param}" does not exist on operation "${operation.id}"`,
  );
}

function checkPattern(field: FieldDef, path: string, ctx: Context): void {
  const pattern = field.constraints?.pattern;
  if (pattern === undefined || compilePattern(pattern) !== undefined) return;
  report(
    ctx,
    "field.invalidPattern",
    path,
    `Pattern "${pattern}" is not a valid regular expression`,
  );
}

function checkFieldName(field: FieldDef, path: string, ctx: Context): void {
  if (!RESERVED_FIELD_NAMES.has(field.name)) return;
  report(
    ctx,
    "field.reservedName",
    path,
    `Field name "${field.name}" is reserved and cannot be used in forms`,
  );
}

function checkLink(link: FieldLink, path: string, ctx: Context, catalog: Catalog): void {
  if (link.when !== undefined) walkRule(link.when, `${path}.when`, 1, ctx);
  const route = link.to;
  if (route === undefined) return;
  const target = catalog.resources.find((resource) => resource.name === route.resource);
  if (target === undefined) {
    report(
      ctx,
      "link.unknownTarget",
      `${path}.to.resource`,
      `Link points at unknown resource "${route.resource}"`,
    );
    return;
  }
  if (route.id !== undefined) return;
  for (const name of Object.keys(route.filters ?? {})) {
    if (target.fields.some((field) => field.name === name)) continue;
    report(
      ctx,
      "link.unknownTarget",
      `${path}.to.filters.${name}`,
      `Link filters "${target.name}" by unknown field "${name}"`,
    );
  }
}

function secondaryTemplates(
  key: string,
  secondary: FieldDef["secondary"],
): readonly (readonly [string, string | undefined])[] {
  return typeof secondary === "object"
    ? secondary.map((line, index) => [`${key}[${index}]`, line] as const)
    : [[key, secondary]];
}

function fieldTemplates(field: FieldDef): readonly (readonly [string, string | undefined])[] {
  const derive = field.derive;
  const link = typeof field.link === "object" ? field.link : undefined;
  return [
    ...(derive !== undefined && "template" in derive
      ? [["derive.template", derive.template] as const]
      : []),
    ...(derive !== undefined && "cases" in derive
      ? [
          ...derive.cases.map(
            (entry, index) => [`derive.cases[${index}].value`, entry.value] as const,
          ),
          ["derive.otherwise", derive.otherwise] as const,
        ]
      : []),
    ...secondaryTemplates("secondary", field.secondary),
    ...secondaryTemplates("surfaces.list.secondary", field.surfaces?.list?.secondary),
    ...secondaryTemplates("surfaces.record.secondary", field.surfaces?.record?.secondary),
    ["emptyText", field.emptyText],
    ["emptyHint", field.emptyHint],
    ["picker.label", field.picker?.label],
    [
      "options.descriptionField",
      field.options?.kind === "static" ? undefined : field.options?.descriptionField,
    ],
    ["link.label", link?.label],
  ];
}

function checkTemplates(field: FieldDef, base: string, ctx: Context): void {
  for (const [key, template] of fieldTemplates(field))
    for (const filter of unknownFilters(template ?? ""))
      report(
        ctx,
        "template.unknownFilter",
        `${base}.${key}`,
        `Template uses unknown filter "${filter}"`,
      );
}

function checkField(
  field: FieldDef,
  ctx: Context,
  catalog: Catalog,
  base = `resources.${ctx.resourceName}.fields.${field.name}`,
): void {
  checkFieldName(field, base, ctx);
  checkPattern(field, `${base}.constraints.pattern`, ctx);
  checkTemplates(field, base, ctx);
  for (const key of RULE_KEYS) {
    const rule = field[key];
    if (rule) walkRule(rule, `${base}.${key}`, 1, ctx);
  }
  field.tones?.forEach((tone, index) =>
    walkRule(tone.when, `${base}.tones[${index}].when`, 1, ctx),
  );
  field.constraintsWhen?.forEach((entry, index) =>
    walkRule(entry.when, `${base}.constraintsWhen[${index}].when`, 1, ctx),
  );
  field.descriptionWhen?.forEach((entry, index) =>
    walkRule(entry.when, `${base}.descriptionWhen[${index}].when`, 1, ctx),
  );
  if (field.options) checkOptions(field.options, `${base}.options`, ctx, catalog);
  const filterOptions = field.surfaces?.filter?.options;
  if (filterOptions !== undefined)
    checkOptions(filterOptions, `${base}.surfaces.filter.options`, ctx, catalog);
  if (typeof field.link === "object") checkLink(field.link, `${base}.link`, ctx, catalog);
  field.pick?.forEach((source, index) => checkPick(source, `${base}.pick[${index}]`, ctx, catalog));
  if (field.fields !== undefined) {
    const nested = { ...ctx, fieldNames: new Set(field.fields.map((child) => child.name)) };
    for (const child of field.fields)
      checkField(child, nested, catalog, `${base}.fields.${child.name}`);
  }
  if (field.items !== undefined) {
    checkField(field.items, { ...ctx, fieldNames: new Set() }, catalog, `${base}.items`);
  }
}

function actionFields(
  action: ActionDef,
  operation: OperationDef,
  resources: readonly ResourceDef[],
): readonly FieldDef[] {
  const resource = resources.find((r) => r.name === (action.resource ?? operation.resource));
  return resource?.fields ?? operation.body?.fields ?? [];
}

function parentFieldNames(resourceName: string, resources: readonly ResourceDef[]): Set<string> {
  return new Set(
    resources
      .filter((parent) => parent.relations?.some((relation) => relation.resource === resourceName))
      .flatMap((parent) => parent.fields.map((field) => field.name)),
  );
}

function checkReview(review: ActionDef["review"], base: string, ctx: Context): void {
  if (review === undefined) return;
  const scoped = { ...ctx, scopes: REVIEW_SCOPES };
  for (const [name, value] of Object.entries(review.values ?? {}))
    for (const term of value.sum)
      checkPath(
        term.startsWith(NEGATIVE) ? term.slice(NEGATIVE.length) : term,
        `${base}.values.${name}`,
        scoped,
      );
  const rules = [
    ["bodyWhen", review.bodyWhen],
    ["checks", review.checks],
    ["notices", review.notices],
  ] as const;
  for (const [key, entries] of rules)
    entries?.forEach((entry, index) =>
      walkRule(entry.when, `${base}.${key}[${index}].when`, 1, scoped),
    );
}

function checkAction(
  action: ActionDef,
  operation: OperationDef,
  resources: readonly ResourceDef[],
  operations: ReadonlyMap<string, OperationDef>,
  issues: ConfigIssue[],
): void {
  const fieldNames = new Set(actionFields(action, operation, resources).map((f) => f.name));
  const resourceName = action.resource ?? operation.resource ?? "";
  const ctx: Context = {
    resourceName,
    fieldName: "",
    fieldNames,
    parentFieldNames: parentFieldNames(resourceName, resources),
    issues,
  };
  const base = `actions.${action.operationId}`;
  if (
    action.resource !== undefined &&
    action.resource !== operation.resource &&
    !resources.some((resource) => resource.name === action.resource)
  ) {
    report(
      ctx,
      "action.unknownResource",
      `${base}.resource`,
      `Resource "${action.resource}" does not exist`,
    );
    return;
  }
  const lookup = action.conflict?.lookup;
  if (lookup !== undefined && !operations.has(lookup))
    report(
      ctx,
      "action.unknownOperation",
      `${base}.conflict.lookup`,
      `Conflict lookup references unknown operation "${lookup}"`,
    );
  if (action.visibleWhen !== undefined) walkRule(action.visibleWhen, `${base}.visibleWhen`, 1, ctx);
  if (action.disabledWhen !== undefined)
    walkRule(action.disabledWhen, `${base}.disabledWhen`, 1, ctx);
  checkReview(action.review, `${base}.review`, ctx);
  for (const [param, source] of Object.entries(action.params ?? {})) {
    if (resources.some((resource) => resource.name === source.resource)) continue;
    report(
      ctx,
      "options.unknownResource",
      `${base}.params.${param}.resource`,
      `Resource "${source.resource}" does not exist`,
    );
  }
}

function checkResourceRules(resource: ResourceDef, ctx: Context, catalog: Catalog): void {
  const base = `resources.${resource.name}`;
  resource.links?.forEach((link, index) =>
    checkLink(link, `${base}.links[${index}]`, ctx, catalog),
  );
  const selectable = resource.bulk?.selectableWhen;
  if (selectable !== undefined) walkRule(selectable, `${base}.bulk.selectableWhen`, 1, ctx);
  const refreshing = resource.refresh?.while;
  if (refreshing !== undefined) walkRule(refreshing, `${base}.refresh.while`, 1, ctx);
}

function checkBulkOperations(
  resource: ResourceDef,
  operations: readonly OperationDef[],
  issues: ConfigIssue[],
): void {
  for (const kind of BULK_KINDS) {
    const lookup = lookupBulkOperation(resource, operations, kind);
    if (lookup.kind !== "invalid") continue;
    const path = `resources.${resource.name}.bulk.${kind}OperationId`;
    issues.push(resourceIssue("bulk.invalidOperation", resource.name, path, lookup.message));
  }
}

function checkWrites(
  resource: ResourceDef,
  operations: readonly OperationDef[],
  issues: ConfigIssue[],
): void {
  const known = new Set(operations.map((operation) => operation.id));
  const fields = new Set(resource.fields.map((field) => field.name));
  const base = `resources.${resource.name}.writes`;
  if (resource.reorder !== undefined && !known.has(resource.reorder.operation))
    issues.push(
      resourceIssue(
        "writes.unknownOperation",
        resource.name,
        `resources.${resource.name}.reorder.operation`,
        `Operation "${resource.reorder.operation}" does not exist`,
      ),
    );
  const operation = (id: string, path: string) => {
    if (known.has(id)) return;
    issues.push(
      resourceIssue("writes.unknownOperation", resource.name, path, `Unknown operation "${id}"`),
    );
  };
  const field = (name: string, path: string) => {
    if (fields.has(name)) return;
    issues.push(
      resourceIssue("writes.unknownField", resource.name, path, `Unknown field "${name}"`),
    );
  };
  const { create, transitions = [] } = resource.writes ?? {};
  if (create !== undefined) {
    operation(create.operation, `${base}.create.operation`);
    for (const name of Object.keys(create.input ?? {})) field(name, `${base}.create.input.${name}`);
  }
  transitions.forEach((transition, i) => {
    const path = `${base}.transitions[${i}]`;
    field(transition.field, `${path}.field`);
    operation(transition.operation, `${path}.operation`);
    if (transition.bulk !== undefined)
      operation(transition.bulk.operation, `${path}.bulk.operation`);
  });
}

function resourceIssue(
  code: ConfigIssueCode,
  resource: string,
  path: string,
  message: string,
): ConfigIssue {
  return { code, resource, field: "", path, message };
}

function parentIssues(
  resource: ResourceDef,
  resources: readonly ResourceDef[],
): readonly ConfigIssue[] {
  const parent = resource.parent;
  if (parent === undefined) return [];
  const base = `resources.${resource.name}.parent`;
  if (!resources.some((candidate) => candidate.name === parent.resource))
    return [
      resourceIssue(
        "settings.unknownResource",
        resource.name,
        `${base}.resource`,
        `parent names unknown resource "${parent.resource}"`,
      ),
    ];
  const owner = resources.find((candidate) => candidate.name === parent.resource);
  const unknownField =
    parent.field !== undefined && !resource.fields.some(({ name }) => name === parent.field);
  const unknownKey =
    parent.key !== undefined && owner?.fields.some(({ name }) => name === parent.key) !== true;
  return [
    ...(unknownField
      ? [
          resourceIssue(
            "resource.unknownField",
            resource.name,
            `${base}.field`,
            `parent.field references unknown field "${String(parent.field)}"`,
          ),
        ]
      : []),
    ...(unknownKey
      ? [
          resourceIssue(
            "resource.unknownField",
            resource.name,
            `${base}.key`,
            `parent.key references unknown field "${String(parent.key)}" of "${parent.resource}"`,
          ),
        ]
      : []),
  ];
}

function checkView(view: SavedView, resource: ResourceDef, issues: ConfigIssue[]): void {
  const base = `resources.${resource.name}.views.${view.id}`;
  const add = (code: ConfigIssueCode, path: string, message: string) =>
    issues.push(resourceIssue(code, resource.name, `${base}${path}`, message));
  if (view.resource !== resource.name) {
    add(
      "view.resourceMismatch",
      ".resource",
      `View resource "${view.resource}" does not match "${resource.name}"`,
    );
  }
  const fieldsByName = new Map(resource.fields.map((f) => [f.name, f]));
  view.query.filters.forEach((filter, i) => {
    const path = `.query.filters[${i}]`;
    const field = fieldsByName.get(filter.field);
    const knownOp = FILTER_OPS.some((op) => op === filter.op);
    if (field === undefined) {
      add(
        "view.unknownFilterField",
        `${path}.field`,
        `View filter references unknown field "${filter.field}"`,
      );
    }
    if (!knownOp) {
      add(
        "view.unknownFilterOperator",
        `${path}.op`,
        `View filter uses unknown operator "${filter.op}"`,
      );
    }
    if (field === undefined || !knownOp) return;
    if (field.filterOps !== undefined && !field.filterOps.includes(filter.op)) {
      add(
        "view.unsupportedFilterOperator",
        `${path}.op`,
        `The API does not filter "${filter.field}" with "${filter.op}"`,
      );
      return;
    }
    const problem = filterValueIssue(field, filter);
    if (problem !== undefined) add("view.invalidFilterValue", `${path}.value`, problem);
  });
  view.query.sort.forEach((sort, i) => {
    const field = fieldsByName.get(sort.field);
    if (field === undefined) {
      add(
        "view.unknownSortField",
        `.query.sort[${i}].field`,
        `View sort references unknown field "${sort.field}"`,
      );
    } else if (field.sortable === false) {
      add(
        "view.unsortableSortField",
        `.query.sort[${i}].field`,
        `The API does not sort by "${sort.field}"`,
      );
    }
  });
  view.columns?.forEach((column, i) => {
    if (hasColumnPath(resource.fields, column)) return;
    add("view.unknownColumn", `.columns[${i}]`, `View column references unknown field "${column}"`);
  });
}

function checkViews(resource: ResourceDef, issues: ConfigIssue[]): void {
  const name = resource.name;
  const seen = new Set<string>();
  let hasDefault = false;
  for (const view of resource.views ?? []) {
    const path = `resources.${name}.views.${view.id}`;
    if (view.isDefault === true) {
      if (hasDefault) {
        const message = "More than one default view";
        issues.push(resourceIssue("view.duplicateDefault", name, `${path}.isDefault`, message));
      }
      hasDefault = true;
    }
    if (seen.has(view.id)) {
      issues.push(resourceIssue("view.duplicateId", name, path, `Duplicate view id "${view.id}"`));
    }
    seen.add(view.id);
    checkView(view, resource, issues);
  }
}

function overrideIssue(code: ConfigIssueCode, name: string, message: string): ConfigIssue {
  return resourceIssue(code, name, `resources.${name}`, message);
}

function backlinks(name: string, resources: readonly ResourceDef[]): string[] {
  return resources.flatMap((child) =>
    child.fields
      .filter(
        (field) =>
          field.type === "relation" &&
          field.relation?.kind === "belongsTo" &&
          "resource" in field.relation &&
          field.relation.resource === name,
      )
      .flatMap((field) => [child.name, `${child.name}_${field.name}`]),
  );
}

function contextLists(resource: ResourceDef, resources: readonly ResourceDef[]): string[] {
  return resource.fields.flatMap((field) => {
    const relation = field.relation;
    if (field.type !== "relation" || relation === undefined || !("resource" in relation)) return [];
    const parent = resources.find((candidate) => candidate.name === relation.resource);
    return parent === undefined
      ? []
      : [
          ...(parent.relations ?? []).flatMap((link) => [link.name, link.resource]),
          ...backlinks(parent.name, resources),
        ];
  });
}

function staleNames(
  name: string,
  entry: ResourceOverride,
  resource: ResourceDef,
  generated: GeneratedConfig | undefined,
  issues: ConfigIssue[],
  inferred: readonly string[],
): void {
  const source = generated?.resources.find((candidate) => candidate.name === name) ?? resource;
  const fields = new Set([
    ...source.fields.map((field) => field.name),
    ...resource.fields.map((field) => field.name),
  ]);
  const relations = new Set([
    ...(source.relations ?? []).map((relation) => relation.name),
    ...(resource.relations ?? []).map((relation) => relation.name),
    ...inferred,
  ]);
  const stale = (
    code: ConfigIssueCode,
    key: string,
    value: string,
    what: string,
    candidates: readonly string[],
  ) => {
    issues.push(
      resourceIssue(
        code,
        name,
        `resources.${name}.${key}.${value}`,
        `Override names ${what} "${value}", which ${name} no longer has${suggestion(value, candidates)}`,
      ),
    );
  };
  for (const field of Object.keys(entry.fields ?? {}))
    if (
      !fields.has(field) &&
      !hasPath(source.fields, field.split(".")) &&
      !hasPath(resource.fields, field.split("."))
    )
      stale("override.unknownField", "fields", field, "field", [...fields]);
  for (const field of entry.hiddenFields ?? [])
    if (generated !== undefined && !hasPath(source.fields, field.split(".")))
      stale("override.unknownField", "hiddenFields", field, "field", pathCandidates(source.fields));
  for (const relation of Object.keys(entry.relations ?? {}))
    if (!relations.has(relation))
      stale("override.unknownRelation", "relations", relation, "relation", [...relations]);
}

function templateNames(template: string | undefined): string[] {
  return templatePaths(template ?? "").map((path) => path.split(/[.[]/)[0] ?? "");
}

function linkNames(link: string | FieldLink | undefined): string[] {
  if (typeof link !== "object") return templateNames(link);
  return [link.href, link.to?.id, ...Object.values(link.to?.filters ?? {})].flatMap(templateNames);
}

function readNames(resource: ResourceDef): ReadonlySet<string> {
  return new Set([
    resource.idField,
    ...(resource.links ?? []).flatMap(linkNames),
    ...(resource.titleField === undefined ? [] : [resource.titleField]),
    ...resource.fields.flatMap((field) => [
      ...(field.money?.currencyField === undefined ? [] : [field.money.currencyField]),
      ...(field.unitField === undefined ? [] : [field.unitField]),
      ...(field.totalField === undefined ? [] : [field.totalField]),
      ...linkNames(field.link),
      ...fieldTemplates(field).flatMap(([, template]) => templateNames(template)),
    ]),
  ]);
}

function hiddenInUse(
  name: string,
  entry: ResourceOverride,
  resource: ResourceDef,
  issues: ConfigIssue[],
): void {
  const read = readNames(resource);
  for (const field of entry.hiddenFields ?? [])
    if (read.has(field))
      issues.push({
        ...resourceIssue(
          "override.hiddenInUse",
          name,
          `resources.${name}.hiddenFields.${field}`,
          `hiddenFields removes "${field}" from every record, but ${name} still reads it (the record id, title, a currency or a template); leave it out of the default view's columns instead`,
        ),
        severity: "warning",
      });
}

function checkOperationOverrides(
  operations: ConfigOverrides["operations"],
  generated: GeneratedConfig,
  issues: ConfigIssue[],
): void {
  const known = new Set(generated.operations.map((operation) => operation.id));
  for (const id of Object.keys(operations ?? {}))
    if (!known.has(id))
      issues.push({
        code: "override.unknownOperation",
        resource: "",
        field: "",
        path: `operations.${id}`,
        message: `Override names operation "${id}", which the schema no longer has${suggestion(id, [...known])}`,
      });
}

function checkResourceOverrides(
  resources: readonly ResourceDef[],
  overrides: ConfigOverrides["resources"],
  exclude: readonly string[],
  issues: ConfigIssue[],
  generated?: GeneratedConfig,
): void {
  const byName = new Map(resources.map((r) => [r.name, r]));
  const excluded = new Set(exclude);
  for (const [name, entry] of Object.entries(overrides ?? {})) {
    const resource = byName.get(name);
    if (resource === undefined) {
      if (!excluded.has(name))
        issues.push(
          overrideIssue("override.unknownResource", name, `Unknown resource override "${name}"`),
        );
    } else if (isManualResource(entry) && resource.origin !== "manual") {
      const message = `Resource ${name} is declared manually and also generated. Add "${name}" to exclude so the manual definition replaces the generated one.`;
      issues.push(overrideIssue("override.duplicateResource", name, message));
    } else if (!isManualResource(entry)) {
      staleNames(name, entry, resource, generated, issues, [
        ...backlinks(name, resources),
        ...contextLists(resource, resources),
      ]);
      hiddenInUse(name, entry, resource, issues);
    }
  }
}

interface ValidateConfigOptions {
  readonly overrides?: ConfigOverrides;
  readonly settings?: Readonly<Record<string, Readonly<Record<string, unknown>> | undefined>>;
  readonly generated?: GeneratedConfig;
  readonly adapter?: Pick<DataAdapter, "capabilities" | "diagnostics">;
}

function settingsIssues(
  resources: readonly ResourceDef[],
  settings: ValidateConfigOptions["settings"],
): ConfigIssue[] {
  const names = new Set(resources.map((resource) => resource.name));
  return Object.entries(settings ?? {}).flatMap(([map, entries]) =>
    Object.keys(entries ?? {}).flatMap((key) => {
      if (names.has(key)) return [];
      const owner = resources.find((resource) =>
        resource.relations?.some((relation) => relation.name === key),
      );
      const relation = owner?.relations?.find((candidate) => candidate.name === key);
      const path = `${map}.${key}`;
      const hint =
        owner === undefined || relation === undefined
          ? ""
          : `; the relation ${owner.name}.${key} lists '${relation.resource}'`;
      return [
        {
          code: "settings.unknownResource" as const,
          resource: key,
          field: "",
          path,
          message: `${path}: no resource '${key}'${hint}`,
          severity: "warning" as const,
        },
      ];
    }),
  );
}

export function validateConfig(
  config: Pick<ResolvedConfig, "resources" | "operations" | "actions">,
  options: ValidateConfigOptions = {},
): readonly ConfigIssue[] {
  const { resources, operations, actions } = config;
  const issues: ConfigIssue[] = settingsIssues(resources, options.settings);
  const catalog: Catalog = {
    resources,
    operations: new Map(operations.map((op) => [op.id, op])),
  };
  for (const resource of resources) {
    if (resource.fields.length === 0)
      issues.push({
        code: "resource.noFields",
        resource: resource.name,
        field: "",
        path: `resources.${resource.name}.fields`,
        message: `Resource "${resource.name}" has no fields, so its pages show nothing. Declare its fields in an override or exclude it.`,
        severity: "warning",
      });
    issues.push(...validateFieldMetadata(resource));
    issues.push(
      ...invertedIssues(
        resource,
        actions,
        (action) => action.resource ?? catalog.operations.get(action.operationId)?.resource,
      ),
    );
    for (const diagnostic of options.adapter?.diagnostics?.(resource) ?? [])
      issues.push(
        resourceIssue("adapter.configuration", resource.name, diagnostic.path, diagnostic.message),
      );
    const fieldNames = new Set(resource.fields.map((f) => f.name));
    const resourceName = resource.name;
    for (const field of resource.fields) {
      checkField(field, { resourceName, fieldName: field.name, fieldNames, issues }, catalog);
    }
    issues.push(...reactiveIssues(resource, catalog.operations));
    issues.push(...resourceValidationIssues(resource, catalog.operations, options.adapter));
    issues.push(...globalSearchIssues(resource, options.adapter));
    issues.push(...oneValueIssues(resource));
    for (const key of ["titleField", "imageField"] as const) {
      const name = resource[key];
      if (name === undefined || fieldNames.has(name.split(".")[0] ?? name)) continue;
      issues.push(
        resourceIssue(
          "resource.unknownField",
          resource.name,
          `resources.${resource.name}.${key}`,
          `${key} references unknown field "${name}"`,
        ),
      );
    }
    issues.push(...parentIssues(resource, catalog.resources));
    checkBulkOperations(resource, operations, issues);
    checkResourceRules(resource, { resourceName, fieldName: "", fieldNames, issues }, catalog);
    checkWrites(resource, operations, issues);
    checkViews(resource, issues);
  }
  for (const operation of operations) {
    issues.push(...operationValidationIssues(operation, catalog.operations));
    const ctx: Context = {
      resourceName: operation.resource ?? "",
      fieldName: "",
      fieldNames: new Set(),
      issues,
    };
    issues.push(
      ...validateBodyFields(operation.id, operation.resource ?? "", operation.body?.fields ?? []),
    );
    for (const field of operation.body?.fields ?? []) {
      field.pick?.forEach((source, index) =>
        checkPick(
          source,
          `operations.${operation.id}.fields.${field.name}.pick[${index}]`,
          ctx,
          catalog,
        ),
      );
    }
  }
  for (const action of actions) {
    const operation = catalog.operations.get(action.operationId);
    if (operation) checkAction(action, operation, resources, catalog.operations, issues);
  }
  checkResourceOverrides(
    resources,
    options.overrides?.resources,
    options.overrides?.exclude ?? [],
    issues,
    options.generated,
  );
  if (options.generated !== undefined)
    checkOperationOverrides(options.overrides?.operations, options.generated, issues);
  return issues;
}
