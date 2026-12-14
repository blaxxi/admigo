import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const TRIP_ID = "t1";
const PEOPLE = 13;
const NONE = { list: false, get: false, create: false, update: false, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const trips: ResourceDef = {
  name: "trips",
  label: "Trips",
  path: "/trips",
  idField: "id",
  titleField: "title",
  fields: [field("id", "string"), field("title", "string")],
  relations: [
    {
      name: "people",
      label: "People",
      resource: "trips-people",
      foreignKey: "id",
      kind: "hasMany",
    },
  ],
  operations: { ...NONE, list: true, get: true },
};

const people: ResourceDef = {
  name: "trips-people",
  label: "People",
  path: "/trips/{id}/people",
  idField: "id",
  titleField: "name",
  fields: [
    field("id", "string"),
    field("name", "string"),
    field("status", "enum", { enumValues: ["joined", "invited"] }),
  ],
  operations: NONE,
};

const ROWS: readonly Row[] = Array.from({ length: PEOPLE }, (_, index) => ({
  id: `p${String(index + 1)}`,
  name: `Person ${String(index + 1)}`,
  status: index % 2 === 0 ? "joined" : "invited",
}));

function catalog(routed = false, asked: string[] = []): Admin {
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["eq"],
    }),
    list: async (def, query: Query) => {
      const rows = def.name === "trips-people" ? ROWS : [{ id: TRIP_ID, title: "Lisbon" }];
      const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: rows.length };
      const start = (page.page - 1) * page.perPage;
      return { items: rows.slice(start, start + page.perPage), total: rows.length };
    },
    get: async (def, id) => {
      asked.push(`${def.name}:${String(id)}`);
      return def.name === "trips-people" ? (ROWS[0] ?? {}) : { id: TRIP_ID, title: "Lisbon" };
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [trips, routed ? { ...people, operations: { ...NONE, get: true } } : people],
  });
  return createAdmin(config, { adapter });
}

function rows(): readonly HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[data-slot="related-list"][data-relation="people"] tbody tr[data-row-id]',
    ),
  ];
}

afterEach(() => cleanup());

describe("children of a nested path", () => {
  it("should_not_open_rows_of_a_child_without_a_record_route", async () => {
    const { router } = await renderShell(`/trips/${TRIP_ID}`, { admin: catalog() });
    await expect.poll(() => rows().length).toBeGreaterThan(0);

    await userEvent.click(rows()[0]?.querySelector("td") ?? document.body);

    expect(rows().some((row) => row.hasAttribute("data-openable"))).toBe(false);
    expect(router.state.location.pathname).toBe(`/trips/${TRIP_ID}`);
  });

  it("should_offer_view_all_in_place_when_the_child_has_no_list_route", async () => {
    const { screen } = await renderShell(`/trips/${TRIP_ID}`, { admin: catalog() });
    await expect.poll(() => rows().length).toBeGreaterThan(0);
    expect(rows().length).toBeLessThan(PEOPLE);

    await userEvent.click(screen.getByRole("button", { name: `View all ${String(PEOPLE)}` }));

    await expect.poll(() => rows().length).toBe(PEOPLE);
  });

  it("should_open_a_child_with_its_parent_key_when_the_child_has_its_own_record_route", async () => {
    const asked: string[] = [];
    const { router } = await renderShell(`/trips/${TRIP_ID}`, { admin: catalog(true, asked) });
    await expect.poll(() => rows().length).toBeGreaterThan(0);

    await userEvent.click(rows()[0]?.querySelector("td") ?? document.body);

    await expect.poll(() => router.state.location.pathname).toBe(`/trips-people/${TRIP_ID}~p1`);
    await expect.poll(() => asked).toContain(`trips-people:${JSON.stringify([TRIP_ID, "p1"])}`);
    await expect.poll(crumbs).toBe("Lumen Store/Trips/Lisbon/People/Person 1");
    expect(
      document.querySelector('nav[aria-label="Breadcrumb"] a[href="/trips-people"]'),
    ).toBeNull();
  });
});

function crumbs(): string {
  return [
    ...document.querySelectorAll('nav[aria-label="Breadcrumb"] li:not([role="presentation"])'),
  ]
    .map((item) => item.textContent?.trim() ?? "")
    .filter((text) => text !== "")
    .join("/");
}
