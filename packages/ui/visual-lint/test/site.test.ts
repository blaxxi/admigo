import { describe, expect, it } from "vitest";
import { CRAWL_RULES, requestFindings, siteFindings } from "../site.ts";
import type { RelatedShape, ResourceShape, RouteShape, SiteMap } from "../site.ts";

const BASE = "http://localhost:5199/admin/";

function siteOf(overrides: Partial<SiteMap> = {}): SiteMap {
  return { baseUrl: BASE, menu: [], links: [], resources: [], routes: [], ...overrides };
}

const CHATS: ResourceShape = { name: "chats", role: "entity", list: true };
const READINGS: ResourceShape = {
  name: "chat-readings",
  role: "child",
  list: true,
  parent: "chats",
};
const CARS: ResourceShape = { name: "cars", role: "stats", list: true };
const PRICES: ResourceShape = { name: "city-prices", role: "reference", list: true };

function rules(site: SiteMap): string[] {
  return siteFindings(site).map((finding) => finding.rule);
}

describe("requestFindings", () => {
  it("should_report_http.client-error_when_a_view_filter_doubles_a_band_param", () => {
    const found = requestFindings(
      [
        {
          method: "GET",
          url: "http://localhost:5199/api/admin/runs?status=queued&status=running",
          status: 400,
        },
        {
          method: "GET",
          url: "http://localhost:5199/api/admin/runs?status=queued&status=running",
          status: 400,
        },
      ],
      BASE,
    );

    expect(found).toEqual([
      expect.objectContaining({
        rule: "http.client-error",
        message: "GET /api/admin/runs?status=queued&status=running answered 400",
      }),
    ]);
  });

  it("should_name_the_origin_when_the_api_lives_elsewhere", () => {
    const [found] = requestFindings(
      [{ method: "POST", url: "http://localhost:8080/api/orders", status: 500 }],
      BASE,
    );

    expect(found?.message).toBe("POST http://localhost:8080/api/orders answered 500");
  });

  it("should_not_report_when_the_session_check_answers_401", () => {
    const found = requestFindings(
      [{ method: "GET", url: "http://localhost:5199/api/admin/session", status: 401 }],
      BASE,
    );

    expect(found).toEqual([]);
  });
});

