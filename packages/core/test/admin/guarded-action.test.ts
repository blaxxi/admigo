import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import { configOverridesSchema } from "../../src/config/schema.js";
import type { OperationDef } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const ADJUST = "accounts.adjust";
const LOOKUP = "accounts.entries";
const ADJUSTMENT = "Adjust credit";
const REFUND = "Record refund";
const KEY_FIELD = "reference";
const KEY_PREFIX = "idem_";
const TYPED_REFUND = "25000000";
const SENT_REFUND = "-25000000";
const NOTE = "Stripe refund";

function money(name: string) {
  return makeField({
    name,
    type: "money",
    money: { scale: "minor", exponent: 6, encoding: "string" },
    constraints: { pattern: "^-?\\d+$" },
  });
}

const BODY = [
  money("deltaMicros"),
  makeField({ name: "note" }),
  makeField({ name: "kind", type: "enum", enumValues: ["adjustment", "refund"] }),
  makeField({ name: KEY_FIELD }),
];

const ADJUST_OPERATION: OperationDef = makeOperation({
  id: ADJUST,
  method: "post",
  path: "/accounts/{id}/adjustments",
  resource: "accounts",
  scope: "member",
  body: {
    contentTypes: ["application/json"],
    fields: BODY,
    fieldsByContentType: { "application/json": BODY },
    required: true,
  },
});

const ACCOUNTS = makeResource({
  name: "accounts",
  path: "/accounts",
  fields: [makeField({ name: "id" }), money("creditMicros"), makeField({ name: "company" })],
});

const REVIEW = {
  body: "Credit goes from {$review.from} to {$review.to}",
  values: {
    from: { sum: ["creditMicros"] },
    to: { sum: ["creditMicros", "$form.deltaMicros"] },
  },
  checks: [
    {
      when: { field: "$review.to", op: "lt", value: 0 },
      field: "deltaMicros",
      message: "Credit can't drop below zero",
    },
  ],
  notices: [{ when: { field: "$review.to", op: "lt", value: 0 }, text: "Requests pause" }],
} as const;

const CONFLICT = {
  lookup: LOOKUP,
  query: { reference: `$form.${KEY_FIELD}` },
  match: ["deltaMicros", "note"],
  found: "Already recorded",
  mismatch: "An earlier attempt recorded {$found.deltaMicros}",
  unresolved: {
    when: { field: "$form.deltaMicros", op: "gt", value: 0 },
    text: "This change might be saved already. Look at the history.",
  },
} as const;

const OVERRIDES: ConfigOverrides = {
  operations: {
    [ADJUST]: {
      review: REVIEW,
      variants: [
        {
          label: ADJUSTMENT,
          input: { kind: "adjustment" },
          idempotencyKey: { field: KEY_FIELD, prefix: KEY_PREFIX },
          conflict: CONFLICT,
          lockAfterAmbiguous: ["deltaMicros"],
        },
        {
          label: REFUND,
          input: { kind: "refund" },
          fields: {
            deltaMicros: { transform: "negate", constraints: { minimum: 0 } },
            [KEY_FIELD]: { required: true },
          },
          lockAfterAmbiguous: ["deltaMicros", KEY_FIELD],
        },
      ],
    },
  },
};

function accounts(overrides: ConfigOverrides = OVERRIDES) {
  const config = resolveConfig(
    makeGenerated({ resources: [ACCOUNTS], operations: [ADJUST_OPERATION] }),
    overrides,
  );
  return { config, admin: createAdmin(config, { adapter: fakeAdapter().adapter }) };
}

describe("guarded money action config", () => {
  it("should_keep_review_key_conflict_and_lock_on_each_variant", () => {
    const { config } = accounts();
    const [adjust, refund] = config.actions.filter((action) => action.operationId === ADJUST);

    expect(adjust).toMatchObject({
      label: ADJUSTMENT,
      review: REVIEW,
      idempotencyKey: { field: KEY_FIELD, prefix: KEY_PREFIX },
      conflict: CONFLICT,
      lockAfterAmbiguous: ["deltaMicros"],
    });
    expect(refund).toMatchObject({ label: REFUND, review: REVIEW });
    expect(refund?.idempotencyKey).toBeUndefined();
    expect(refund?.fields?.["deltaMicros"]).toMatchObject({ transform: "negate" });
  });

  it("should_accept_the_guard_options_in_overrides", () => {
    expect(configOverridesSchema.safeParse(OVERRIDES).success).toBe(true);
  });

  it("should_refuse_a_conflict_without_fields_to_match", () => {
    const broken = { operations: { [ADJUST]: { conflict: { lookup: LOOKUP } } } };

    expect(configOverridesSchema.safeParse(broken).success).toBe(false);
  });
});

describe("variant forms", () => {
  it("should_leave_the_generated_key_out_of_the_form", () => {
    const form = accounts().admin.operationForm(ADJUST, { variant: ADJUSTMENT });

    expect(form.fields.map((field) => field.name)).toEqual(["deltaMicros", "note"]);
  });

  it("should_apply_the_variant_field_patches", () => {
    const form = accounts().admin.operationForm(ADJUST, { variant: REFUND });

    expect(form.fields.map((field) => field.name)).toEqual(["deltaMicros", "note", KEY_FIELD]);
    expect(form.fields.find((field) => field.name === KEY_FIELD)?.required).toBe(true);
  });

  it("should_send_a_negated_amount_typed_positive", async () => {
    const form = accounts().admin.operationForm(ADJUST, { variant: REFUND });
    const validate = form.schema["~standard"].validate;

    const sent = await validate({ deltaMicros: TYPED_REFUND, note: NOTE, [KEY_FIELD]: "re_1" });
    const negative = await validate({ deltaMicros: SENT_REFUND, note: NOTE, [KEY_FIELD]: "re_1" });

    expect(sent).toEqual({ value: { deltaMicros: SENT_REFUND, note: NOTE, [KEY_FIELD]: "re_1" } });
    expect(negative.issues?.map((issue) => issue.path)).toEqual([["deltaMicros"]]);
  });

  it("should_negate_a_number_amount", async () => {
    const overrides: ConfigOverrides = {
      operations: { [ADJUST]: { fields: { deltaMicros: { transform: "negate" } } } },
    };
    const form = accounts(overrides).admin.operationForm(ADJUST);

    const sent = await form.schema["~standard"].validate({ deltaMicros: 12, note: NOTE });

    expect(sent).toMatchObject({ value: { deltaMicros: -12 } });
  });

  it("should_build_the_first_variant_form_without_a_variant", () => {
    const { admin } = accounts();

    expect(admin.operationForm(ADJUST)).toBe(admin.operationForm(ADJUST, { variant: ADJUSTMENT }));
  });
});

describe("fixed operation fields", () => {
  it("should_leave_a_fixed_body_field_out_of_the_form", () => {
    const overrides: ConfigOverrides = {
      operations: { [ADJUST]: { fields: { kind: { fixed: "adjustment" } } } },
    };

    const form = accounts(overrides).admin.operationForm(ADJUST);

    expect(form.fields.map((field) => field.name)).toEqual(["deltaMicros", "note", KEY_FIELD]);
  });
});
