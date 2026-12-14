import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "vitest-browser-react";
import { axeInBothSchemes } from "../axe";
import { createTestAdmin, customer, order, product } from "../factories";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { lumen } from "../msw/lumen";
import { teamflowAdmin } from "../msw/teamflow";
import type { Sent } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const ORG = "00000000-0000-4000-8000-000000000001";
const TASK = "00000000-0000-4000-8000-0000000000b1";
const MAYA = "00000000-0000-4000-8000-0000000000a1";
const IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const PERSON = { resources: { customers: { fields: { email: { type: "email" as const } } } } };
const PHONE_TABS = 5;
const MANY_TASKS = 6;
const HALF_PANEL_PX = 400;
const PHONE_WIDTH = 390;
const CHIP_FLOOR_PX = 120;
const ORDERS = [order(1, { customer_id: 4 }), order(2, { customer_id: 4 })];

function maya() {
  return {
    id: MAYA,
    name: "Maya Chen",
    avatar_url: null,
    locale: "en-US",
    timezone: "America/Chicago",
    phones: ["+1 312 555 0100"],
    socials: [],
    created_at: "2026-01-04T09:00:00Z",
  };
}

function slot(name: string): Element | null {
  return document.querySelector(`[data-slot="${name}"]`);
}

afterEach(() => cleanup());

