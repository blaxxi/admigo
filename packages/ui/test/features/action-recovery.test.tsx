import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { ActionButton, ActionFeedback, OperationForm, useAction } from "../../src";
import { createTestAdmin, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const OTHER_ORDER_ID = 23;
const CONFLICT = 409;
const STALE = "The table changed since you opened it.";
const RELOAD = "Reload current table";
const CONSENT = "I checked the citations";
const rules = http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () =>
  HttpResponse.json({ data: {} }),
);
const staleReindex = http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
  HttpResponse.json({ error: "stale" }, { status: CONFLICT }),
);
const STALE_COPY: ConfigOverrides = {
  operations: {
    "products.reindex": {
      errors: { "409": { message: STALE, reload: true, reloadLabel: RELOAD } },
    },
  },
};

function onPage(
  element: ReactNode,
  handlers: readonly RequestHandler[] = [],
  overrides: ConfigOverrides = {},
) {
  return renderShell("/desk", {
    admin: createTestAdmin([...handlers, rules, ...emptyLists()], overrides),
    pages: [{ path: "/desk", element }],
  });
}

function orderPage(handlers: readonly RequestHandler[], overrides: ConfigOverrides) {
  const admin = createTestAdmin(
    [
      ...handlers,
      rules,
      lumen.record("orders", () => order(ORDER_ID)),
      lumen.list("orders", [order(ORDER_ID)]),
    ],
    overrides,
  );
  return renderShell(`/orders/${ORDER_ID}`, { admin });
}

function UnderTheList(): ReactElement {
  const reindex = useAction("products.reindex", { confirm: false, feedback: "inline" });
  return (
    <section>
      <button type="button" onClick={() => void reindex.run()}>
        Rebuild
      </button>
      <ul aria-label="Revisions">
        <li>First</li>
      </ul>
      <ActionFeedback feedback={reindex.feedback} />
    </section>
  );
}

function ElsewhereOnThePage(): ReactElement {
  const target = useRef<HTMLDivElement>(null);
  return (
    <div>
      <ActionButton
        operation="products.reindex"
        confirm={false}
        feedback="inline"
        feedbackTarget={target}
      />
      <div ref={target} data-testid="meta-outcome" />
    </div>
  );
}

function SwitchingCandidate(): ReactElement {
  const [id, setId] = useState(ORDER_ID);
  return (
    <div>
      <button type="button" onClick={() => setId(OTHER_ORDER_ID)}>
        Next candidate
      </button>
      <OperationForm operation="orders.refund" input={{ path: { order: id } }} />
    </div>
  );
}

afterEach(clearToasts);

describe("inline action outcomes", () => {
  it("should_offer_the_configured_reload_beside_an_action_button", async () => {
    const reloaded = vi.fn();
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={false}
        feedback="inline"
        onReload={reloaded}
      />,
      [staleReindex],
      STALE_COPY,
    );

    await screen.getByRole("button", { name: "Reindex" }).click();
    await expect.element(screen.getByText(STALE)).toBeVisible();
    await screen.getByRole("button", { name: RELOAD }).click();

    expect(reloaded).toHaveBeenCalledOnce();
    await expect.element(screen.getByText(STALE)).not.toBeInTheDocument();
  });

  it("should_place_the_outcome_where_the_page_renders_it", async () => {
    const { screen } = await onPage(<UnderTheList />, [staleReindex], STALE_COPY);

    await screen.getByRole("button", { name: "Rebuild" }).click();

    const outcome = screen.getByText(STALE);
    await expect.element(outcome).toBeVisible();
    expect(
      screen
        .getByRole("list", { name: "Revisions" })
        .element()
        .compareDocumentPosition(outcome.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await expect.element(screen.getByRole("button", { name: RELOAD })).toBeVisible();
  });

  it("should_render_an_action_button_outcome_in_its_target", async () => {
    const { screen } = await onPage(<ElsewhereOnThePage />, [staleReindex], STALE_COPY);

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByTestId("meta-outcome").getByText(STALE)).toBeVisible();
  });

  it("should_close_the_confirm_and_report_inline_when_asked", async () => {
    const { screen } = await onPage(
      <ActionButton
        operation="products.reindex"
        confirm={{ title: "Reindex now?", closeOnError: true }}
        feedback="inline"
      />,
      [staleReindex],
      STALE_COPY,
    );

    await screen.getByRole("button", { name: "Reindex" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Reindex" }).click();

    await expect.element(screen.getByRole("alertdialog")).not.toBeInTheDocument();
    await expect.element(screen.getByRole("alert").filter({ hasText: STALE })).toBeVisible();
  });

  it("should_offer_the_reload_in_the_toast_without_a_dialog", async () => {
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" confirm={false} />,
      [staleReindex],
      STALE_COPY,
    );

    await screen.getByRole("button", { name: "Reindex" }).click();

    await expectToast(STALE);
    await expect.element(page.getByRole("button", { name: RELOAD })).toBeVisible();
  });
});

describe("refused direct actions", () => {
  it("should_report_a_refused_variant_as_a_failure_notice", async () => {
    const refused = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json(
        { message: "A search for this language is already running.", errors: {} },
        { status: 422 },
      ),
    );
    const { screen } = await orderPage([refused], {
      operations: {
        "orders.refund": {
          menu: "Refund as",
          destructive: false,
          input: { amount: "1" },
          variants: [{ label: "Late", input: { reason: "late" } }],
        },
      },
    });

    await screen.getByRole("button", { name: "Refund as" }).click();
    await page.getByRole("menuitem", { name: "Late" }).click();

    await expect
      .element(page.getByText("A search for this language is already running."))
      .toBeVisible();
  });
});

describe("action consent", () => {
  it("should_keep_the_confirm_disabled_until_the_consent_is_checked", async () => {
    const { screen } = await onPage(
      <ActionButton operation="products.reindex" confirm="Reindex now?" />,
      [],
      { operations: { "products.reindex": { acknowledge: CONSENT } } },
    );

    await screen.getByRole("button", { name: "Reindex" }).click();
    const dialog = screen.getByRole("alertdialog");
    const submit = dialog.getByRole("button", { name: "Reindex" });
    await expect.element(submit).toBeDisabled();
    await dialog.getByRole("checkbox", { name: CONSENT }).click();

    await expect.element(submit).toBeEnabled();
  });

  it("should_ask_for_the_consent_in_the_form_dialog", async () => {
    const { screen } = await orderPage([], {
      operations: {
        "orders.refund": { acknowledge: { label: CONSENT, resetOn: ["status"] } },
      },
    });

    await screen.getByRole("button", { name: "Refund" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill("5");
    await dialog.getByLabelText(/^Reason/).fill("Late");
    const submit = dialog.getByRole("button", { name: "Refund" });
    await expect.element(submit).toBeDisabled();
    await dialog.getByRole("checkbox", { name: CONSENT }).click();

    await expect.element(submit).toBeEnabled();
  });
});

describe("forms bound to a record", () => {
  it("should_start_fresh_when_the_form_moves_to_another_record", async () => {
    const { screen } = await onPage(<SwitchingCandidate />);
    await screen.getByLabelText(/^Reason/).fill("Typed for the first candidate");

    await screen.getByRole("button", { name: "Next candidate" }).click();

    await expect.element(screen.getByLabelText(/^Reason/)).toHaveValue("");
  });
});
