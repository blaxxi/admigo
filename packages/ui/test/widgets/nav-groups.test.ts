import { readFileSync } from "node:fs";
import type { ResourceDef } from "@admigo/core";
import { introspectGraphql } from "@admigo/core/graphql";
import { introspectPostgrest } from "@admigo/core/postgrest";
import { describe, expect, it } from "vitest";
import teamflowSpec from "../../../core/test/fixtures/teamflow.postgrest.json" with { type: "json" };
import { navGroups, navSpot } from "../../src/widgets/app-shell/model/nav-groups";
import { createTestAdmin } from "../factories";

const MAX_GROUP = 7;
const lumen = createTestAdmin().resources.map((resource) => resource.def);
const teamflow = introspectPostgrest(teamflowSpec, { baseUrl: "http://teamflow.test" }).config
  .resources;
const fleetwatch = introspectGraphql(
  readFileSync(new URL("../../../core/test/fixtures/fleetwatch.graphql", import.meta.url), "utf8"),
  { endpoint: "http://fleetwatch.test/graphql" },
).config.resources;

function shape(
  defs: readonly ResourceDef[],
  navigation?: Parameters<typeof navGroups>[1],
): readonly (readonly [string, readonly string[]])[] {
  return navGroups(
    defs.filter((def) => def.operations.list),
    navigation,
  ).map((group): readonly [string, readonly string[]] => [
    group.concept === undefined ? (group.label ?? "") : `concept:${group.concept}`,
    group.items.map((def) => def.name),
  ]);
}

describe("navGroups", () => {
  it("should_group_a_shop_into_sales_catalog_team_and_developers", () => {
    expect(shape(lumen)).toEqual([
      ["concept:catalog", ["categories", "products", "tags"]],
      ["concept:sales", ["customers", "orders"]],
      ["concept:team", ["users"]],
      ["concept:developers", ["api-keys"]],
    ]);
  });

  it("should_group_a_team_tool_into_work_team_billing_and_settings", () => {
    const groups = Object.fromEntries(shape(teamflow));

    expect(groups["concept:work"]).toEqual(["activity_log", "comments", "projects", "tasks"]);
    expect(groups["concept:team"]).toEqual([
      "invitations",
      "memberships",
      "organizations",
      "profiles",
    ]);
    expect(groups["concept:billing"]).toEqual(["monthly_usage", "subscriptions"]);
    expect(groups["concept:settings"]).toEqual(["labels", "task_labels"]);
  });

  it("should_keep_every_group_of_every_demo_within_seven_items", () => {
    for (const defs of [lumen, teamflow, fleetwatch])
      for (const [, items] of shape(defs)) expect(items.length).toBeLessThanOrEqual(MAX_GROUP);
  });

  it("should_follow_configured_navigation_and_keep_the_rest_in_records", () => {
    expect(shape(lumen, [{ label: "Shop", items: ["orders", "products"] }])).toEqual([
      ["Shop", ["orders", "products"]],
      ["concept:records", ["api-keys", "categories", "customers", "tags", "users"]],
    ]);
  });

  it("should_keep_the_listed_order_when_a_group_mixes_resources_and_pages", () => {
    const pages = [
      { path: "/reports", label: "Reports" },
      { path: "/pulse", label: "Pulse" },
    ] as const;

    const [shop] = navGroups(
      lumen,
      [{ label: "Shop", items: ["orders", "/reports", "products", "/pulse"] }],
      pages,
    );

    expect(
      shop?.entries.map((entry) =>
        entry.kind === "hub" ? entry.id : entry.kind === "page" ? entry.page.path : entry.def.name,
      ),
    ).toEqual(["orders", "/reports", "products", "/pulse"]);
  });

  it("should_place_hub_entries_in_their_group_and_out_of_records", () => {
    const groups = navGroups(
      lumen,
      [
        {
          label: "Shop",
          items: [{ label: "Sales", items: ["orders", { resource: "customers" }] }],
        },
      ],
      [],
    );

    expect(groups.map((group) => group.items.map((def) => def.name))).toEqual([
      ["orders", "customers"],
      ["api-keys", "categories", "products", "tags", "users"],
    ]);
    expect(groups[0]?.entries.map((entry) => entry.kind)).toEqual(["hub"]);
  });

  it("should_drop_a_hub_whose_entries_are_all_hidden", () => {
    const [shop] = navGroups(
      lumen,
      [{ label: "Shop", items: [{ label: "Gone", items: ["missing", "/unlabeled"] }, "orders"] }],
      [{ path: "/unlabeled" }],
    );

    expect(shop?.entries.map((entry) => entry.kind)).toEqual(["resource"]);
  });
});

describe("navSpot", () => {
  const pages = [{ path: "/orders/board", label: "Board" }] as const;
  const groups = navGroups(
    lumen,
    [{ label: "Shop", items: [{ label: "Sales", items: ["orders", "/orders/board"] }] }],
    pages,
  );

  it("should_find_the_hub_of_a_resource", () => {
    const spot = navSpot(groups, { resource: "orders" });
    expect(spot?.hub?.label).toBe("Sales");
    expect(spot?.leaf.kind).toBe("resource");
  });

  it("should_prefer_the_page_over_the_resource_it_sits_under", () => {
    expect(navSpot(groups, { resource: "orders", page: "/orders/board" })?.leaf.kind).toBe("page");
  });

  it("should_leave_the_hub_out_for_a_plain_entry", () => {
    expect(navSpot(groups, { resource: "products" })?.hub).toBeUndefined();
  });
});

