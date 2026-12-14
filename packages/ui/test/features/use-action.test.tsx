import { http, HttpResponse } from "msw";
import type { RequestHandler } from "msw";
import { useState } from "react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ActionButton, Dialog, toast, useAction, useEndpoint, useRecordPeek } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const REFUND = { amount: 12.5, reason: "Damaged in transit" };
const ORDER_ID = 22;
const PDF_URL = "https://files.example.test/originals/22.pdf?signature=abc";

function refundHandlers(sent: unknown[]) {
  return [
    http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request, params }) => {
      sent.push({ id: params.id, body: await request.json() });
      return HttpResponse.json({ data: order(ORDER_ID, { status: "refunded" }) });
    }),
    http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
  ];
}

function onPage(element: ReactNode, handlers: readonly RequestHandler[] = []) {
  return renderShell("/desk", {
    admin: createTestAdmin([...handlers, ...emptyLists()]),
    pages: [
      { path: "/desk", element },
      { path: "/done", element: <p>Done page</p> },
    ],
  });
}

function Reindex({ success }: { readonly success?: (result: unknown) => string | false }) {
  const reindex = useAction("products.reindex", {
    confirm: { title: "Reindex the catalog?", body: "Search is slow meanwhile.", tone: "default" },
    ...(success === undefined ? {} : { success }),
  });
  return (
    <button type="button" disabled={reindex.pending} onClick={() => void reindex.run()}>
      Start reindex
    </button>
  );
}

afterEach(clearToasts);

describe("useAction", () => {
  it("should_confirm_run_and_toast_when_a_custom_page_runs_an_operation", async () => {
    const calls: string[] = [];
    const { screen } = await onPage(<Reindex />, [
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () => {
        calls.push("reindex");
        return HttpResponse.json({ data: {} });
      }),
    ]);

    await screen.getByRole("button", { name: "Start reindex" }).click();
    const confirm = screen.getByRole("alertdialog");
    await expect.element(confirm.getByText("Reindex the catalog?")).toBeVisible();
    await expect.element(confirm.getByText("Search is slow meanwhile.")).toBeVisible();
    await confirm.getByRole("button", { name: "Reindex" }).click();

    await expect.poll(() => calls).toEqual(["reindex"]);
    await expectToast("Reindex: done");
  });

  it("should_toast_the_text_from_the_success_option", async () => {
    const { screen } = await onPage(<Reindex success={() => "Catalog queued"} />, [
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () => HttpResponse.json({ data: {} })),
    ]);

    await screen.getByRole("button", { name: "Start reindex" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Reindex" }).click();

    await expectToast("Catalog queued");
  });

  it("should_require_the_typed_text_before_running", async () => {
    function Danger() {
      const wipe = useAction("products.reindex", {
        confirm: { title: "Wipe the index?", typeToConfirm: "wipe", tone: "destructive" },
      });
      return (
        <button type="button" onClick={() => void wipe.run()}>
          Wipe
        </button>
      );
    }
    const { screen } = await onPage(<Danger />);

    await screen.getByRole("button", { name: "Wipe" }).click();
    const confirm = screen.getByRole("alertdialog").getByRole("button", { name: "Reindex" });
    await expect.element(confirm).toBeDisabled();
    await screen.getByLabelText("Type wipe to confirm").fill("wipe");

    await expect.element(confirm).toBeEnabled();
  });

  it("should_navigate_after_success_when_asked", async () => {
    function Go() {
      const reindex = useAction("products.reindex", { navigate: "/done" });
      return (
        <button type="button" onClick={() => void reindex.run()}>
          Go
        </button>
      );
    }
    const { screen, router } = await onPage(<Go />, [
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () => HttpResponse.json({ data: {} })),
    ]);

    await screen.getByRole("button", { name: "Go" }).click();

    await expect.element(screen.getByText("Done page")).toBeVisible();
    expect(router.state.location.pathname).toBe("/done");
  });

  it("should_report_the_error_and_stay_put_when_the_operation_fails", async () => {
    function Failing() {
      const reindex = useAction("products.reindex", { navigate: "/done" });
      return (
        <>
          <button type="button" onClick={() => void reindex.run()}>
            Go
          </button>
          <output data-testid="error">{reindex.error === undefined ? "" : "failed"}</output>
        </>
      );
    }
    const { screen, router } = await onPage(<Failing />, [
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
        HttpResponse.json({ message: "Down" }, { status: 500 }),
      ),
    ]);

    await screen.getByRole("button", { name: "Go" }).click();

    await expect.element(screen.getByTestId("error")).toHaveTextContent("failed");
    await expectToast("Couldn’t run Reindex");
    expect(router.state.location.pathname).toBe("/desk");
  });

  it("should_refetch_endpoint_data_after_the_action", async () => {
    let reads = 0;
    function Counter() {
      const me = useEndpoint("me");
      const reindex = useAction("products.reindex");
      return (
        <>
          <output data-testid="reads">{me.status === "ready" ? String(reads) : ""}</output>
          <button type="button" onClick={() => void reindex.run()}>
            Go
          </button>
        </>
      );
    }
    const { screen } = await onPage(<Counter />, [
      http.get(`${LUMEN_BASE_URL}/me`, () => {
        reads += 1;
        return HttpResponse.json({ data: { name: "Ada" } });
      }),
      http.post(`${LUMEN_BASE_URL}/products/reindex`, () => HttpResponse.json({ data: {} })),
    ]);
    await expect.poll(() => reads).toBe(1);

    await screen.getByRole("button", { name: "Go" }).click();

    await expect.poll(() => reads).toBe(2);
  });
});

