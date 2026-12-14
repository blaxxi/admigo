import type { ConfigOverrides } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { act } from "../act";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const REVOKED = "2026-11-01T09:00:00Z";
const TOKENS = [
  { id: "k1", name: "Production", revokedAt: null },
  { id: "k2", name: "Old laptop", revokedAt: REVOKED },
];

async function open(overrides: ConfigOverrides = {}, tokens: readonly object[] = TOKENS) {
  const state = accountsState({ tokens });
  const shell = await renderShell(`/accounts/${ACCOUNT_ID}`, {
    admin: accountsAdmin(accountHandlers(state), overrides),
    lists: {
      "accounts-tokens": {
        rowTones: [{ when: { field: "revokedAt", op: "notEmpty" }, tone: "muted" }],
      },
    },
  });
  return { ...shell, state };
}

function keyRow(name: string): HTMLElement | undefined {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[data-slot="related-list"][data-relation="tokens"] tr[data-slot="row"]',
    ),
  ].find((row) => row.textContent?.includes(name));
}

afterEach(() => clearToasts());

describe("row tones on related lists", () => {
  it("should_mute_the_rows_the_child_list_rule_matches", async () => {
    await open();

    await expect.poll(() => keyRow("Old laptop")?.dataset["tone"]).toBe("muted");
    expect(keyRow("Production")?.dataset["tone"]).toBeUndefined();
  });

  it("should_dim_the_title_of_a_muted_related_row", async () => {
    await open({
      resources: {
        "accounts-tokens": {
          fields: {
            name: { secondary: "{id}", secondaryLayout: "below", secondaryFormat: "code" },
          },
        },
      },
    });
    await expect.poll(() => keyRow("Old laptop")?.dataset["tone"]).toBe("muted");

    const color = (name: string) => {
      const row = keyRow(name);
      const text = [...(row?.querySelectorAll<HTMLElement>("td *") ?? [])].find(
        (node) => node.children.length === 0 && node.textContent === name,
      );
      return text === undefined ? "" : getComputedStyle(text).color;
    };
    const muted = getComputedStyle(
      keyRow("Old laptop")?.querySelector("td") ?? document.body,
    ).color;
    expect(color("Old laptop")).toBe(muted);
    expect(color("Production")).not.toBe(muted);
  });

  it("should_dim_the_secondary_text_of_a_muted_related_row_below_its_resting_tone", async () => {
    await open({
      resources: {
        "accounts-tokens": {
          fields: {
            name: { secondary: "{id}", secondaryLayout: "below", secondaryFormat: "code" },
          },
        },
      },
    });
    await expect.poll(() => keyRow("Old laptop")?.dataset["tone"]).toBe("muted");

    const subline = (name: string, id: string) => {
      const text = [...(keyRow(name)?.querySelectorAll<HTMLElement>("td *") ?? [])].find(
        (node) => node.children.length === 0 && node.textContent === id,
      );
      return text === undefined ? "" : getComputedStyle(text).color;
    };
    expect(subline("Old laptop", "k2")).not.toBe("");
    expect(subline("Old laptop", "k2")).not.toBe(subline("Production", "k1"));
  });
});

const LIMIT = 2;
const ISSUE = "Issue token";
const ADJUST = "Adjust credit";

