import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AdmigoApp, OperationForm, SettingsDocument } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin, order } from "../factories";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { LUMEN_BASE_URL } from "../msw/lumen";
import { DESKTOP, emptyLists, renderShell } from "../shell";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const MESSAGE = "Back in ten minutes";
const NEXT_MESSAGE = "Back at noon";
const ORDER_ID = 22;
const POLL_MS = 150;

const MAINTENANCE = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    message: { type: "string" },
    notices: {
      type: "array",
      items: { type: "object", properties: { text: { type: "string" } } },
    },
  },
};
const NOTICE = "Checkout is read only";
const CONTENT = {
  type: "object",
  properties: { subject: { type: "string" } },
};
const ok = (schema: unknown) => ({
  "200": { description: "OK", content: { "application/json": { schema } } },
});
const body = (schema: unknown) => ({ content: { "application/json": { schema } } });
const KEYS = [
  { name: "edition", in: "query", required: true, schema: { type: "string", default: "2026-11" } },
  { name: "locale", in: "query", required: true, schema: { type: "string", enum: ["en", "pl"] } },
];

function documentSpec(): typeof lumenStoreSpec {
  const spec = structuredClone(lumenStoreSpec);
  Object.assign(spec.paths, {
    "/maintenance": {
      get: {
        operationId: "maintenance.show",
        responses: ok({ type: "object", properties: { data: MAINTENANCE } }),
      },
      put: {
        operationId: "maintenance.update",
        requestBody: body(MAINTENANCE),
        responses: ok({ type: "object", properties: { data: MAINTENANCE } }),
      },
    },
    "/maintenance/flush": {
      post: { operationId: "maintenance.flush", responses: ok({ type: "object" }) },
    },
    "/content": {
      get: { operationId: "content.show", parameters: KEYS, responses: ok(CONTENT) },
      put: {
        operationId: "content.update",
        parameters: KEYS,
        requestBody: body(CONTENT),
        responses: ok(CONTENT),
      },
    },
  });
  return spec;
}

interface Calls {
  readonly reads: string[];
  readonly writes: unknown[];
  readonly flushes: number[];
}

function handlers(calls: Calls) {
  let message = MESSAGE;
  return [
    http.get(`${LUMEN_BASE_URL}/maintenance`, () => {
      calls.reads.push("maintenance");
      return HttpResponse.json({ data: { enabled: false, message, notices: [{ text: NOTICE }] } });
    }),
    http.put(`${LUMEN_BASE_URL}/maintenance`, async ({ request }) => {
      const sent = await request.json();
      calls.writes.push(sent);
      message = NEXT_MESSAGE;
      return HttpResponse.json({ data: sent });
    }),
    http.post(`${LUMEN_BASE_URL}/maintenance/flush`, () => {
      calls.flushes.push(1);
      return HttpResponse.json({});
    }),
    http.get(`${LUMEN_BASE_URL}/content`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      calls.reads.push(`content?${params.toString()}`);
      return HttpResponse.json({ subject: `Subject ${params.get("locale") ?? ""}` });
    }),
    http.put(`${LUMEN_BASE_URL}/content`, async ({ request }) => {
      calls.writes.push({ url: new URL(request.url).search, body: await request.json() });
      return HttpResponse.json({});
    }),
    http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, async ({ request, params }) => {
      calls.writes.push({ id: params.id, body: await request.json() });
      return HttpResponse.json({ data: order(ORDER_ID, { status: "refunded" }) });
    }),
    http.get(`${LUMEN_BASE_URL}/orders/:id/refund-rules`, () => HttpResponse.json({ data: {} })),
  ];
}

function setup() {
  const calls: Calls = { reads: [], writes: [], flushes: [] };
  const admin = createTestAdmin([...handlers(calls), ...emptyLists()], {}, {}, documentSpec());
  return { calls, admin };
}

const REFUND_DEFAULT = 5;

afterEach(clearToasts);

