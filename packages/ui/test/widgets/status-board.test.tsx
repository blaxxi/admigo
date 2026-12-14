import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { StatusSection } from "../../src";
import { renderShell } from "../shell";
import { lintRendered } from "../visual-lint";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const LONG_NAME = "Foreign, Commonwealth and Development Office travel advice";
const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const READ = { list: true, get: false, create: false, update: false, delete: false } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

function resource(name: string, fields: readonly FieldDef[], extra: Partial<ResourceDef> = {}) {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [field("id", "string"), ...fields],
    operations: READ,
    ...extra,
  } satisfies ResourceDef;
}

const RESOURCES: readonly ResourceDef[] = [
  resource("trips", [field("title", "string")], {
    label: "Trips",
    operations: { ...READ, get: true },
    relations: [
      {
        name: "invites",
        label: "Invites",
        resource: "invites",
        foreignKey: "tripId",
        kind: "hasMany",
      },
    ],
  }),
  resource("invites", [
    field("tripId", "relation", { relation: { resource: "trips", kind: "belongsTo" } }),
    field("status", "enum", { enumValues: ["sent", "accepted"] }),
    field("createdAt", "datetime"),
  ]),
  resource("cars", [field("label", "string"), field("value", "string")], {
    label: "Cars",
    description: "Own cars and today's road providers.",
  }),
  resource(
    "partner-links",
    [
      field("name", "string"),
      field("state", "enum", { enumValues: ["on", "off"] }),
      field("callsToday", "integer"),
      field("dailyCap", "integer"),
    ],
    { label: "Partner links" },
  ),
  resource("city-prices", [field("city", "string"), field("scrapedAt", "datetime")]),
  resource("travel-advisories", [field("country", "string"), field("fetchedAt", "datetime")]),
];

const PLACE_CHECKS = resource(
  "place-checks",
  [
    field("status", "enum", { enumValues: ["open", "unknown"] }),
    field("by", "string", { nullable: true }),
    field("stops", "integer"),
  ],
  { label: "Place checks" },
);

const ROWS: Readonly<Record<string, readonly Row[]>> = {
  trips: [{ id: "t1", title: "Lisbon" }],
  cars: [
    { id: "trips", label: "Trips with a car", value: "0 of 34 (0 %)" },
    { id: "week", label: "Fuel prices week", value: "2026-11-30 (54 prices)" },
  ],
  "place-checks": [
    { id: "c1", status: "open", by: "Foursquare", stops: 40 },
    { id: "c2", status: "unknown", by: null, stops: 3 },
  ],
  "partner-links": [
    { id: "p1", name: "Skyscanner", state: "on", callsToday: 12, dailyCap: 450 },
    { id: "p2", name: LONG_NAME, state: "off", callsToday: 0, dailyCap: 0 },
  ],
};

function travelAdmin(extra: readonly ResourceDef[] = []): Admin {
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
    list: async (def) => {
      const rows = ROWS[def.name] ?? [];
      return { items: rows, total: rows.length };
    },
    get: async () => ROWS["trips"]?.[0] ?? {},
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [...RESOURCES, ...extra],
  });
  return createAdmin(config, { adapter });
}

function navLinks(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="nav"] a, nav a')].map(
    (link) => link.textContent?.trim() ?? "",
  );
}

function tiles(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="status-tile"]')].map(
    (tile) => tile.textContent ?? "",
  );
}

function tileLabels(): readonly string[] {
  return [...document.querySelectorAll('[data-slot="status-tile"] > span:first-child')].map(
    (line) => line.textContent ?? "",
  );
}

function cutInRows(): readonly string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="status-row"] *')]
    .filter((node) => node.childElementCount === 0 && node.scrollWidth > node.clientWidth + 1)
    .map((node) => node.textContent ?? "");
}

function crumbs(): string {
  return document.querySelector('nav[aria-label="Breadcrumb"] ol')?.textContent ?? "";
}

afterEach(() => cleanup());