describe("record layouts by shape", () => {
  it("should_lay_out_a_customer_as_a_profile_with_key_numbers_and_tabs", async () => {
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
    });

    await expect.poll(() => slot("record-profile")).not.toBeNull();
    await expect.element(screen.getByRole("heading", { name: "Ada Park", level: 1 })).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Email Ada Park" }))
      .toHaveAttribute("href", "mailto:customer4@example.test");
    await expect.poll(() => slot("key-numbers")?.textContent).toContain("2");
  });

  it("should_wrap_the_profile_actions_under_a_long_name_on_a_phone", async () => {
    const name = "Wendy Hermiston-Vandenberghe";
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () =>
            customer(4, { name, phone: "+1 312 555 0100", email: "wendy@example.test" }),
          ),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      records: { customers: { header: ["email", "created_at"] } },
      viewport: { width: PHONE_WIDTH, height: 844 },
    });
    const heading = screen.getByRole("heading", { name, level: 1 });
    await expect.element(heading).toBeVisible();

    const box = heading.element().getBoundingClientRect();
    const line = Number.parseFloat(getComputedStyle(heading.element()).lineHeight);
    expect(box.width).toBeGreaterThan(PHONE_WIDTH / 2);
    expect(box.height).toBeLessThanOrEqual(line * 2);
  });

  it("should_collapse_key_numbers_when_the_record_has_no_related_records", async () => {
    const { screen } = await renderShell("/customers/5", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(5, { name: "Bo Lind" })),
          lumen.list("orders", []),
          lumen.list("customers", [customer(5)]),
        ],
        PERSON,
      ),
    });

    await expect.element(screen.getByRole("heading", { name: "Bo Lind", level: 1 })).toBeVisible();
    await expect
      .poll(() => document.querySelectorAll('[data-slot="key-number"] [aria-busy]').length)
      .toBe(0);
    expect(document.querySelectorAll('[data-slot="key-number"]')).toHaveLength(0);
    expect(screen.getByRole("tab", { name: /^Orders/ }).query()).toBeNull();
  });

  it("should_lay_out_a_product_as_a_document_with_a_hero_image", async () => {
    await renderShell("/products/1", {
      admin: createTestAdmin([
        lumen.record("products", () =>
          product(1, { images: [{ id: 1, url: IMAGE, width: 1, height: 1, position: 1 }] }),
        ),
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
      ]),
    });

    await expect.poll(() => slot("record-document")).not.toBeNull();
    expect(slot("record-hero")?.getAttribute("src")).toBe(IMAGE);
  });

  it("should_lay_out_a_task_as_a_ticket_with_its_thread_and_reply", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/tasks/${TASK}`, {
      admin: teamflowAdmin(
        {
          tasks: [
            {
              id: TASK,
              organization_id: ORG,
              title: "Ship export",
              description: "Behind a flag first.",
              status: "todo",
            },
          ],
          comments: [
            {
              id: "c1",
              organization_id: ORG,
              task_id: TASK,
              author_id: MAYA,
              body: "Paired on this today",
              created_at: "2026-11-01T09:00:00Z",
            },
          ],
          profiles: [{ id: MAYA, name: "Maya Chen", avatar_url: null }],
        },
        sent,
        { tasks: { status: { type: "enum", enumValues: ["todo", "done"] } } },
      ),
    });

    await expect.poll(() => slot("record-ticket")).not.toBeNull();
    await expect.element(screen.getByText("Paired on this today")).toBeVisible();
    await screen.getByRole("textbox", { name: "Body" }).fill("On it");
    await screen.getByRole("button", { name: "Post" }).click();

    await expect
      .poll(() => sent.find((entry) => entry.table === "comments")?.body)
      .toMatchObject({ task_id: TASK, body: "On it" });
  });

  it("should_not_list_the_creators_other_tasks_on_a_ticket", async () => {
    const other = { id: "t2", organization_id: ORG, title: "Draft notes", created_by: MAYA };
    const { screen } = await renderShell(`/tasks/${TASK}`, {
      admin: teamflowAdmin(
        {
          tasks: [
            { id: TASK, organization_id: ORG, title: "Ship export", created_by: MAYA },
            other,
          ],
          comments: [],
          profiles: [{ id: MAYA, name: "Maya Chen", avatar_url: null }],
        },
        [],
        { tasks: { status: { type: "enum", enumValues: ["todo", "done"] } } },
      ),
    });

    await expect.poll(() => slot("record-ticket")).not.toBeNull();
    await expect.element(screen.getByText("Maya Chen").last()).toBeVisible();
    await settled();
    expect(screen.getByText("Draft notes").query()).toBeNull();
  });

  it("should_put_the_ticket_facts_above_its_description_on_a_phone", async () => {
    const { screen } = await renderShell(`/tasks/${TASK}`, {
      admin: teamflowAdmin(
        {
          tasks: [
            {
              id: TASK,
              organization_id: ORG,
              title: "Ship export",
              status: "todo",
              description: "Pair with support to confirm the steps.",
            },
          ],
          comments: [],
        },
        [],
        { tasks: { status: { type: "enum", enumValues: ["todo", "done"] } } },
      ),
      viewport: { width: 390, height: 844 },
    });
    const description = screen.getByText("Pair with support to confirm the steps.");
    await expect.element(description).toBeVisible();

    const rail = [...document.querySelectorAll<HTMLElement>('[data-slot="record-rail"]')].find(
      (element) => element.getClientRects().length > 0,
    );
    expect(rail?.getBoundingClientRect().top ?? Infinity).toBeLessThan(
      description.element().getBoundingClientRect().top,
    );
  });

  it("should_not_list_the_assignees_other_tasks_on_a_ticket", async () => {
    const assigned = { organization_id: ORG, assignee_id: MAYA, created_by: MAYA };
    const { screen } = await renderShell(`/tasks/${TASK}`, {
      admin: teamflowAdmin(
        {
          tasks: [
            { id: TASK, title: "Ship export", ...assigned },
            { id: "t2", title: "Draft notes", ...assigned },
          ],
          comments: [],
          profiles: [{ id: MAYA, name: "Maya Chen", avatar_url: null }],
        },
        [],
        { tasks: { status: { type: "enum", enumValues: ["todo", "done"] } } },
      ),
    });

    await expect.poll(() => slot("record-ticket")).not.toBeNull();
    await expect.element(screen.getByText("Maya Chen").last()).toBeVisible();
    await settled();
    expect(screen.getByText("Draft notes").query()).toBeNull();
  });

  it("should_frame_the_ticket_thread_and_rail_as_panels_like_other_record_pages", async () => {
    await renderShell(`/tasks/${TASK}`, {
      admin: teamflowAdmin(
        {
          tasks: [{ id: TASK, organization_id: ORG, title: "Ship export", status: "todo" }],
        },
        [],
        { tasks: { status: { type: "enum", enumValues: ["todo", "done"] } } },
      ),
    });
    await expect.poll(() => slot("record-ticket")).not.toBeNull();

    const columns = [...(slot("record-ticket")?.children ?? [])];
    expect(columns.map((column) => column.hasAttribute("data-panel"))).toEqual([true, true]);
  });

  it("should_put_the_title_and_actions_above_the_map_and_charts_of_an_asset", async () => {
    const { screen } = await renderShell("/vehicles/v1", {
      admin: fleetAdmin({
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 38.72, longitude: -9.14, odometer: 1 }],
        telemetryPoints: [],
      }),
      records: { vehicles: "asset" },
    });
    const title = screen.getByRole("heading", { name: "FW-0001", level: 1 });
    await expect.element(title).toBeVisible();
    await expect.poll(() => slot("asset-header")).not.toBeNull();

    const media = slot("asset-header")?.getBoundingClientRect();
    const page = slot("record-asset")?.getBoundingClientRect();
    expect(title.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(media?.top ?? 0);
    expect(media?.width).toBe(page?.width);
  });

  it("should_put_the_title_above_the_route_map_of_a_trip", async () => {
    const stop = (id: string, sequence: number) => ({
      id,
      tripId: "t1",
      sequence,
      name: `Stop ${sequence}`,
      latitude: 38.72 + sequence,
      longitude: -9.14,
      eta: "2026-11-15T10:00:00Z",
      arrivedAt: null,
    });
    const { screen } = await renderShell("/trips/t1", {
      admin: fleetAdmin({
        trips: [{ id: "t1", reference: "TR-1", status: "PLANNED" }],
        stops: [stop("s1", 1), stop("s2", 2)],
      }),
    });
    const title = screen.getByRole("heading", { name: "TR-1", level: 1 });
    await expect.element(title).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="map-view"]')).not.toBeNull();

    const map = document.querySelector('[data-slot="map-view"]')?.getBoundingClientRect().top ?? 0;
    expect(title.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(map);
  });

  it("should_show_the_lead_related_list_on_the_overview_without_a_tab_for_it", async () => {
    const many = Array.from({ length: MANY_TASKS }, (_, index) =>
      order(index + 1, { customer_id: 4 }),
    );
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", many),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
    });
    await expect.poll(() => slot("related-list")).not.toBeNull();

    expect(screen.getByRole("tab", { name: /^Orders/ }).query()).toBeNull();
    expect(slot("tabs-list")).toBeNull();
  });

  it("should_move_the_rail_into_an_empty_profile_overview", async () => {
    await renderShell(`/profiles/${MAYA}`, {
      admin: teamflowAdmin({ profiles: [maya()] }),
      viewport: { width: 1440, height: 900 },
    });
    const rail = () => document.querySelector<HTMLElement>('[data-slot="record-rail-panel"]');
    await expect.poll(() => rail()?.textContent ?? "").toContain("American English");

    const panel = document.querySelector<HTMLElement>('[data-slot="tabs-content"]');
    expect(rail()?.getBoundingClientRect().left).toBeLessThan(
      (panel?.getBoundingClientRect().left ?? 0) + HALF_PANEL_PX,
    );
  });

  it("should_show_a_profile_picture_once_in_the_header_and_not_again_in_the_rail", async () => {
    await renderShell(`/profiles/${MAYA}`, {
      admin: teamflowAdmin({ profiles: [{ ...maya(), avatar_url: IMAGE }] }),
      viewport: { width: 1440, height: 900 },
    });
    const rail = () => document.querySelector<HTMLElement>('[data-slot="record-rail-panel"]');
    await expect.poll(() => rail()?.textContent ?? "").toContain("American English");

    expect(slot("record-profile")?.querySelector(`header img[src="${IMAGE}"]`)).not.toBeNull();
    expect(slot("record-image")).toBeNull();
  });

  it("should_show_only_related_tabs_with_records_and_preview_the_first_on_the_overview", async () => {
    const { screen } = await renderShell(`/profiles/${MAYA}`, {
      admin: teamflowAdmin({
        profiles: [maya()],
        memberships: [{ id: "m1", organization_id: ORG, user_id: MAYA, role: "owner" }],
        tasks: Array.from({ length: MANY_TASKS }, (_, index) => ({
          id: `${TASK}-${index}`,
          organization_id: ORG,
          title: `Measure gradebook export ${index}`,
          status: "todo",
          created_by: MAYA,
          created_at: "2026-11-01T09:00:00Z",
        })),
      }),
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => slot("related-list")?.textContent ?? "").toContain("Tasks");

    expect(screen.getByRole("tab", { name: /Comments/ }).query()).toBeNull();
    expect(screen.getByRole("tab", { name: /Memberships/ }).query()).toBeNull();
    expect(slot("record-profile")?.textContent).not.toContain("Memberships");
  });

  it("should_keep_many_record_tabs_on_one_line_above_the_content_on_a_phone", async () => {
    const own = { organization_id: ORG, created_at: "2026-11-01T09:00:00Z" };
    await renderShell(`/profiles/${MAYA}`, {
      admin: teamflowAdmin({
        profiles: [maya()],
        activity_log: [{ id: "a1", ...own, actor_id: MAYA, action: "created" }],
        comments: [{ id: "c1", ...own, task_id: TASK, author_id: MAYA, body: "Looks good" }],
        invitations: [{ id: "i1", ...own, email: "a@x.test", invited_by: MAYA, accepted_by: MAYA }],
        memberships: [{ id: "m1", ...own, user_id: MAYA, role: "owner" }],
        tasks: [{ id: TASK, ...own, title: "Export", status: "todo", created_by: MAYA }],
      }),
      viewport: { width: 390, height: 844 },
    });
    const tabs = () => [...document.querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]')];
    await expect.poll(() => tabs().length).toBeGreaterThanOrEqual(PHONE_TABS);

    const list = document.querySelector<HTMLElement>('[data-slot="tabs-list"]');
    const tops = new Set(tabs().map((tab) => Math.round(tab.getBoundingClientRect().top)));
    const panel = document.querySelector<HTMLElement>('[data-slot="tabs-content"]');
    expect(tops.size).toBe(1);
    expect(list?.getBoundingClientRect().bottom ?? 0).toBeLessThanOrEqual(
      panel?.getBoundingClientRect().top ?? 0,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE_WIDTH);
  });

  it("should_have_no_axe_violations_on_a_profile", async () => {
    await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
    });
    await expect.poll(() => slot("record-profile")).not.toBeNull();

    expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
  });
});

describe("record titles", () => {
  it("should_not_repeat_the_field_a_title_is_taken_from", async () => {
    const notes = "Congestion near Munich";
    const { screen } = await renderShell("/maintenanceEvents/m1", {
      admin: fleetAdmin({
        maintenanceEvents: [
          { id: "m1", type: "inspection", notes, scheduledAt: "2026-11-15T10:00:00Z", cost: 90 },
        ],
      }),
    });

    await expect.element(screen.getByRole("heading", { name: notes, level: 1 })).toBeVisible();
    expect(screen.getByRole("heading", { name: "notes", level: 2 }).query()).toBeNull();
    expect(screen.getByText(notes).elements()).toHaveLength(2);
  });
});

describe("thin records", () => {
  it("should_show_more_rows_when_one_list_is_the_main_content_of_a_page", async () => {
    const many = Array.from({ length: 12 }, (_, index) => order(index + 1, { customer_id: 4 }));
    await renderShell("/customers/4", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(4, { name: "Ada Park" })),
        lumen.list("orders", many),
        lumen.list("customers", [customer(4)]),
      ]),
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length,
      )
      .toBeGreaterThan(8);
  });
});

describe("thin profiles", () => {
  it("should_show_ten_rows_of_the_lead_list_on_a_profile_overview", async () => {
    const many = Array.from({ length: 12 }, (_, index) => order(index + 1, { customer_id: 4 }));
    await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", many),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => slot("record-profile")).not.toBeNull();

    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length,
      )
      .toBeGreaterThan(8);
  });
});

describe("profile contact actions", () => {
  it("should_render_the_mail_action_as_a_link_without_a_button_warning", async () => {
    const warn = vi.spyOn(console, "error");
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () =>
            customer(4, { name: "Ada Park", email: "ada.park@example.test" }),
          ),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      viewport: { width: 1440, height: 900 },
    });

    const mail = screen.getByRole("link", { name: /Email Ada Park/ });
    await expect.element(mail).toBeVisible();
    expect(mail.element().getAttribute("href")).toBe("mailto:ada.park@example.test");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("nativeButton");
    warn.mockRestore();
  });
});

describe("profile header on a phone", () => {
  it("should_wrap_an_email_in_the_title_and_subtitle_instead_of_cutting_it", async () => {
    const email = "benoit.francois.longname@example.net";
    await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: email, email })),
          lumen.list("orders", ORDERS),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      viewport: { width: PHONE_WIDTH, height: 844 },
    });
    const header = () => slot("record-profile")?.querySelector("header");
    await expect.poll(() => header()?.querySelector("h1")?.textContent).toBe(email);

    const cut = [...(header()?.querySelectorAll<HTMLElement>("h1, p") ?? [])].filter(
      (element) => element.scrollWidth > element.clientWidth + 1,
    );
    expect(cut.map((element) => element.textContent)).toEqual([]);
  });
});

describe("short related lists", () => {
  it("should_show_every_row_when_only_one_or_two_would_stay_behind_view_all", async () => {
    const orders = Array.from({ length: 11 }, (_, index) => order(index + 1, { customer_id: 4 }));
    const { screen } = await renderShell("/customers/4", {
      admin: createTestAdmin(
        [
          lumen.record("customers", () => customer(4, { name: "Ada Park" })),
          lumen.list("orders", orders),
          lumen.list("customers", [customer(4)]),
        ],
        PERSON,
      ),
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => slot("record-profile")).not.toBeNull();

    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]').length,
      )
      .toBe(orders.length);
    expect(screen.getByRole("button", { name: /View all/ }).query()).toBeNull();
  });
});

describe("inferred relations", () => {
  it("should_list_a_drivers_trips_when_only_the_trip_points_at_the_driver", async () => {
    await renderShell("/drivers/d1", {
      admin: fleetAdmin({
        drivers: [{ id: "d1", name: "Aïcha Benali" }],
        trips: [{ id: "t1", reference: "TR-1", driverId: "d1", status: "PLANNED" }],
      }),
    });

    await expect.poll(() => slot("related-list")?.textContent ?? "").toContain("Planned");
  });

  it("should_leave_columns_that_are_empty_on_every_row_out_of_a_related_list", async () => {
    await renderShell("/drivers/d1", {
      admin: fleetAdmin({
        drivers: [{ id: "d1", name: "Aïcha Benali" }],
        trips: [
          { id: "t1", reference: "TR-1", driverId: "d1", status: "PLANNED" },
          { id: "t2", reference: "TR-2", driverId: "d1", status: "DELIVERED" },
        ],
      }),
    });
    await expect.poll(() => slot("related-list")?.textContent ?? "").toContain("Planned");

    const headers = [...(slot("related-list")?.querySelectorAll("th") ?? [])].map(
      (header) => header.textContent,
    );
    expect(headers).not.toContain("actualStart");
    expect(headers).not.toContain("vehicleId");
  });

  it("should_open_a_schedule_list_at_the_current_trip_then_the_next", async () => {
    const hour = 3_600_000;
    const at = (offset: number) => new Date(Date.now() + offset * hour).toISOString();
    const trip = (status: string, start: number, end: number) => ({
      id: status,
      reference: status,
      driverId: "d1",
      status,
      scheduledStart: at(start),
      scheduledEnd: at(end),
    });
    await renderShell("/drivers/d1", {
      admin: fleetAdmin({
        drivers: [{ id: "d1", name: "Aïcha Benali" }],
        trips: [
          trip("DELIVERED", -30, -26),
          trip("DELAYED", 400, 404),
          trip("IN_TRANSIT", -1, 3),
          trip("DISPATCHED", 20, 24),
        ],
      }),
    });

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-slot="related-list"] tr[data-slot="row"]')]
          .map((row) => row.querySelector('[data-col="status"]')?.textContent)
          .slice(0, 2),
      )
      .toEqual(["In transit", "Dispatched"]);
  });

  it("should_list_other_records_of_the_same_parent_on_a_childless_record", async () => {
    const event = (id: string, notes: string) => ({
      id,
      vehicleId: "v1",
      type: "inspection",
      notes,
      scheduledAt: "2026-11-15T10:00:00Z",
      cost: 90,
    });
    await renderShell("/maintenanceEvents/m1", {
      admin: fleetAdmin({
        vehicles: [{ id: "v1", plate: "FW-0009", latitude: 1, longitude: 1, odometer: 1 }],
        maintenanceEvents: [event("m1", "Brakes"), event("m2", "Tires")],
      }),
    });

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-slot="related-list"]')]
          .map((list) => list.textContent)
          .join(" "),
      )
      .toContain("Tires");
  });
});

describe("event records", () => {
  const EVENT = 7;
  const people = {
    type: "relation",
    relation: { resource: "profiles", kind: "belongsTo" },
  } as const;

  function eventAdmin() {
    return teamflowAdmin(
      {
        activity_log: [
          {
            id: EVENT,
            organization_id: ORG,
            actor_id: MAYA,
            action: "task.status_changed",
            payload: { task_id: TASK, from: "todo", to: "done" },
            created_at: "2026-11-01T09:00:00Z",
          },
        ],
        tasks: [
          {
            id: TASK,
            organization_id: ORG,
            title: "Ship export",
            status: "done",
            created_by: MAYA,
          },
          { id: "t2", organization_id: ORG, title: "Draft notes", created_by: MAYA },
        ],
        comments: [],
        profiles: [{ id: MAYA, name: "Maya Chen", avatar_url: null }],
      },
      [],
      {
        tasks: { status: { type: "enum", enumValues: ["todo", "done"] } },
        activity_log: {
          actor_id: people,
          action: { type: "enum", enumValues: ["task.status_changed"] },
        },
      },
      {},
      { activity_log: ["organization_id"] },
    );
  }

  it("should_lead_an_event_record_with_its_target_and_change", async () => {
    await renderShell(`/activity-log/${EVENT}`, { admin: eventAdmin() });

    await expect.poll(() => slot("feed-event")?.textContent).toContain("Ship export");
    expect(slot("feed-change")?.textContent).toMatch(/todo.*done/i);
    await expect.poll(() => slot("record-context")).not.toBeNull();
  });

  it("should_show_the_target_of_each_event_in_a_table", async () => {
    await renderShell("/activity-log", { admin: eventAdmin() });

    await expect
      .poll(
        () => document.querySelector('tr[data-slot="row"] [data-slot="feed-event"]')?.textContent,
      )
      .toContain("Ship export");
  });

  it("should_lead_the_preview_of_an_event_with_its_target_and_change", async () => {
    await renderShell(`/activity-log?view=table&peek=${EVENT}`, {
      admin: eventAdmin(),
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .poll(() => document.querySelector('[data-slot="peek"] [data-slot="event-summary"]'))
      .not.toBeNull();
    await expect
      .poll(
        () => document.querySelector('[data-slot="peek"] [data-slot="feed-event"]')?.textContent,
      )
      .toContain("Ship export");
  });

  it("should_keep_the_target_on_the_stacked_rows_of_an_event_list", async () => {
    await renderShell("/activity-log?view=table", {
      admin: eventAdmin(),
      viewport: { width: 390, height: 844 },
    });

    await expect
      .poll(
        () =>
          document.querySelector('[data-slot="stacked-row"] [data-slot="feed-event"]')?.textContent,
      )
      .toContain("Ship export");
  });

  it("should_keep_an_event_target_chip_readable_in_an_embedded_activity_list", async () => {
    const title = "Measure gradebook export for every class section";
    await renderShell(`/profiles/${MAYA}`, {
      admin: teamflowAdmin(
        {
          profiles: [{ id: MAYA, name: "Maya Chen", avatar_url: null }],
          activity_log: Array.from({ length: 3 }, (_, index) => ({
            id: index + 1,
            organization_id: ORG,
            actor_id: MAYA,
            action: "task.status_changed",
            payload: { task_id: TASK, from: "todo", to: "done" },
            created_at: "2026-11-01T09:00:00Z",
          })),
          tasks: [{ id: TASK, organization_id: ORG, title, status: "done", created_by: MAYA }],
          comments: [],
        },
        [],
        {
          tasks: { status: { type: "enum", enumValues: ["todo", "done"] } },
          activity_log: {
            actor_id: people,
            action: { type: "enum", enumValues: ["task.status_changed"] },
          },
        },
        {},
        { activity_log: ["organization_id"] },
      ),
      viewport: { width: 1100, height: 800 },
    });
    const widths = () =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-slot="related-list"] [data-slot="feed-event"] [data-slot="chip"]',
        ),
      ]
        .map((chip) => chip.getBoundingClientRect().width)
        .filter((width) => width > 0);
    await expect.poll(() => widths().length).toBeGreaterThan(0);

    expect(Math.min(...widths())).toBeGreaterThanOrEqual(CHIP_FLOOR_PX);
  });

  it("should_not_fill_an_event_record_with_the_actors_lists", async () => {
    const { screen } = await renderShell(`/activity-log/${EVENT}`, { admin: eventAdmin() });

    await expect.poll(() => slot("feed-event")).not.toBeNull();
    await settled();
    expect(screen.getByText("Draft notes").query()).toBeNull();
    expect(screen.getByRole("heading", { name: /Maya Chen/, level: 2 }).query()).toBeNull();
  });
});

describe("record lists", () => {
  it("should_set_short_tokens_side_by_side_instead_of_one_per_row", async () => {
    await renderShell("/drivers/d1", {
      admin: fleetAdmin({
        drivers: [{ id: "d1", name: "Aïcha Benali", licenseClasses: ["B", "C", "CE"] }],
      }),
      viewport: { width: 1440, height: 900 },
    });
    const token = (text: string) =>
      [...document.querySelectorAll<HTMLElement>("main *")].find(
        (element) => element.children.length === 0 && element.textContent === text,
      );
    await expect.poll(() => token("CE")).toBeDefined();

    const tops = new Set(["B", "C", "CE"].map((text) => token(text)?.getBoundingClientRect().top));
    expect(tops.size).toBe(1);
  });
});