const PARENT_OVERRIDES: ConfigOverrides = {
  resources: {
    accounts: {
      fields: {
        liveTokens: {
          type: "integer",
          derive: { count: "tokens", where: { field: "revokedAt", op: "empty" } },
        },
      },
      relations: {
        tokens: { showEmpty: true, summary: `{liveTokens} of ${String(LIMIT)} active` },
        entries: { showEmpty: true },
      },
    },
  },
  operations: {
    issueAccountToken: {
      label: ISSUE,
      resource: "accounts-tokens",
      placement: ["list"],
      disabledWhen: { field: "$parent.liveTokens", op: "gte", value: LIMIT },
      disabledReason: "{$parent.company} already has {$parent.liveTokens} active tokens",
    },
    adjustAccount: {
      label: ADJUST,
      resource: "accounts-entries",
      placement: ["list"],
      input: { kind: "adjustment" },
      fields: { deltaMicros: { label: "Amount" } },
      review: {
        title: "Check the balance change",
        body: "Add {$review.amount} to {$parent.company}? Credit goes from {$review.from} to {$review.to}",
        values: {
          amount: { sum: ["$form.deltaMicros"], abs: true },
          from: { sum: ["$parent.creditMicros"] },
          to: { sum: ["$parent.creditMicros", "$form.deltaMicros"] },
        },
      },
    },
  },
};

function related(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-slot="related-list"][data-relation="${name}"]`);
}

describe("child list actions read the parent record", () => {
  it("should_disable_a_list_action_by_a_parent_rule_with_its_reason", async () => {
    const { screen } = await open(PARENT_OVERRIDES, [
      { id: "k1", name: "Production", revokedAt: null },
      { id: "k2", name: "Staging", revokedAt: null },
    ]);

    const issue = screen.getByRole("button", { name: ISSUE });
    await expect.element(issue).toBeDisabled();
    const trigger = issue.element().closest<HTMLElement>('[data-slot="denied"]');
    if (trigger === null) throw new Error("The disabled button has no reason.");
    await act(() => userEvent.hover(trigger));
    await expect.element(screen.getByText("Acme already has 2 active tokens")).toBeVisible();
  });

  it("should_summarize_a_related_list_from_the_parent_under_its_heading", async () => {
    const { screen } = await open(PARENT_OVERRIDES);

    await expect.poll(() => related("tokens")?.textContent).toContain("1 of 2 active");
    await expect.element(screen.getByRole("button", { name: ISSUE })).toBeEnabled();
  });

  it("should_review_a_list_action_against_the_fresh_parent_with_aligned_amounts", async () => {
    const { screen, state } = await open(PARENT_OVERRIDES);
    state.account = { ...state.account, creditMicros: "2500000" };

    await screen.getByRole("button", { name: ADJUST }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("0.005");
    await dialog.getByLabelText(/^Note/).fill("Goodwill credit");
    await dialog.getByRole("button", { name: "Review" }).click();

    await expect
      .element(dialog.getByText("Add $0.005 to Acme? Credit goes from $2.500 to $2.505"))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect.poll(() => state.sent).toHaveLength(1);
    expect(state.sent[0]).toMatchObject({ deltaMicros: "5000", kind: "adjustment" });
  });

  it("should_format_an_answer_field_of_the_parent_as_the_parent_formats_it", async () => {
    const { screen } = await open({
      ...PARENT_OVERRIDES,
      operations: {
        ...PARENT_OVERRIDES.operations,
        adjustAccount: {
          ...PARENT_OVERRIDES.operations?.["adjustAccount"],
          successMessage: "Credit is now {$answer.creditMicros|money}",
        },
      },
    });

    await screen.getByRole("button", { name: ADJUST }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("2.5");
    await dialog.getByLabelText(/^Note/).fill("Goodwill credit");
    await dialog.getByRole("button", { name: "Review" }).click();
    await dialog.getByRole("button", { name: "Confirm" }).click();

    await expectToast("Credit is now $3.50");
  });

  it("should_refresh_the_parent_record_after_a_list_action_changes_it", async () => {
    const { screen } = await open(PARENT_OVERRIDES);
    await expect.poll(() => related("tokens")?.textContent).toContain("1 of 2 active");

    await screen.getByRole("button", { name: ISSUE }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabelText(/^Name/).fill("Staging");
    await dialog.getByRole("button", { name: ISSUE }).click();

    await expect.poll(() => related("tokens")?.textContent).toContain("2 of 2 active");
    await expect.element(screen.getByRole("button", { name: ISSUE })).toBeDisabled();
  });
});
