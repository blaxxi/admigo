import { describe, expectTypeOf, it } from "vitest";
import type {
  ActionDef,
  AdminError,
  BulkResult,
  FieldDef,
  OperationDef,
  Query,
  ResourceDef,
  createAdmin,
  fetchFromAxios,
} from "../src/index.js";
import type {
  ActionConfirm,
  ActionPlacement,
  BulkFailure,
  BulkSettings,
  ComputeOn,
  EnumValue,
  FieldCheck,
  FieldConstraints,
  Filter,
  FilterOp,
  FormValidationSettings,
  GlobalSearchSettings,
  LiveTrigger,
  OperationParam,
  OperationValidation,
  OptionSource,
  Page,
  ParamStyle,
  RelationDef,
  RemoteOptionLoading,
  ResourceOrigin,
  Rule,
  RuleCondition,
  RuleFormat,
  RuleOp,
  RuleSource,
  ServerValidation,
  Sort,
  StaticOption,
  UnionDef,
  UnionVariant,
  ValidationMode,
  ValidationSettings,
} from "../src/model/index.js";
import type { FormIssue, FormIssueCode } from "../src/forms/types.js";
import type { AdminErrorDelivery, AdminErrorKind } from "../src/errors.js";
import type { ConfigIssue } from "../src/index.js";
import type { ConfigIssueCode } from "../src/config/types.js";
import type {
  AxiosLikeInstance,
  AxiosLikeRequestConfig,
  AxiosLikeResponse,
} from "../src/transport/axios.js";

type PublicRule = NonNullable<FieldDef["visibleWhen"]>;
type PublicOptionSource = NonNullable<FieldDef["options"]>;
type PublicAxiosInstance = Parameters<typeof fetchFromAxios>[0];
type PublicValidation = NonNullable<ResourceDef["validation"]>;
type PublicFormatIssue = NonNullable<Parameters<typeof createAdmin>[1]["formatIssue"]>;

