import { createQuery } from "@admigo/core";
import type { AdminResource } from "@admigo/core";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { act } from "../act";
import { Providers } from "../../src/app/providers/providers";
import { listQuery } from "../../src/entities/resource";
import { ErrorPage } from "../../src/pages/error";
import en from "../../src/shared/i18n/locales/en/admigo";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";

const RESOURCE = "products";
const SERVER_ERROR = 500;

function ProductCount({ resource }: { readonly resource: AdminResource }) {
  const { data } = useSuspenseQuery(listQuery(resource, createQuery()));
  return <p>{`${data.items.length} products`}</p>;
}

describe("ErrorPage", () => {
  it("should_refetch_failed_suspense_query_when_retried", async () => {
    let attempts = 0;
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/${RESOURCE}`, () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ message: "Failed" }, { status: SERVER_ERROR })
          : HttpResponse.json({ data: products(2), meta: { total: 2 } });
      }),
    ]);
    const resource = admin.resource(RESOURCE);
    const router = createRouter({
      routeTree: createRootRoute({
        component: () => <ProductCount resource={resource} />,
        errorComponent: ErrorPage,
      }),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    const screen = await render(
      <Providers admin={admin}>
        <RouterProvider router={router} />
      </Providers>,
    );

    const retry = screen.getByRole("button", { name: en.states.server.action });
    await expect.element(retry).toBeVisible();
    await act(() => retry.click());

    await expect.element(screen.getByText("2 products")).toBeVisible();
  });
});