describe("status board", () => {
  it("should_fold_monitors_into_one_status_entry_and_keep_children_out_of_the_menu", async () => {
    const { screen } = await renderShell("/trips", { admin: travelAdmin() });

    await expect.element(screen.getByRole("link", { name: "Status" })).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Data" })).toBeVisible();
    expect(navLinks()).toContain("Trips");
    expect(navLinks()).not.toContain("Cars");
    expect(navLinks()).not.toContain("Partner links");
    expect(navLinks()).not.toContain("Invites");
  });

  it("should_show_each_monitor_as_a_section_with_meters", async () => {
    const { screen } = await renderShell("/status", { admin: travelAdmin() });

    await expect.element(screen.getByRole("heading", { name: "Status", level: 1 })).toBeVisible();
    await expect.poll(crumbs).toContain("Status");
    await expect.element(screen.getByRole("region", { name: "Cars" })).toBeVisible();
    await expect.poll(tiles).toHaveLength(2);
    await expect
      .element(screen.getByRole("meter", { name: "0 of 34 (0 %)" }))
      .toHaveAttribute("aria-valuemax", "34");
    expect(tiles()[1]).toContain("54 prices");
    await expect.element(screen.getByText("Own cars and today's road providers.")).toBeVisible();
    await expect
      .element(screen.getByRole("meter", { name: "Calls today" }))
      .toHaveAttribute("aria-valuenow", "12");
    expect(document.querySelector("table")).toBeNull();
  });

  it("should_name_the_status_page_in_the_crumbs_when_the_menu_is_written_by_hand", async () => {
    const { screen } = await renderShell("/status", {
      admin: travelAdmin(),
      navigation: [
        {
          label: "Work",
          items: ["trips", "invites", "cars", "partner-links", "city-prices", "travel-advisories"],
        },
      ],
      basePath: "/admin",
    });

    await expect.element(screen.getByRole("heading", { name: "Status", level: 1 })).toBeVisible();
    await expect.poll(crumbs).toContain("Status");
  });

  it("should_pass_the_layout_rules_for_cards_on_the_status_page", async () => {
    const { screen } = await renderShell("/status", { admin: travelAdmin(), viewport: WIDE });
    await expect.element(screen.getByRole("region", { name: "Cars" })).toBeVisible();
    await expect.poll(tiles).toHaveLength(2);

    const found = await lintRendered("list", ["scale.card-padding", "grid.row-fill", "void.card"]);

    expect(found.map((violation) => `${violation.rule}: ${violation.message}`)).toEqual([]);
  });

  it("should_let_the_keyboard_scroll_a_status_page_without_links", async () => {
    const { screen } = await renderShell("/status", { admin: travelAdmin(), viewport: PHONE });

    const page = screen.getByRole("region", { name: "Status" });

    await expect.element(page).toHaveAttribute("tabindex", "0");
    await expect
      .element(page)
      .toContainElement(document.querySelector('[data-slot="status-board"]') as HTMLElement);
  });

  it.each([
    ["desktop", WIDE],
    ["phone", PHONE],
  ] as const)("should_show_whole_names_and_states_of_monitors_on_%s", async (_, viewport) => {
    const { screen } = await renderShell("/status", { admin: travelAdmin(), viewport });

    await expect.element(screen.getByText(LONG_NAME)).toBeVisible();
    expect(cutInRows()).toEqual([]);
  });

  it("should_join_only_present_parts_when_a_tile_has_no_source", async () => {
    const { screen } = await renderShell("/status", { admin: travelAdmin([PLACE_CHECKS]) });

    await expect.element(screen.getByRole("region", { name: "Place checks" })).toBeVisible();
    await expect.poll(tileLabels).toContain("Open·Foursquare");

    expect(tileLabels().filter((line) => line.startsWith("Unknown"))).toEqual(["Unknown"]);
    const found = await lintRendered("list", ["content.dangling-separator"]);
    expect(found.map((violation) => violation.message)).toEqual([]);
  });

  it("should_keep_every_value_on_a_phone_when_a_stats_list_opens", async () => {
    const { screen } = await renderShell("/cars", { admin: travelAdmin(), viewport: PHONE });

    await expect.element(screen.getByRole("heading", { name: "Cars", level: 1 })).toBeVisible();
    await expect.poll(tiles).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Cars" }).elements()).toHaveLength(1);
    await expect.element(screen.getByText("Own cars and today's road providers.")).toBeVisible();
    await expect.element(screen.getByText("2026-11-30")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
  });
});

function CarsCard(): ReactElement {
  return <StatusSection resource="cars" title="Fleet" description={false} className="max-w-md" />;
}

function EmptyCard(): ReactElement {
  return <StatusSection resource="city-prices" />;
}

describe("status section building block", () => {
  it("should_say_in_one_quiet_line_that_a_resource_has_no_rows", async () => {
    const { screen } = await renderShell("/empty", {
      admin: travelAdmin(),
      pages: [{ path: "/empty", element: <EmptyCard /> }],
    });

    await expect.element(screen.getByText("Nothing to show yet")).toBeVisible();
    expect(
      document.querySelector('[data-slot="status-section"] [data-slot="empty-state"]'),
    ).toBeNull();
  });

  it("should_render_one_resource_on_a_user_page_with_its_own_title", async () => {
    const { screen } = await renderShell("/fleet", {
      admin: travelAdmin(),
      pages: [{ path: "/fleet", element: <CarsCard /> }],
    });

    await expect.element(screen.getByRole("region", { name: "Fleet" })).toBeVisible();
    await expect.poll(tiles).toHaveLength(2);
    expect(document.querySelector('[data-slot="status-section"]')?.classList).toContain("max-w-md");
  });
});
