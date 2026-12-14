import type { OperationDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  answerValue,
  prefill,
  redirectTarget,
} from "../../src/features/edit-record/model/action-context";
import { actionInput, fillAction as fillTemplate } from "../../src/shared/api/operation-scope";

const RECORD = { id: 7, slug: "acme", amount: 40, owner: { name: "Ann" } };
const FORM = { amount: 55 };
const ME = { id: 3, name: "Bea" };
const SCOPE = { record: RECORD, form: FORM, me: ME };
const BASE_URL = "https://api.example.test/v1";
const HERE = "https://admin.example.test/accounts/7";

function operation(overrides: Partial<OperationDef> = {}): OperationDef {
  return {
    id: "pay",
    method: "post",
    path: "/accounts/{account}/pay/{payment}",
    label: "Pay",
    tags: [],
    scope: "member",
    params: [
      { name: "account", in: "path", required: true, key: "id", field: field("account") },
      { name: "payment", in: "path", required: true, field: field("payment") },
      { name: "dry_run", in: "query", required: false, field: field("dry_run") },
    ],
    body: {
      contentTypes: ["application/json"],
      fields: [field("amount"), field("user_id"), field("note")],
      fieldsByContentType: {},
      required: true,
    },
    ...overrides,
  };
}

function field(name: string) {
  return {
    name,
    type: "string",
    label: name,
    nullable: true,
    readOnly: false,
    required: false,
  } as const;
}

describe("action templates", () => {
  it("should_fill_record_form_me_and_preview_values_into_the_text", () => {
    const text = fillTemplate(
      "{owner.name}: {amount} → {$form.amount} by {$me.name} ({$preview.fee})",
      {
        ...SCOPE,
        preview: { fee: 2 },
      },
    );

    expect(text).toBe("Ann: 40 → 55 by Bea (2)");
  });

  it("should_leave_a_missing_value_empty", () => {
    expect(fillTemplate("Pay {missing} now", SCOPE)).toBe("Pay  now");
  });

  it("should_take_optional_parts_fallbacks_counts_and_list_items", () => {
    const record = { slug: "acme", tags: ["new", "vip"] };

    expect(fillTemplate("Pay {slug}{? for {reason}}", { record })).toBe("Pay acme");
    expect(fillTemplate("{nick ?? $me.name} has {#tags} tags", { record, me: ME })).toBe(
      "Bea has 2 tags",
    );
    expect(fillTemplate("{tags.1|upper} of {$record.tags.0}", { record })).toBe("VIP of new");
  });

  it("should_write_stored_values_into_an_address_without_formatting_or_encoding", () => {
    const record = { slug: "a b&c=1/%2F", paid: false, count: 0, at: "2026-11-01T10:00:00Z" };

    expect(
      fillTemplate("/runs?slug={slug}&paid={paid}&n={count}&at={$record.at}", { record }),
    ).toBe("/runs?slug=a b&c=1/%2F&paid=false&n=0&at=2026-11-01T10:00:00Z");
  });

  it("should_not_expand_a_placeholder_held_in_a_value", () => {
    expect(fillTemplate("{note}", { record: { note: "{$me.token}" }, me: { token: "x" } })).toBe(
      "{$me.token}",
    );
  });
});

describe("action input", () => {
  it("should_resolve_mapped_sources_and_literals", () => {
    const values = actionInput(
      { user_id: "$me.id", amount: "$form.amount", note: "$record.slug", dry_run: "1" },
      SCOPE,
    );

    expect(values).toEqual({ user_id: 3, amount: 55, note: "acme", dry_run: "1" });
  });

  it("should_send_stored_values_with_their_own_type_and_text", () => {
    const record = { id: 7, live: false, tags: ["a"], slug: "{$me.id} a&b" };

    expect(
      actionInput(
        { id: "$record.id", live: "$record.live", tags: "$record.tags", slug: "$record.slug" },
        { record, me: ME },
      ),
    ).toEqual({ id: 7, live: false, tags: ["a"], slug: "{$me.id} a&b" });
    expect(actionInput({ note: "{$me.id}" }, SCOPE)).toEqual({ note: "{$me.id}" });
  });

  it("should_send_the_first_present_value_of_a_fallback_list", () => {
    const values = actionInput(
      {
        version: ["$record.draft.version", "$record.amount", "0"],
        owner: ["$record.owner.missing", "nobody"],
        empty: ["$record.none"],
      },
      SCOPE,
    );

    expect(values).toEqual({ version: 40, owner: "nobody", empty: undefined });
  });

  it("should_prefill_form_fields_from_same_named_record_values", () => {
    expect(prefill([field("amount"), field("reason")], RECORD)).toEqual({ amount: 40 });
  });

  it("should_carry_a_stored_null_of_a_nullable_field_so_its_default_stays_out", () => {
    const capped = { ...field("cap"), nullable: false };

    expect(prefill([field("note"), capped], { note: null, cap: null })).toEqual({ note: null });
  });

  it("should_keep_the_field_default_when_the_row_value_is_not_one_of_its_choices", () => {
    const kind = { ...field("kind"), type: "enum", enumValues: ["top_up", "opening"] } as const;
    const row = { kind: "llm", amount: null };

    expect(prefill([kind, field("amount")], row)).toEqual({ amount: null });
    expect(prefill([kind], { kind: "opening" })).toEqual({ kind: "opening" });
  });
});

describe("action answers and redirects", () => {
  it("should_read_the_answer_at_the_configured_path", () => {
    expect(answerValue({ data: { url: "https://x.test/s/1" } }, "data.url")).toBe(
      "https://x.test/s/1",
    );
    expect(answerValue("plain", undefined)).toBe("plain");
    expect(answerValue({ data: {} }, "data.url")).toBeUndefined();
  });

  it("should_send_the_browser_to_the_operation_with_a_return_address", () => {
    const target = redirectTarget({
      operation: operation({ method: "get" }),
      redirect: { returnParam: "return_to" },
      baseUrl: BASE_URL,
      path: { account: 7, payment: "p 1" },
      here: HERE,
    });

    expect(target).toBe(`${BASE_URL}/accounts/7/pay/p%201?return_to=${encodeURIComponent(HERE)}`);
  });

  it("should_send_the_browser_to_the_answered_address", () => {
    const target = redirectTarget({
      operation: operation(),
      redirect: { from: "url", returnParam: "back" },
      baseUrl: BASE_URL,
      answer: { url: "https://auth.example.test/start?state=1" },
      here: HERE,
    });

    expect(target).toBe(`https://auth.example.test/start?state=1&back=${encodeURIComponent(HERE)}`);
  });

  it("should_refuse_an_answered_address_that_is_not_web", () => {
    const target = redirectTarget({
      operation: operation(),
      redirect: { from: "url" },
      baseUrl: BASE_URL,
      answer: { url: "javascript:alert(1)" },
      here: HERE,
    });

    expect(target).toBeUndefined();
  });
});