describe("siteFindings", () => {
  it("should_report_nav.child-in-menu_when_a_child_resource_is_a_menu_entry", () => {
    const site = siteOf({
      menu: ["/admin/chats", "/admin/chat-readings"],
      resources: [CHATS, READINGS],
    });

    expect(rules(site)).toEqual(["nav.child-in-menu"]);
  });

  it("should_report_nav.monitor-as-table_when_a_stats_resource_opens_as_a_table_from_the_menu", () => {
    const routes: RouteShape[] = [{ path: "/admin/cars", wide: { columns: 2, table: true } }];
    const site = siteOf({ menu: ["/admin/cars"], resources: [CARS], routes });

    expect(rules(site)).toEqual(["nav.monitor-as-table"]);
  });

  it("should_not_report_nav.monitor-as-table_when_the_stats_resource_renders_as_metrics", () => {
    const routes: RouteShape[] = [{ path: "/admin/status", wide: { columns: 0, table: false } }];
    const site = siteOf({ menu: ["/admin/status"], resources: [CARS], routes });

    expect(rules(site)).toEqual([]);
  });

  it("should_report_nav.orphan-page_when_no_menu_entry_or_link_reaches_a_list", () => {
    const site = siteOf({ menu: ["/admin/chats"], resources: [CHATS, PRICES] });

    expect(siteFindings(site)).toEqual([
      expect.objectContaining({
        rule: "nav.orphan-page",
        message: expect.stringContaining("city-prices"),
      }),
    ]);
  });

  it("should_not_report_nav.orphan-page_when_a_hub_page_links_to_the_list", () => {
    const site = siteOf({
      menu: ["/admin/chats", "/admin/data"],
      links: ["/admin/city-prices"],
      resources: [CHATS, PRICES],
    });

    expect(rules(site)).toEqual([]);
  });

  it("should_not_report_nav.orphan-page_when_the_menu_reaches_a_snake_case_resource_by_its_route_slug", () => {
    const usage: ResourceShape = { name: "monthly_usage", role: "entity", list: true };
    const site = siteOf({
      menu: ["/admin/chats", "/admin/monthly-usage"],
      resources: [CHATS, usage],
    });

    expect(rules(site)).toEqual([]);
  });

  it("should_report_nav.child-in-menu_when_a_snake_case_child_is_listed_by_its_route_slug", () => {
    const readings: ResourceShape = { ...READINGS, name: "chat_readings" };
    const site = siteOf({
      menu: ["/admin/chats", "/admin/chat-readings"],
      resources: [CHATS, readings],
    });

    expect(rules(site)).toEqual(["nav.child-in-menu"]);
  });

  it("should_report_table.value-dropped_when_phone_rows_keep_only_the_label", () => {
    const routes: RouteShape[] = [
      {
        path: "/admin/cars",
        wide: { columns: 2, table: true },
        phone: { columns: 0, table: false, stackedTexts: 1 },
      },
    ];

    expect(rules(siteOf({ routes }))).toEqual(["table.value-dropped"]);
  });

  it("should_not_report_table.value-dropped_when_phone_rows_keep_their_values", () => {
    const routes: RouteShape[] = [
      {
        path: "/admin/runs",
        wide: { columns: 7, table: true },
        phone: { columns: 0, table: false, stackedTexts: 4 },
      },
    ];

    expect(rules(siteOf({ routes }))).toEqual([]);
  });

  it("should_not_report_table.value-dropped_when_a_wider_table_shows_one_line_on_a_phone", () => {
    const routes: RouteShape[] = [
      {
        path: "/admin/api-keys",
        wide: { columns: 3, table: true },
        phone: { columns: 0, table: false, stackedTexts: 1 },
      },
    ];

    expect(rules(siteOf({ routes }))).toEqual([]);
  });

  it("should_report_data.unfiltered-related_when_two_records_show_the_same_related_rows", () => {
    const rows = ["b1", "b2", "b3"];
    const related: RelatedShape[] = [
      { record: "/admin/trips/t1", relation: "hotel-bookings", rows },
      { record: "/admin/trips/t2", relation: "hotel-bookings", rows },
    ];

    expect(siteFindings(siteOf({ related }))).toEqual([
      expect.objectContaining({
        rule: "data.unfiltered-related",
        route: "/admin/trips/t1",
        message: expect.stringContaining('"hotel-bookings"'),
      }),
    ]);
  });

  it("should_report_data.unfiltered-related_when_new_rows_push_the_same_ones_down", () => {
    const related: RelatedShape[] = [
      { record: "/admin/chats/c1", relation: "chat-readings", rows: ["r3", "r2", "r1"] },
      { record: "/admin/chats/c2", relation: "chat-readings", rows: ["r4", "r3", "r2"] },
      { record: "/admin/chats/c3", relation: "chat-readings", rows: ["r5", "r4", "r3"] },
    ];

    expect(rules(siteOf({ related }))).toEqual(["data.unfiltered-related"]);
  });

  it("should_report_data.unfiltered-related_when_two_of_several_records_share_rows", () => {
    const related: RelatedShape[] = [
      { record: "/admin/trips/t1", relation: "document-space", rows: ["d1", "d3"] },
      { record: "/admin/trips/t2", relation: "document-space", rows: ["d2"] },
      { record: "/admin/trips/t3", relation: "document-space", rows: ["d1", "d3"] },
    ];

    expect(siteFindings(siteOf({ related }))).toEqual([
      expect.objectContaining({
        rule: "data.unfiltered-related",
        route: "/admin/trips/t1",
        message: expect.stringContaining("/admin/trips/t1, /admin/trips/t3"),
      }),
    ]);
  });

  it("should_not_report_data.unfiltered-related_when_each_record_shows_its_own_rows", () => {
    const related: RelatedShape[] = [
      { record: "/admin/trips/t1", relation: "hotel-bookings", rows: ["b1", "b3"] },
      { record: "/admin/trips/t2", relation: "hotel-bookings", rows: ["b2"] },
      { record: "/admin/trips/t3", relation: "hotel-bookings", rows: ["b4"] },
      { record: "/admin/users/u1", relation: "hotel-bookings", rows: ["b1", "b3"] },
    ];

    expect(rules(siteOf({ related }))).toEqual([]);
  });

  it("should_skip_role_rules_when_the_app_metadata_is_unknown", () => {
    const site = siteOf({ menu: ["/admin/chat-readings", "/admin/cars"] });

    expect(rules(site)).toEqual([]);
  });

  it("should_cover_every_crawl_rule_when_the_tests_above_run", () => {
    const covered = [
      "http.client-error",
      "nav.child-in-menu",
      "nav.monitor-as-table",
      "nav.orphan-page",
      "table.value-dropped",
      "data.unfiltered-related",
    ];

    expect([...CRAWL_RULES].sort()).toEqual(covered.sort());
  });
});