describe("navResources", () => {
  it("should_leave_report_data_out_of_navigation", async () => {
    const { navResources } = await import("../../src/entities/resource");
    const admin = createTestAdmin([], { resources: { tags: { kind: "report" } } });

    const names = navResources(admin).map(({ def }) => def.name);

    expect(names).not.toContain("tags");
    expect(names).toContain("products");
  });
});

describe("navGroups by resource role", () => {
  const STATUS = { path: "/status", label: "Status" } as const;
  const STRUCTURE = { status: STATUS, data: "Data" } as const;

  function def(name: string, role: ResourceDef["role"]): ResourceDef {
    return {
      name,
      label: name,
      path: `/${name}`,
      idField: "id",
      fields: [],
      operations: { list: true, get: false, create: false, update: false, delete: false },
      ...(role === undefined ? {} : { role }),
    };
  }

  const TRAVEL_ADMIN = [
    def("users", "entity"),
    def("trips", "entity"),
    def("invites", "child"),
    def("chat-readings", "child"),
    def("cars", "stats"),
    def("lcc-scraper", "monitor"),
    def("partner-links", "monitor"),
    def("city-prices", "reference"),
    def("travel-advisories", "reference"),
  ];

  function entries(groups: ReturnType<typeof navGroups>): readonly string[] {
    return groups.flatMap((group) =>
      group.entries.map((entry) =>
        entry.kind === "hub"
          ? `hub:${entry.label}[${entry.leaves.map((leaf) => (leaf.kind === "resource" ? leaf.def.name : leaf.page.path)).join(",")}]`
          : entry.kind === "page"
            ? `page:${entry.page.path}`
            : entry.def.name,
      ),
    );
  }

  it("should_leave_children_out_and_fold_monitors_into_status_and_reference_into_a_data_hub", () => {
    const shown = entries(navGroups(TRAVEL_ADMIN, undefined, [], undefined, STRUCTURE));

    expect([...shown].sort()).toEqual(
      ["hub:Data[city-prices,travel-advisories]", "page:/status", "trips", "users"].sort(),
    );
  });

  it("should_list_monitors_as_entries_when_there_is_no_status_page", () => {
    const shown = entries(navGroups(TRAVEL_ADMIN, undefined, [], undefined, { data: "Data" }));

    expect(shown).toEqual(expect.arrayContaining(["cars", "lcc-scraper", "partner-links"]));
    expect(shown).not.toContain("invites");
  });

  it("should_keep_a_single_reference_table_as_its_own_entry", () => {
    const shown = entries(
      navGroups(
        TRAVEL_ADMIN.filter((item) => item.name !== "travel-advisories"),
        undefined,
        [],
        undefined,
        STRUCTURE,
      ),
    );

    expect(shown).toContain("city-prices");
  });

  it("should_not_spend_a_heading_on_one_entry_when_the_menu_is_over_budget", () => {
    const wide = [
      "tasks",
      "projects",
      "comments",
      "members",
      "plans",
      "orders",
      "api-keys",
      "trips",
      "incidents",
      "widgets",
    ].map((name) => def(name, "entity"));

    const groups = navGroups(wide, undefined, [], undefined, STRUCTURE);

    expect(entries(groups)).toHaveLength(wide.length);
    expect(groups.map((group) => group.entries.length)).not.toContain(1);
    expect(groups.at(-1)?.concept).toBe("records");
  });

  function grouped(groups: ReturnType<typeof navGroups>): readonly (readonly [string, string])[] {
    return groups.flatMap((group) =>
      entries([group]).map((entry) => [group.concept ?? group.label ?? "", entry] as const),
    );
  }

  it("should_put_the_status_page_and_the_data_hub_under_system_when_the_menu_is_over_budget", () => {
    const busy = [
      ...TRAVEL_ADMIN,
      ...["accounts", "chats", "bookings", "revenue", "pages", "groups", "storage", "mail"].map(
        (name) => def(name, "entity"),
      ),
    ];

    const shown = grouped(navGroups(busy, undefined, [], undefined, STRUCTURE));

    expect(
      shown.filter(([, entry]) => !/^(page|hub):/u.test(entry)).map(([group]) => group),
    ).not.toContain("system");
    expect(shown.filter(([, entry]) => /^(page|hub):/u.test(entry))).toEqual([
      ["system", "page:/status"],
      ["system", "hub:Data[city-prices,travel-advisories]"],
    ]);
    expect(shown.at(-1)?.[0]).toBe("system");
  });

  it("should_put_the_status_page_and_the_data_hub_under_system_beside_written_navigation", () => {
    const shown = grouped(
      navGroups(TRAVEL_ADMIN, [{ label: "Work", items: ["trips"] }], [], undefined, STRUCTURE),
    );

    expect(shown).toEqual([
      ["Work", "trips"],
      ["records", "users"],
      ["system", "page:/status"],
      ["system", "hub:Data[city-prices,travel-advisories]"],
    ]);
  });

  it("should_keep_resources_where_navigation_places_them_and_fold_only_the_rest", () => {
    const shown = entries(
      navGroups(
        TRAVEL_ADMIN,
        [{ label: "Work", items: ["trips", "lcc-scraper", "invites"] }],
        [],
        undefined,
        STRUCTURE,
      ),
    );

    expect(shown).toEqual([
      "trips",
      "lcc-scraper",
      "invites",
      "users",
      "page:/status",
      "hub:Data[city-prices,travel-advisories]",
    ]);
  });
});