describe("ActionButton", () => {
  it("should_open_the_operation_form_and_send_it_with_the_given_input", async () => {
    const sent: unknown[] = [];
    const { screen } = await onPage(
      <ActionButton
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        label="Refund order"
      />,
      refundHandlers(sent),
    );

    await screen.getByRole("button", { name: "Refund order" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByLabelText(/^Amount/).fill(String(REFUND.amount));
    await dialog.getByLabelText(/^Reason/).fill(REFUND.reason);
    await dialog.getByRole("button", { name: "Refund" }).click();

    await expect.poll(() => sent).toEqual([{ id: String(ORDER_ID), body: REFUND }]);
    await expectToast("Refund: done");
  });

  it("should_turn_into_a_link_to_the_url_the_operation_grants", async () => {
    const grant = http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () =>
      HttpResponse.json({ data: { url: PDF_URL } }),
    );
    const { screen } = await onPage(
      <ActionButton
        operation="orders.refund"
        input={{ path: { order: ORDER_ID }, body: REFUND }}
        label="Get original PDF link"
        confirm={false}
        success={false}
        open={{ path: "data.url", label: "Open original PDF" }}
      />,
      [grant],
    );

    await screen.getByRole("button", { name: "Get original PDF link" }).click();

    const link = screen.getByRole("link", { name: "Open original PDF" });
    await expect.element(link).toHaveAttribute("href", PDF_URL);
    await expect.element(link).toHaveAttribute("target", "_blank");
  });
});

describe("toast", () => {
  it("should_show_a_toast_from_a_custom_page", async () => {
    const { screen } = await onPage(
      <button type="button" onClick={() => toast.success("Copied the link")}>
        Copy
      </button>,
    );

    await screen.getByRole("button", { name: "Copy" }).click();

    await expectToast("Copied the link");
  });
});

const CONTROL_MIN_PX = 28;

describe("Dialog", () => {
  it("should_open_from_its_trigger_with_title_description_body_and_footer", async () => {
    const { screen } = await onPage(
      <Dialog
        title="Daily data"
        description="Every day of the period"
        trigger={<button type="button">View daily data</button>}
        footer={<button type="button">Download</button>}
      >
        <p>Monday 12</p>
      </Dialog>,
    );

    await screen.getByRole("button", { name: "View daily data" }).click();

    const dialog = screen.getByRole("dialog", { name: "Daily data" });
    await expect.element(dialog.getByText("Every day of the period")).toBeVisible();
    await expect.element(dialog.getByText("Monday 12")).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Download" })).toBeVisible();
  });

  it("should_render_a_text_trigger_as_an_admin_button", async () => {
    const { screen } = await onPage(
      <Dialog title="Daily data" trigger="View daily data">
        <p>Monday 12</p>
      </Dialog>,
    );
    const trigger = screen.getByRole("button", { name: "View daily data" });
    await expect.element(trigger).toBeVisible();
    const box = trigger.element().getBoundingClientRect();
    expect(box.height).toBeGreaterThanOrEqual(CONTROL_MIN_PX);
    expect(getComputedStyle(trigger.element()).borderTopStyle).toBe("solid");

    await trigger.click();

    await expect.element(screen.getByRole("dialog", { name: "Daily data" })).toBeVisible();
  });

  it("should_follow_the_controlled_open_state", async () => {
    function Controlled() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog title="Controlled" open={open} onOpenChange={setOpen}>
            <p>Inside</p>
          </Dialog>
        </>
      );
    }
    const { screen } = await onPage(<Controlled />);
    await screen.getByRole("button", { name: "Open" }).click();
    await expect.element(screen.getByRole("dialog", { name: "Controlled" })).toBeVisible();

    await screen.getByRole("button", { name: "Close" }).click();

    await expect
      .element(screen.getByRole("dialog", { name: "Controlled" }))
      .not.toBeInTheDocument();
  });
});

describe("useRecordPeek", () => {
  it("should_open_a_record_peek_on_a_custom_page", async () => {
    function Peeker() {
      const peek = useRecordPeek();
      return (
        <button type="button" onClick={() => peek.open("customers", 4)}>
          Show Ada
        </button>
      );
    }
    const { screen, router } = await onPage(<Peeker />, [
      lumen.record("customers", () => customer(4, { name: "Ada Park" })),
      lumen.list("orders", []),
    ]);

    await screen.getByRole("button", { name: "Show Ada" }).click();

    const panel = screen.getByRole("dialog", { name: "Record preview" });
    await expect.element(panel.getByRole("heading", { name: "Ada Park" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/desk");
    await panel.getByRole("button", { name: "Close preview" }).click();
    await expect.element(panel).not.toBeInTheDocument();
  });
});