describe("public types reach every pruned name", () => {
  it("should_reach_field_types_when_indexing_field_def", () => {
    expectTypeOf<NonNullable<FieldDef["constraints"]>>().toEqualTypeOf<FieldConstraints>();
    expectTypeOf<NonNullable<FieldDef["constraints"]>["minLength"]>().toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf<NonNullable<FieldDef["enumValues"]>[number]>().toEqualTypeOf<EnumValue>();
    expectTypeOf<NonNullable<FieldDef["live"]>>().toEqualTypeOf<LiveTrigger>();
    expectTypeOf<NonNullable<FieldDef["computeOn"]>>().toEqualTypeOf<ComputeOn>();
    expectTypeOf<NonNullable<FieldDef["union"]>>().toEqualTypeOf<UnionDef>();
    expectTypeOf<
      NonNullable<FieldDef["union"]>["variants"][number]
    >().toEqualTypeOf<UnionVariant>();
  });

  it("should_reach_resource_types_when_indexing_resource_def", () => {
    expectTypeOf<NonNullable<ResourceDef["relations"]>[number]>().toEqualTypeOf<RelationDef>();
    expectTypeOf<NonNullable<ResourceDef["origin"]>>().toEqualTypeOf<ResourceOrigin>();
    expectTypeOf<NonNullable<ResourceDef["globalSearch"]>>().toEqualTypeOf<GlobalSearchSettings>();
    expectTypeOf<NonNullable<ResourceDef["bulk"]>>().toEqualTypeOf<BulkSettings>();
  });

  it("should_reach_action_and_bulk_types_when_indexing_action_def_and_bulk_result", () => {
    expectTypeOf<NonNullable<ActionDef["confirm"]>>().toEqualTypeOf<ActionConfirm>();
    expectTypeOf<ActionDef["placement"][number]>().toEqualTypeOf<ActionPlacement>();
    expectTypeOf<BulkResult["failed"][number]>().toEqualTypeOf<BulkFailure>();
  });

  it("should_reach_operation_param_types_when_indexing_operation_def", () => {
    expectTypeOf<OperationDef["params"][number]>().toEqualTypeOf<OperationParam>();
    expectTypeOf<
      NonNullable<OperationDef["params"][number]["style"]>
    >().toEqualTypeOf<ParamStyle>();
  });

  it("should_reach_rule_types_when_indexing_field_rules", () => {
    expectTypeOf<PublicRule>().toEqualTypeOf<Rule>();
    expectTypeOf<Extract<PublicRule, { readonly op: unknown }>>().toEqualTypeOf<RuleCondition>();
    expectTypeOf<Extract<PublicRule, { readonly op: unknown }>["op"]>().toEqualTypeOf<RuleOp>();
  });

  it("should_reach_option_types_when_indexing_field_options", () => {
    type StaticSource = Extract<PublicOptionSource, { readonly kind: "static" }>;
    type ResourceSource = Extract<PublicOptionSource, { readonly kind: "resource" }>;

    expectTypeOf<PublicOptionSource>().toEqualTypeOf<OptionSource>();
    expectTypeOf<StaticSource["options"][number]>().toEqualTypeOf<StaticOption>();
    expectTypeOf<Pick<ResourceSource, keyof RemoteOptionLoading>>().toEqualTypeOf<
      Pick<RemoteOptionLoading, keyof RemoteOptionLoading>
    >();
  });

  it("should_reach_query_parts_when_indexing_query", () => {
    expectTypeOf<Query["filters"][number]>().toEqualTypeOf<Filter>();
    expectTypeOf<Query["filters"][number]["op"]>().toEqualTypeOf<FilterOp>();
    expectTypeOf<Query["sort"][number]>().toEqualTypeOf<Sort>();
    expectTypeOf<Query["page"]>().toEqualTypeOf<Page>();
  });

  it("should_reach_error_types_when_indexing_admin_error", () => {
    expectTypeOf<AdminError["kind"]>().toEqualTypeOf<AdminErrorKind>();
    expectTypeOf<NonNullable<AdminError["delivery"]>>().toEqualTypeOf<AdminErrorDelivery>();
  });

  it("should_reach_validation_types_when_indexing_public_types", () => {
    expectTypeOf<PublicValidation>().toEqualTypeOf<ValidationSettings>();
    expectTypeOf<NonNullable<PublicValidation["mode"]>>().toEqualTypeOf<ValidationMode>();
    expectTypeOf<NonNullable<PublicValidation["server"]>>().toEqualTypeOf<ServerValidation>();
    expectTypeOf<NonNullable<PublicValidation["rules"]>>().toEqualTypeOf<RuleSource>();
    expectTypeOf<NonNullable<PublicValidation["rules"]>["format"]>().toEqualTypeOf<RuleFormat>();
    expectTypeOf<NonNullable<PublicValidation["create"]>>().toEqualTypeOf<FormValidationSettings>();
    expectTypeOf<NonNullable<OperationDef["validation"]>>().toEqualTypeOf<OperationValidation>();
    expectTypeOf<NonNullable<FieldDef["check"]>>().toEqualTypeOf<FieldCheck>();
    expectTypeOf<Parameters<PublicFormatIssue>[0]>().toEqualTypeOf<FormIssue>();
    expectTypeOf<Parameters<PublicFormatIssue>[0]["code"]>().toEqualTypeOf<FormIssueCode>();
  });

  it("should_reach_issue_codes_when_indexing_config_issue", () => {
    expectTypeOf<ConfigIssue["code"]>().toEqualTypeOf<ConfigIssueCode>();
  });

  it("should_reach_axios_like_types_when_reading_fetch_from_axios", () => {
    expectTypeOf<PublicAxiosInstance>().toEqualTypeOf<AxiosLikeInstance>();
    expectTypeOf<
      Parameters<PublicAxiosInstance["request"]>[0]
    >().toEqualTypeOf<AxiosLikeRequestConfig>();
    expectTypeOf<
      Awaited<ReturnType<PublicAxiosInstance["request"]>>
    >().toEqualTypeOf<AxiosLikeResponse>();
  });
});
