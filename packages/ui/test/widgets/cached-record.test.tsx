import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { recordQuery } from "../../src/entities/resource";
import { AdminProvider } from "../../src/shared/api";
import { useCachedRecord } from "../../src/widgets/app-shell/ui/crumbs";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";

const ID = "1";
const ORG = "10000000-0000-4000-8000-000000000005";
const USER = "20000000-0000-4000-8000-000000000049";
const CROSS_RENDER = "Cannot update a component";

afterEach(() => cleanup());

function Page({
  resource,
}: {
  readonly resource: ReturnType<ReturnType<typeof createTestAdmin>["resource"]>;
}): ReactElement {
  const loaded = useQuery(recordQuery(resource, ID));
  return <p data-testid="loaded">{loaded.data === undefined ? "" : "ready"}</p>;
}

function Title({
  resource,
}: {
  readonly resource: ReturnType<ReturnType<typeof createTestAdmin>["resource"]>;
}): ReactElement {
  const cached = useCachedRecord([{ kind: "record", def: resource.def, id: ID }]);
  return <p data-testid="cached">{cached === undefined ? "" : "cached"}</p>;
}

describe("cached record title", () => {
  it("should_refetch_a_shared_record_query_without_a_skipped_query_error", async () => {
    const errors = vi.spyOn(console, "error");
    const admin = createTestAdmin([lumen.record("products", () => product(1))]);
    const resource = admin.resource("products");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await render(
      <QueryClientProvider client={client}>
        <AdminProvider admin={admin} onUnauthorized={() => undefined}>
          <Page resource={resource} />
          <Title resource={resource} />
        </AdminProvider>
      </QueryClientProvider>,
    );
    await expect.element(page.getByTestId("cached")).toHaveTextContent("cached");

    await client.invalidateQueries();

    const skipped = errors.mock.calls.filter((call) => String(call[0]).includes("skipToken"));
    errors.mockRestore();
    expect(skipped).toEqual([]);
    await expect.element(page.getByTestId("loaded")).toHaveTextContent("ready");
  });
});

describe("record crumb naming", () => {
  it("should_not_update_the_crumbs_while_a_related_name_lookup_renders", async () => {
    const errors = vi.spyOn(console, "error");
    await renderShell(`/memberships/${ORG}~${USER}`, {
      admin: teamflowAdmin({
        memberships: [
          {
            organization_id: ORG,
            user_id: USER,
            role: "owner",
            created_at: "2026-08-03T09:00:00Z",
          },
        ],
        profiles: [{ id: USER, name: "Lucia Moreno" }],
        organizations: [{ id: ORG, name: "Cedar Learning" }],
      }),
    });

    await expect.poll(() => document.title).toContain("Lucia Moreno");

    const crossed = errors.mock.calls.filter((call) => call.join(" ").includes(CROSS_RENDER));
    errors.mockRestore();
    expect(crossed).toEqual([]);
  });
});
