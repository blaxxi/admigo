import { http, HttpResponse } from "msw";
import { Profiler } from "react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createQueryClient, useAdmin } from "../../src/shared/api";
import { ResourceTable, useListState, useTableModel } from "../../src/widgets/resource-table";
import { act } from "../act";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { DESKTOP } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const SERVER_ERROR = 500;
const LONG = "Brass swing-arm wall lamp with linen shade";
const SHORT = "Lamp";

type Backend = { rows: LumenRecord[]; failing: boolean; hits: number };

function backendOf(rows: LumenRecord[]): Backend {
  return { rows, failing: false, hits: 0 };
}

function listing(backend: Backend) {
  return http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, () => {
    backend.hits += 1;
    if (backend.failing) return HttpResponse.json({ message: "Down" }, { status: SERVER_ERROR });
    return HttpResponse.json({ data: backend.rows, meta: { total: backend.rows.length } });
  });
}

function Table({ onCommit }: { readonly onCommit: () => void }): ReactElement {
  const resource = useAdmin().resource(PRODUCTS);
  const state = useListState(resource);
  const model = useTableModel(resource, state);
  return (
    <section className="flex h-96 flex-col">
      <Profiler id="table" onRender={onCommit}>
        <ResourceTable model={model} />
      </Profiler>
    </section>
  );
}

function boxes(): string[] {
  return [...document.querySelectorAll("thead th, tbody tr td")].map((element) => {
    const box = element.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map(Math.round).join(",");
  });
}

function frame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

const QUIET_MS = 300;

async function settled(counter: { readonly commits: number }): Promise<void> {
  for (let seen = -1; seen !== counter.commits;) {
    seen = counter.commits;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(QUIET_MS);
      await frame();
    });
  }
}

async function mount(backend: Backend) {
  await page.viewport(DESKTOP.width, DESKTOP.height);
  const client = createQueryClient({ onUnauthorized: () => undefined });
  const counter = { commits: 0 };
  const screen = await renderWithProviders(<Table onCommit={() => (counter.commits += 1)} />, {
    admin: createTestAdmin([listing(backend)]),
    client,
    path: `/${PRODUCTS}`,
  });
  await expect.element(screen.getByText(LONG)).toBeVisible();
  await document.fonts.ready;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await settled(counter);
  return { screen, client, counter };
}

afterEach(async () => {
  try {
    await cleanup();
  } finally {
    vi.useRealTimers();
  }
});

describe("background refetch", () => {
  it("should_not_commit_or_move_anything_when_the_refetch_returns_the_same_rows", async () => {
    const backend = backendOf([product(1, { name: LONG }), product(2), product(3)]);
    const { client, counter } = await mount(backend);
    const before = boxes();
    const commits = counter.commits;
    const hits = backend.hits;

    await client.refetchQueries({ queryKey: [PRODUCTS] });
    await settled(counter);

    expect(backend.hits).toBeGreaterThan(hits);
    expect(counter.commits).toBe(commits);
    expect(boxes()).toEqual(before);
  });

  it("should_keep_column_widths_when_the_refetch_returns_shorter_values", async () => {
    const backend = backendOf([product(1, { name: LONG }), product(2), product(3)]);
    const { screen, client, counter } = await mount(backend);
    const before = boxes();
    backend.rows = [product(1, { name: SHORT }), product(2), product(3)];

    await client.refetchQueries({ queryKey: [PRODUCTS] });
    await settled(counter);
    await expect.element(screen.getByText(SHORT, { exact: true })).toBeVisible();
    await frame();

    expect(boxes()).toEqual(before);
  });

  it("should_keep_the_grid_in_place_when_a_background_refetch_fails", async () => {
    const backend = backendOf([product(1, { name: LONG }), product(2), product(3)]);
    const { screen, client, counter } = await mount(backend);
    const before = boxes();
    backend.failing = true;

    await client.refetchQueries({ queryKey: [PRODUCTS] });
    await settled(counter);
    await expect.element(screen.getByText(/Couldn’t refresh the list/)).toBeVisible();
    await frame();

    expect(boxes()).toEqual(before);
  });
});
