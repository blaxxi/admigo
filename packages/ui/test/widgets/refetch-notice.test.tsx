import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createQueryClient, useAdmin } from "../../src/shared/api";
import { ResourceTable, useListState, useTableModel } from "../../src/widgets/resource-table";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { DESKTOP } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const RECORD_COUNT = 3;
const SERVER_ERROR = 500;
const NOTICE = /Couldn’t refresh the list/;
const NO_TOTAL_MAPPING = {
  filter: { param: "filter[{field}]", ops: { eq: "" }, opStyle: "suffix", arraySeparator: "," },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: { itemsPath: "data" },
} as const;
const FOOTERS = [
  { footer: "pages", restOptions: {} },
  { footer: "load more", restOptions: { mapping: NO_TOTAL_MAPPING } },
] as const;

function Grid(): ReactElement {
  const resource = useAdmin().resource(PRODUCTS);
  const state = useListState(resource);
  const model = useTableModel(resource, state);
  return (
    <section className="flex h-96 flex-col">
      <ResourceTable model={model} />
    </section>
  );
}

function failingAfterFirstAnswer() {
  const backend = { failing: false };
  const ok = lumen.list(PRODUCTS, products(RECORD_COUNT));
  const failing = http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, () =>
    backend.failing ? HttpResponse.json({ message: "Down" }, { status: SERVER_ERROR }) : undefined,
  );
  return { backend, handlers: [failing, ok] };
}

describe.each(FOOTERS)("refetch failure with $footer", ({ restOptions }) => {
  async function renderFailingRefetch() {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const { backend, handlers } = failingAfterFirstAnswer();
    const client = createQueryClient({ onUnauthorized: () => undefined });
    const admin = createTestAdmin(
      [
        ...handlers,
        lumen.list("categories", [{ id: 1, name: "Lighting" }]),
        lumen.record("categories", () => ({ id: 1, name: "Lighting" })),
      ],
      {},
      restOptions,
    );
    const screen = await renderWithProviders(<Grid />, { admin, client, path: `/${PRODUCTS}` });
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
    backend.failing = true;
    await client.refetchQueries();
    return { screen, backend };
  }

  it("should_keep_rows_and_show_inline_alert_when_refetch_fails", async () => {
    const { screen } = await renderFailingRefetch();

    await expect.element(screen.getByRole("status").getByText(NOTICE)).toBeVisible();
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
  });

  it("should_hide_inline_alert_when_retry_succeeds", async () => {
    const { screen, backend } = await renderFailingRefetch();
    await expect.element(screen.getByText(NOTICE)).toBeVisible();
    backend.failing = false;

    await screen.getByRole("button", { name: "Try again" }).click();

    await expect.element(screen.getByText(NOTICE)).not.toBeInTheDocument();
    await expect.element(screen.getByText("Product 1", { exact: true })).toBeVisible();
  });
});