describe("settings documents", () => {
  it("should_open_a_document_from_the_navigation_as_one_form_with_its_actions", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const { calls, admin } = setup();
    const screen = await render(<AdmigoApp admin={admin} history={{ memory: "/" }} />);

    await screen.getByRole("link", { name: "Maintenance" }).first().click();

    await expect.element(screen.getByRole("heading", { name: "Maintenance" })).toBeVisible();
    const message = screen.getByLabelText("Message");
    await expect.element(message).toHaveValue(MESSAGE);
    await message.fill(NEXT_MESSAGE);
    await screen.getByRole("button", { name: "Save changes" }).click();
    await expect
      .poll(() => calls.writes)
      .toEqual([expect.objectContaining({ message: NEXT_MESSAGE })]);
    await expectToast("Changes saved");

    await screen.getByRole("button", { name: "Flush" }).click();
    await expect.poll(() => calls.flushes).toEqual([1]);
    expect(await axeViolations()).toEqual([]);
  });

  it("should_key_a_document_by_its_required_params_and_lock_them_while_dirty", async () => {
    const { calls, admin } = setup();
    const { screen } = await renderShell("/content-page", {
      admin,
      pages: [{ path: "/content-page", element: <SettingsDocument document="content" /> }],
    });

    await expect.element(screen.getByLabelText("Edition")).toHaveValue("2026-11");
    await screen.getByRole("combobox", { name: "Locale" }).click();
    await screen.getByRole("option", { name: "pl" }).click();
    const subject = screen.getByLabelText("Subject");
    await expect.element(subject).toHaveValue("Subject pl");
    expect(calls.reads).toContain("content?edition=2026-11&locale=pl");

    await subject.fill("Hello");

    await expect.element(screen.getByLabelText("Edition")).toBeDisabled();
    await screen.getByRole("button", { name: "Discard" }).click();
    await expect.element(screen.getByLabelText("Edition")).toBeEnabled();
    await expect.element(subject).toHaveValue("Subject pl");
  });

  it("should_edit_a_nested_array_of_the_document", async () => {
    const { calls, admin } = setup();
    const { screen } = await renderShell("/maintenance-page", {
      admin,
      pages: [{ path: "/maintenance-page", element: <SettingsDocument document="maintenance" /> }],
    });
    const notice = screen.getByRole("textbox").nth(1);
    await expect.element(notice).toHaveValue(NOTICE);

    await notice.fill("Checkout is closed");
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect
      .poll(() => calls.writes)
      .toEqual([expect.objectContaining({ notices: [{ text: "Checkout is closed" }] })]);
  });

  it("should_poll_the_document_while_it_is_not_being_edited", async () => {
    const { calls, admin } = setup();
    await renderShell("/maintenance-page", {
      admin,
      pages: [
        {
          path: "/maintenance-page",
          element: <SettingsDocument document="maintenance" poll={POLL_MS} />,
        },
      ],
    });

    await expect
      .poll(() => calls.reads.filter((read) => read === "maintenance").length)
      .toBeGreaterThanOrEqual(3);
  });
});

describe("OperationForm", () => {
  it("should_render_the_operation_inputs_inline_and_submit_them", async () => {
    const { calls, admin } = setup();
    const done: unknown[] = [];
    const { screen } = await renderShell("/refund", {
      admin,
      pages: [
        {
          path: "/refund",
          element: (
            <OperationForm
              operation="orders.refund"
              input={{ path: { order: ORDER_ID } }}
              onDone={(answer) => done.push(answer)}
            />
          ),
        },
      ],
    });

    await screen.getByLabelText("Amount").fill("12.5");
    await screen.getByLabelText("Reason").fill("Damaged");
    await screen.getByRole("button", { name: "Refund" }).click();

    await expect
      .poll(() => calls.writes)
      .toEqual([{ id: String(ORDER_ID), body: expect.objectContaining({ reason: "Damaged" }) }]);
    await expect.poll(() => done.length).toBe(1);
  });

  it("should_preselect_the_field_defaults_beside_the_given_values", async () => {
    const calls: Calls = { reads: [], writes: [], flushes: [] };
    const admin = createTestAdmin(
      [...handlers(calls), ...emptyLists()],
      { operations: { "orders.refund": { fields: { amount: { default: REFUND_DEFAULT } } } } },
      {},
      documentSpec(),
    );
    const { screen } = await renderShell("/refund", {
      admin,
      pages: [
        {
          path: "/refund",
          element: (
            <OperationForm
              operation="orders.refund"
              input={{ path: { order: ORDER_ID } }}
              values={{ reason: "Damaged" }}
            />
          ),
        },
      ],
    });

    await expect.element(screen.getByLabelText("Reason")).toHaveValue("Damaged");
    await expect.element(screen.getByLabelText("Amount")).toHaveValue(String(REFUND_DEFAULT));
  });
});
