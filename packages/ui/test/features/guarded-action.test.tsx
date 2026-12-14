import type { ConfigOverrides } from "@admigo/core";
import { HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import type { AccountsState, Row } from "../fixtures/accounts";
import { renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const ADJUST = "Adjust credit";
const REFUND = "Record refund";
const NOTE = "Goodwill credit";
const BELOW_ZERO = "Credit can't drop below zero";
const DEBT = "API requests will pause until the client tops up.";
const KEY = /^idem_[0-9a-f]{32}$/;
const MAYBE = "This change might be saved already. Look at the history.";
const SAME_SENTENCE = "Credit goes from {$review.from} to {$review.to}";

const LOOKUP = {
  lookup: "listAccountEntries",
  query: { reference: "$form.reference" },
  where: { field: "reference", op: "eq", valueField: "$form.reference" },
  match: ["deltaMicros", "note"],
} as const;

const OVERRIDES: ConfigOverrides = {
  operations: {
    adjustAccount: {
      placement: ["detail"],
      fields: { deltaMicros: { label: "Amount" } },
      successMessage: "Credit is now {$answer.creditMicros|money}",
      review: {
        title: "Check the balance change",
        body: `Add {$review.amount} to {company}? ${SAME_SENTENCE}`,
        bodyWhen: [
          {
            when: { field: "$form.kind", op: "eq", value: "refund" },
            text: `Record a {$review.amount} refund for {company}? ${SAME_SENTENCE}`,
          },
          {
            when: { field: "$form.deltaMicros", op: "lt", value: 0 },
            text: `Remove {$review.amount} from {company}? ${SAME_SENTENCE}`,
          },
        ],
        values: {
          amount: { sum: ["$form.deltaMicros"], abs: true },
          from: { sum: ["creditMicros"] },
          to: { sum: ["creditMicros", "$form.deltaMicros"] },
        },
        checks: [
          {
            when: {
              all: [
                { field: "$form.kind", op: "eq", value: "adjustment" },
                { field: "$review.to", op: "lt", value: 0 },
              ],
            },
            field: "deltaMicros",
            message: BELOW_ZERO,
          },
        ],
        notices: [{ when: { field: "$review.to", op: "lt", value: 0 }, text: DEBT }],
        facts: [{ label: "Note", value: "{$form.note}" }],
      },
      variants: [
        {
          label: ADJUST,
          input: { kind: "adjustment" },
          idempotencyKey: { field: "reference", prefix: "idem_" },
          conflict: {
            ...LOOKUP,
            found: "This adjustment was already recorded",
            mismatch: "An earlier attempt recorded {$found.deltaMicros}; this one was not saved.",
            missing: BELOW_ZERO,
            unresolved: {
              when: { field: "$form.deltaMicros", op: "gt", value: 0 },
              text: MAYBE,
            },
          },
          lockAfterAmbiguous: ["deltaMicros"],
        },
        {
          label: REFUND,
          input: { kind: "refund" },
          fields: {
            deltaMicros: { transform: "negate", constraints: { minimum: 0 } },
            reference: { label: "Stripe id", required: true },
          },
          conflict: { ...LOOKUP, found: "This refund was already recorded" },
          lockAfterAmbiguous: ["deltaMicros", "reference"],
        },
      ],
    },
  },
};

async function open(state: AccountsState, adjust?: (body: Row) => Response | undefined) {
  const admin = accountsAdmin(accountHandlers(state, adjust), OVERRIDES);
  const shell = await renderShell(`/accounts/${ACCOUNT_ID}`, {
    admin,
    records: { accounts: { actionBar: { actions: [ADJUST, REFUND] } } },
  });
  await expect.element(shell.screen.getByRole("heading", { name: "Acme" })).toBeVisible();
  return shell;
}

async function fill(action: string, amount: string, extra: Readonly<Record<string, string>> = {}) {
  await page.getByRole("button", { name: action }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabelText(/^Amount/).fill(amount);
  await dialog.getByLabelText(/^Note/).fill(NOTE);
  for (const [label, value] of Object.entries(extra))
    await dialog.getByLabelText(new RegExp(`^${label}`)).fill(value);
  await dialog.getByRole("button", { name: "Review" }).click();
  return dialog;
}

afterEach(() => clearToasts());

describe("review step", () => {
  it("should_spell_the_change_against_a_fresh_record_and_send_once_with_a_key", async () => {
    const state = accountsState();
    await open(state);
    state.account = { ...state.account, creditMicros: "5000001" };

    const dialog = await fill(ADJUST, "100");

    await expect
      .element(dialog.getByText("Add $100.00 to Acme? Credit goes from $5.000001 to $105.000001"))
      .toBeVisible();
    await expect.element(dialog.getByText(NOTE)).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expectToast("Credit is now $105.000001");
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]).toMatchObject({
      deltaMicros: "100000000",
      note: NOTE,
      kind: "adjustment",
    });
    expect(String(state.sent[0]?.["reference"])).toMatch(KEY);
  });

  it("should_go_back_to_the_form_with_the_typed_values", async () => {
    await open(accountsState());
    const dialog = await fill(ADJUST, "-0.25");
    await expect.element(dialog.getByText(/^Remove \$0\.25 from Acme\?/)).toBeVisible();

    await dialog.getByRole("button", { name: "Back" }).click();

    await expect.element(dialog.getByLabelText(/^Amount/)).toHaveFocus();
    await expect.element(dialog.getByLabelText(/^Note/)).toHaveValue(NOTE);
  });

  it("should_refuse_an_adjustment_that_takes_the_fresh_balance_below_zero", async () => {
    const state = accountsState();
    await open(state);
    state.account = { ...state.account, creditMicros: "0" };

    const dialog = await fill(ADJUST, "-1");

    await expect.element(dialog.getByText(BELOW_ZERO)).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Review" })).toBeVisible();
    expect(state.sent).toEqual([]);
  });

  it("should_send_a_refund_typed_positive_as_negative_and_warn_about_debt", async () => {
    const state = accountsState();
    await open(state);

    const dialog = await fill(REFUND, "2", { "Stripe id": "re_1" });

    await expect
      .element(dialog.getByText("Record a $2.00 refund for Acme? Credit goes from $1.00 to −$1.00"))
      .toBeVisible();
    await expect.element(dialog.getByText(DEBT)).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect
      .poll(() => state.sent)
      .toEqual([{ deltaMicros: "-2000000", note: NOTE, reference: "re_1", kind: "refund" }]);
  });
});

describe("unclear answers", () => {
  it("should_lock_the_amount_after_a_lost_answer_and_resend_the_same_key", async () => {
    const state = accountsState();
    let failing = true;
    await open(state, () => (failing ? HttpResponse.json({}, { status: 503 }) : undefined));
    const dialog = await fill(ADJUST, "3");

    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect
      .element(dialog.getByText("It may not have saved. Check the history before trying again."))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Back" }).click();
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeDisabled();
    failing = false;
    await dialog.getByRole("button", { name: "Review" }).click();
    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expectToast("Credit is now $4.00");
    expect(state.sent).toHaveLength(2);
    expect(state.sent[1]?.["reference"]).toBe(state.sent[0]?.["reference"]);
  });

  it("should_settle_a_conflict_as_done_when_the_lookup_finds_the_same_entry", async () => {
    const state = accountsState();
    let calls = 0;
    await open(state, (body) => {
      calls += 1;
      if (calls === 1) {
        state.entries.push({ id: "e1", ...body });
        return HttpResponse.error() as Response;
      }
      return HttpResponse.json({ message: "Duplicate" }, { status: 409 });
    });
    const dialog = await fill(ADJUST, "3");

    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect.element(dialog.getByText(/It may not have saved/)).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expectToast("This adjustment was already recorded");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    expect(state.lookups.filter(Boolean)).toEqual([state.sent[0]?.["reference"]]);
  });

  it("should_report_a_mismatch_when_the_lookup_finds_another_amount", async () => {
    const state = accountsState();
    await open(state, (body) => {
      state.entries.push({ id: "e1", ...body, deltaMicros: "7000000" });
      return HttpResponse.json({ message: "Duplicate" }, { status: 409 });
    });
    const dialog = await fill(ADJUST, "3");

    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expect
      .element(dialog.getByText("An earlier attempt recorded $7.00; this one was not saved."))
      .toBeVisible();
  });

  it("should_say_a_credit_may_be_recorded_when_the_lookup_finds_nothing", async () => {
    const state = accountsState();
    await open(state, () => HttpResponse.json({ message: "Duplicate" }, { status: 409 }));
    const dialog = await fill(ADJUST, "3");

    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expect.element(dialog.getByText(MAYBE)).toBeVisible();
    await dialog.getByRole("button", { name: "Back" }).click();
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeDisabled();
  });

  it("should_show_the_real_refusal_when_the_lookup_finds_nothing", async () => {
    const state = accountsState();
    await open(state, () => HttpResponse.json({ message: "Below zero" }, { status: 409 }));
    const dialog = await fill(ADJUST, "-0.5");

    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expect.element(dialog.getByText(BELOW_ZERO)).toBeVisible();
    await dialog.getByRole("button", { name: "Back" }).click();
    await expect.element(dialog.getByLabelText(/^Amount/)).toBeEnabled();
  });
});
