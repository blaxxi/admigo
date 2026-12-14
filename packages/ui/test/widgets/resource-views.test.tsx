import axe from "axe-core";
import Color from "colorjs.io";
import { addDays, format } from "date-fns";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { axeInBothSchemes } from "../axe";
import { createTestAdmin, customer, hourlyAggregates, lumenSpecWith } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { teamflowAdmin } from "../msw/teamflow";
import type { Sent } from "../msw/teamflow";
import { Dashboard, DashboardRow, MapView } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { clearToasts } from "../toast";
import { settled } from "../settled";

const ORG = "00000000-0000-4000-8000-000000000001";
const MAYA = "00000000-0000-4000-8000-0000000000a1";
const OMAR = "00000000-0000-4000-8000-0000000000a2";
const TASK = "00000000-0000-4000-8000-0000000000b1";
const NATURAL = {};
const BAR_CHROMA_MIN = 0.05;
const TEXT_CONTRAST = 4.5;
const GLYPH_CONTRAST = 3;
const WIDE = { width: 1440, height: 900 } as const;
const MAP_LOAD_MS = 10_000;
const IDLE_MS = 1_000;
const PAGE_ROWS = 50;
const IDLE_CHANGES = 12;
const MAP_LIMIT = 500;
const PHONE_LABEL_PX = 168;
const MAP_MIN_PX = 280;
const DAY = "yyyy-MM-dd";
const CONTROL_PX = 28;
const LATER_DAYS = 40;
const EARLY_DAYS = 70;
const CHIP_FACE_PX = 24;
const HOUR_MS = 3_600_000;
const NOON_HOUR = 12;
const ODD_STEP_MINUTES = 37;
const CROWDED_TRIPS = 520;
const BUSY_DAYS = 28;
const LOAD_MS = 5000;
const TRIPS_A_DAY = 10;
const LONG_TRIP_HOURS = 60;
const LINE_PX = 24;
const OLD_TRIP_HOURS_AGO = 330;
const SHORT_TRIP_HOURS = 3;
const EARLY_WINDOW_HOURS = 320;
const HOURS_IN_DAY = 24;
const LATE_START_HOURS = 0.05;
const MANY_TRIPS = 600;
const BAR_GAP_PX = 8;
const role = { type: "enum", enumValues: ["owner", "member", "viewer"] } as const;
const status = { type: "enum", enumValues: ["planned", "active", "done"] } as const;

function people() {
  return [
    { id: MAYA, name: "Maya Chen", avatar_url: null },
    { id: OMAR, name: "Omar Farouk", avatar_url: null },
  ];
}

function comments() {
  return [
    {
      id: "c2",
      organization_id: ORG,
      task_id: TASK,
      author_id: OMAR,
      body: "Shipped the fix",
      created_at: "2026-11-02T09:00:00Z",
    },
    {
      id: "c1",
      organization_id: ORG,
      task_id: TASK,
      author_id: MAYA,
      body: "First look at the export",
      created_at: "2026-11-01T09:00:00Z",
    },
  ];
}

function selected(): string | undefined {
  return (
    document.querySelector('[data-slot="feed-item"][aria-selected="true"]')?.textContent ??
    undefined
  );
}

async function chosen(text: string): Promise<void> {
  await expect.element(page.getByText(text).first()).toBeVisible();
  await expect.poll(selected).toContain(text);
}

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe("feed view", () => {
  it("should_split_days_at_midnight_in_the_business_time_zone", async () => {
    const late = {
      ...comments()[0],
      id: "c3",
      body: "Late note",
      created_at: "2026-11-02T11:00:00Z",
    };
    await renderShell("/comments", {
      admin: teamflowAdmin({ comments: [late, ...comments()], profiles: people(), tasks: [] }),
      views: NATURAL,
      format: { timeZone: "Pacific/Kiritimati" },
    });
    await chosen("Late note");

    const groups = [...document.querySelectorAll('[data-slot="feed-view"] [role="group"]')];
    expect(groups.map((group) => group.querySelectorAll('[data-slot="feed-item"]').length)).toEqual(
      [1, 1, 1],
    );
  });

  it("should_triage_comments_newest_first_with_j_and_k", async () => {
    await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    await userEvent.keyboard("j");
    await expect.poll(selected).toContain("First look");

    await userEvent.keyboard("k");
    await expect.poll(selected).toContain("Shipped the fix");
  });

  it("should_name_the_open_button_in_sentence_case", async () => {
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    await expect.element(screen.getByRole("button", { name: "Open comments" })).toBeVisible();
  });

  it("should_go_to_the_record_page_instead_of_docking_a_second_preview_when_opening", async () => {
    const { screen, router } = await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }),
      views: NATURAL,
      viewport: WIDE,
    });
    await chosen("Shipped the fix");

    await screen.getByRole("button", { name: "Open comments" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/comments/c2");
    expect(router.state.location.search).not.toHaveProperty("peek");
  });

  it("should_reply_in_the_same_thread_without_opening_the_record", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }, sent),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    await userEvent.keyboard("r");
    await expect.element(screen.getByRole("textbox", { name: "Reply" })).toHaveFocus();
    await userEvent.keyboard("Looks good");
    await screen.getByRole("button", { name: "Send" }).click();

    await expect
      .poll(() => sent.find((entry) => entry.table === "comments")?.body)
      .toMatchObject({ task_id: TASK, body: "Looks good" });
    await expect.element(screen.getByRole("textbox", { name: "Reply" })).toHaveValue("");
  });

  it("should_explain_a_refused_reply_with_the_create_operation_copy", async () => {
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin(
        { comments: comments(), profiles: people(), tasks: [] },
        [],
        {},
        {},
        {},
        async () => undefined,
        {
          createOperations: ["comments"],
          operations: {
            "comments.create": {
              errors: { "409": { message: "This reply was already sent", field: "body" } },
            },
          },
          refuse: { comments: { status: 409, body: { message: "duplicate key value" } } },
        },
      ),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    await userEvent.keyboard("r");
    await userEvent.keyboard("Looks good");
    await screen.getByRole("button", { name: "Send" }).click();

    const reply = screen.getByRole("textbox", { name: "Reply" });
    await expect.element(screen.getByText("This reply was already sent")).toBeVisible();
    await expect.element(reply).toHaveAttribute("aria-invalid", "true");
    await expect.element(reply).toHaveValue("Looks good");
    await clearToasts();
  });

  it("should_leave_filter_only_fields_out_of_the_reading_pane", async () => {
    const filterOnly = {
      name: "created_before",
      type: "datetime",
      label: "Created before",
      nullable: true,
      readOnly: true,
      required: false,
      absentFrom: ["list", "record", "create", "update"],
    } as const;
    await renderShell("/comments", {
      admin: teamflowAdmin(
        { comments: comments(), profiles: people(), tasks: [] },
        [],
        {},
        { comments: [filterOnly] },
      ),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    const pane = () => document.querySelector('[data-slot="feed-reading"]')?.textContent ?? "";
    await expect.poll(pane).toContain("Shipped the fix");
    expect(pane()).not.toContain("Created before");
  });

  it("should_mark_the_selected_item_unread_with_u", async () => {
    const { screen } = await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    await userEvent.keyboard("u");

    await expect
      .poll(() => document.querySelector('[data-slot="feed-item"][data-unread]')?.textContent)
      .toContain("Shipped the fix");
    await expect.element(screen.getByRole("button", { name: "Mark as read" })).toBeVisible();
  });

  it("should_keep_the_reading_header_apart_and_the_author_whole_on_a_laptop", async () => {
    await renderShell("/comments", {
      admin: teamflowAdmin({ comments: comments(), profiles: people(), tasks: [] }),
      views: NATURAL,
      viewport: { width: 1100, height: 800 },
    });
    await chosen("Shipped the fix");

    const header = document.querySelector('[data-slot="feed-reading"] > header');
    const parts = [
      ...(header?.querySelectorAll<HTMLElement>(":scope > button, [data-slot=feed-time]") ?? []),
    ].map((part) => part.getBoundingClientRect());
    const overlaps = parts.flatMap((box, index) =>
      parts
        .slice(index + 1)
        .filter(
          (other) =>
            box.left < other.right - 1 &&
            other.left < box.right - 1 &&
            box.top < other.bottom - 1 &&
            other.top < box.bottom - 1,
        ),
    );
    const cut = [...(header?.querySelectorAll<HTMLElement>("*") ?? [])].filter(
      (part) =>
        part.children.length === 0 &&
        part.clientWidth > 1 &&
        part.scrollWidth > part.clientWidth + 1,
    );
    expect(overlaps).toEqual([]);
    expect(cut.map((part) => part.textContent)).toEqual([]);
  });

  it("should_have_no_axe_violations_in_light_and_dark", async () => {
    await renderShell("/comments", {
      admin: teamflowAdmin({
        comments: comments(),
        profiles: people(),
        tasks: [{ id: TASK, organization_id: ORG, title: "Ship export", status: "todo" }],
      }),
      views: NATURAL,
    });
    await chosen("Shipped the fix");

    expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
  });
});

describe("feed reading pane", () => {
  const task = { id: TASK, organization_id: ORG, title: "Ship export", status: "todo" };
  const event = (action: string, payload: Readonly<Record<string, unknown>>) => ({
    id: 1,
    organization_id: ORG,
    actor_id: MAYA,
    action,
    payload,
    created_at: "2026-11-02T09:00:00Z",
  });
  const pane = () => document.querySelector('[data-slot="feed-reading"]');

  it("should_show_the_comment_text_and_its_task_when_an_event_names_a_comment", async () => {
    await renderShell("/activity_log", {
      admin: teamflowAdmin({
        activity_log: [event("comments.insert", { id: "c1", task_id: TASK })],
        comments: comments(),
        tasks: [task],
        profiles: people(),
      }),
      views: { activity_log: "feed" },
    });

    await expect
      .poll(() => pane()?.querySelector('[data-slot="feed-subject"]')?.textContent)
      .toBe("First look at the export");
    await expect
      .poll(() => pane()?.querySelector('[data-slot="feed-context"]')?.textContent)
      .toContain("Ship export");
  });

  it("should_show_the_subject_record_when_an_event_has_no_target", async () => {
    await renderShell("/activity_log", {
      admin: teamflowAdmin({
        activity_log: [event("tasks.insert", { id: TASK })],
        tasks: [task],
        profiles: people(),
      }),
      views: { activity_log: "feed" },
    });

    await expect
      .poll(() => pane()?.querySelector('[data-slot="feed-context"]')?.textContent)
      .toContain("Ship export");
    expect(pane()?.querySelector('[data-slot="feed-subject"]')).toBeNull();
  });
});

describe("event table", () => {
  it("should_size_the_event_name_column_to_the_names_it_shows", async () => {
    const task = { id: TASK, organization_id: ORG, title: "Ship export", status: "todo" };
    await renderShell("/activity_log", {
      admin: teamflowAdmin({
        activity_log: [1, 2, 3].map((id) => ({
          id,
          organization_id: ORG,
          actor_id: MAYA,
          action: "tasks.update",
          payload: { id: TASK, status: "done" },
          created_at: "2026-11-02T09:00:00Z",
        })),
        tasks: [task],
        profiles: people(),
      }),
      views: { activity_log: "table" },
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => document.querySelector("tbody tr")).not.toBeNull();
    await expect
      .poll(() => document.querySelector("tbody tr")?.textContent ?? "")
      .toContain("Maya");

    const cut = [...document.querySelectorAll<HTMLElement>("tbody tr:first-child td *")].filter(
      (part) =>
        part.children.length === 0 &&
        part.textContent !== "" &&
        part.clientWidth > 1 &&
        part.scrollWidth > part.clientWidth + 1,
    );
    expect(cut.map((part) => part.textContent)).toEqual([]);
  });
});

describe("feed of records without an author", () => {
  const TRIP = "t1";
  const incident = (id: string, type: string, severity: string, notes: string) => ({
    id,
    tripId: TRIP,
    type,
    severity,
    notes,
    occurredAt: "2026-11-14T22:53:00Z",
  });
  const admin = () =>
    fleetAdmin(
      {
        incidents: [
          incident("i1", "traffic", "HIGH", "Congestion near Munich"),
          incident("i2", "weather", "LOW", "Heavy rain near Lisbon"),
        ],
        trips: [{ id: TRIP, reference: "TR-19976", status: "DISPATCHED" }],
      },
      {
        resources: {
          incidents: {
            fields: {
              type: {
                type: "enum",
                enumValues: ["traffic", "weather"],
                enumLabels: { traffic: "Traffic", weather: "Weather" },
              },
            },
          },
        },
      },
    );
  const statuses = {
    "incidents.severity": {
      LOW: { glyph: "dashed", hue: "neutral" },
      HIGH: { glyph: "filled", hue: "amber" },
    },
  } as const;
  const items = () => [...document.querySelectorAll('[data-slot="feed-item"]')];
  const pane = () => document.querySelector('[data-slot="feed-reading"]');

  it("should_head_each_item_with_its_kind_and_mark_it_with_its_severity", async () => {
    await renderShell("/incidents", { admin: admin(), statuses, views: { incidents: "feed" } });
    await expect.poll(() => items().length).toBe(2);

    const headings = items().map(
      (item) => item.querySelector('[data-slot="feed-heading"]')?.textContent,
    );
    const hues = items().map((item) =>
      item.querySelector('[data-slot="feed-heading"] svg[data-hue]')?.getAttribute("data-hue"),
    );
    expect(headings).toEqual(["Traffic", "Weather"]);
    expect(hues).toEqual(["amber", "neutral"]);
  });

  it("should_read_without_a_reply_box_a_thread_or_a_repeated_trip", async () => {
    const { screen } = await renderShell("/incidents", {
      admin: admin(),
      statuses,
      views: { incidents: "feed" },
    });
    await expect
      .poll(() => pane()?.querySelector('[data-slot="feed-context"]')?.textContent ?? "")
      .toContain("TR-19976");

    const chips = [...(pane()?.querySelectorAll('[data-slot="chip"]') ?? [])].filter(
      (chip) => chip.closest('[data-slot="feed-context"]') === null,
    );
    expect(chips.filter((chip) => chip.textContent?.includes("TR-19976"))).toHaveLength(0);
    expect(pane()?.querySelector('[aria-label="Thread"]')).toBeNull();
    expect(pane()?.textContent).toContain("Congestion near Munich");
    await expect.element(screen.getByRole("textbox", { name: "Reply" })).not.toBeInTheDocument();
  });
});

describe("directory view", () => {
  it("should_change_a_member_role_from_the_card", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell("/memberships?view=directory", {
      admin: teamflowAdmin(
        {
          memberships: [
            {
              organization_id: ORG,
              user_id: MAYA,
              role: "member",
              created_at: "2026-11-01T09:00:00Z",
            },
          ],
          profiles: people(),
        },
        sent,
        { memberships: { role } },
      ),
      views: NATURAL,
    });
    await expect.element(screen.getByText("Maya Chen").first()).toBeVisible();

    await screen.getByRole("button", { name: /Change Role/ }).click();
    await screen.getByRole("option", { name: "Owner" }).click();

    await expect
      .poll(() => sent.find((entry) => entry.table === "memberships")?.body)
      .toMatchObject({ role: "owner" });
    await expect.poll(() => document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("should_offer_quick_contact_for_customers", async () => {
    const { screen } = await renderShell("/customers?view=directory", {
      admin: createTestAdmin([lumen.list("customers", [customer(1, { name: "Ada Park" })])], {
        resources: { customers: { fields: { email: { type: "email" } } } },
      }),
      views: NATURAL,
    });

    await expect
      .element(screen.getByRole("link", { name: "Email Ada Park" }))
      .toHaveAttribute("href", "mailto:customer1@example.test");
  });

  it("should_start_the_date_on_a_card_on_its_own_line_so_cards_end_alike", async () => {
    await renderShell("/customers?view=directory", {
      admin: createTestAdmin(
        [
          lumen.list("customers", [
            customer(1, {
              name: "Ada Park",
              phones: ["+14155550100"],
              created_at: "2025-09-20T10:56:00Z",
            }),
          ]),
        ],
        { resources: { customers: { fields: { email: { type: "email" } } } } },
      ),
      views: NATURAL,
    });
    await expect.poll(() => document.querySelector('[data-slot="card-date"]')).not.toBeNull();

    const facts = document
      .querySelector('[data-slot="card-facts"]')
      ?.firstElementChild?.getBoundingClientRect();
    const date = document.querySelector('[data-slot="card-date"]')?.getBoundingClientRect();
    expect(Math.round(date?.left ?? 0)).toBe(Math.round(facts?.left ?? -1));
  });

  it("should_label_the_date_on_a_card_as_since_when_it_is_the_creation_time", async () => {
    await renderShell("/customers?view=directory", {
      admin: createTestAdmin(
        [
          lumen.list("customers", [
            customer(1, { name: "Ada Park", created_at: "2025-09-20T10:56:00Z" }),
          ]),
        ],
        {
          resources: { customers: { fields: { email: { type: "email" } } } },
        },
      ),
      views: NATURAL,
      i18n: {
        overrides: { en: { app: { resources: { customers: { label_one: "Customer" } } } } },
      },
    });
    await expect.poll(() => document.querySelector('[data-slot="person-card"]')).not.toBeNull();

    const facts = document.querySelector('[data-slot="card-facts"]')?.textContent ?? "";
    expect(facts).toMatch(/^Customer since\s*Sep 20, 2025$/u);
  });
});

describe("lookup view", () => {
  it("should_add_and_delete_tags_inline", async () => {
    const created: unknown[] = [];
    let removed = false;
    const { screen } = await renderShell("/tags?view=lookup", {
      admin: createTestAdmin([
        lumen.list("tags", [{ id: 1, name: "Bestseller", color: "amber" }]),
        http.post(`${LUMEN_BASE_URL}/tags`, async ({ request }) => {
          created.push(await request.json());
          return HttpResponse.json(
            { data: { id: 2, name: "Gift", color: "red" } },
            { status: 201 },
          );
        }),
        http.delete(`${LUMEN_BASE_URL}/tags/:id`, () => {
          removed = true;
          return new HttpResponse(null, { status: 204 });
        }),
      ]),
      views: NATURAL,
    });
    await expect.element(screen.getByText("Bestseller")).toBeVisible();

    await screen.getByRole("textbox", { name: /New/ }).fill("Gift");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => created[0]).toMatchObject({ name: "Gift" });

    await screen.getByRole("button", { name: "Delete Bestseller" }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => removed).toBe(true);
  });
});

describe("lookup view errors", () => {
  it("should_explain_a_refused_add_with_the_create_operation_copy", async () => {
    const { screen } = await renderShell("/tags?view=lookup", {
      admin: createTestAdmin(
        [
          lumen.list("tags", [{ id: 1, name: "Bestseller", color: "amber" }]),
          http.post(`${LUMEN_BASE_URL}/tags`, () =>
            HttpResponse.json({ message: "Conflict" }, { status: 409 }),
          ),
        ],
        {
          operations: {
            "tags.store": {
              errors: { "409": { message: "This tag name is taken", field: "name" } },
            },
          },
        },
      ),
      views: NATURAL,
    });
    await expect.element(screen.getByText("Bestseller")).toBeVisible();

    const box = screen.getByRole("textbox", { name: /New/ });
    await box.fill("Bestseller");
    await userEvent.keyboard("{Enter}");

    await expect.element(screen.getByText("This tag name is taken")).toBeVisible();
    await expect.element(box).toHaveAttribute("aria-invalid", "true");
    await expect.element(box).toHaveValue("Bestseller");
    await clearToasts();
  });
});

describe("schedule views", () => {
  const today = FIXED_NOW;
  beforeEach(() => fixClock());
  afterEach(() => freeClock());
  const due = format(today, DAY);

  it("should_reschedule_a_task_on_the_calendar_with_the_keyboard", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin(
        {
          tasks: [
            { id: TASK, organization_id: ORG, title: "Ship export", status: "todo", due_on: due },
          ],
        },
        sent,
      ),
      views: NATURAL,
    });
    const chip = screen.getByRole("button", { name: "Ship export" });
    await expect.element(chip).toBeVisible();

    await chip.element().focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");

    await expect
      .poll(() => sent.find((entry) => entry.method === "PATCH")?.body)
      .toMatchObject({ due_on: format(addDays(today, 1), DAY) });
    await expect.poll(() => document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  async function touchDrag(from: Element, to: Element, end: "pointerup" | "pointercancel") {
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const at = (rect: DOMRect) => ({ clientX: rect.x + rect.width / 2, clientY: rect.y + 4 });
    const touch = { bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, button: 0 };
    from.dispatchEvent(new PointerEvent("pointerdown", { ...touch, ...at(a) }));
    window.dispatchEvent(new PointerEvent("pointermove", { ...touch, ...at(b) }));
    window.dispatchEvent(new PointerEvent(end, { ...touch, ...at(b) }));
  }

  async function calendarWithTask(sent: Sent[]) {
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin(
        {
          tasks: [
            { id: TASK, organization_id: ORG, title: "Ship export", status: "todo", due_on: due },
          ],
        },
        sent,
      ),
      views: NATURAL,
    });
    const chip = screen.getByRole("button", { name: "Ship export" });
    await expect.element(chip).toBeVisible();
    const next = format(addDays(today, 1), DAY);
    const cell = document.querySelector(`[data-day="${next}"]`);
    if (cell === null) throw new Error("No cell for the next day");
    return { chip: chip.element(), cell, next };
  }

  it("should_reschedule_a_task_when_it_is_dragged_by_touch", async () => {
    const sent: Sent[] = [];
    const { chip, cell, next } = await calendarWithTask(sent);

    await touchDrag(chip, cell, "pointerup");

    await expect
      .poll(() => sent.find((entry) => entry.method === "PATCH")?.body)
      .toMatchObject({ due_on: next });
  });

  it("should_keep_the_date_when_the_browser_cancels_a_touch_drag", async () => {
    const sent: Sent[] = [];
    const { chip, cell } = await calendarWithTask(sent);

    await touchDrag(chip, cell, "pointercancel");
    await expect.poll(() => document.querySelector("[data-over]")).toBeNull();
    const box = cell.getBoundingClientRect();
    window.dispatchEvent(
      new PointerEvent("pointerup", { bubbles: true, clientX: box.x + 4, clientY: box.y + 4 }),
    );
    await settled();

    expect(sent.some((entry) => entry.method === "PATCH")).toBe(false);
  });

  it("should_open_a_quick_create_for_the_clicked_day", async () => {
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin({ tasks: [] }),
      views: NATURAL,
    });
    const cell = document.querySelector<HTMLElement>(`[data-day="${due}"]`);
    await expect.poll(() => document.querySelector(`[data-day="${due}"]`)).not.toBeNull();

    await userEvent.click(
      document.querySelector<HTMLElement>(`[data-day="${due}"]`) ?? cell ?? document.body,
    );

    await expect.element(screen.getByRole("dialog")).toBeVisible();
  });

  it("should_move_and_stretch_a_project_on_the_timeline", async () => {
    const sent: Sent[] = [];
    const start = format(addDays(today, -2), DAY);
    const end = format(addDays(today, 3), DAY);
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Gradebook",
              status: "active",
              starts_on: start,
              ends_on: end,
            },
          ],
        },
        sent,
        { projects: { status } },
      ),
      views: NATURAL,
    });
    const bar = screen.getByRole("button", { name: /^Gradebook,/ });
    await expect.element(bar).toBeVisible();

    await bar.element().focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");

    await expect
      .poll(() => sent.find((entry) => entry.method === "PATCH")?.body)
      .toEqual({ ends_on: format(addDays(today, 4), DAY) });
    await expect.poll(() => document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("should_keep_the_name_of_a_bar_that_began_off_screen_in_view", async () => {
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Student onboarding",
              status: "active",
              starts_on: format(addDays(today, -EARLY_DAYS), DAY),
              ends_on: format(addDays(today, LATER_DAYS), DAY),
            },
          ],
        },
        [],
        { projects: { status } },
      ),
      views: NATURAL,
      viewport: WIDE,
    });
    const bar = screen.getByRole("button", { name: /^Student onboarding,/ });
    await expect.element(bar).toBeVisible();
    const scroller = bar.element().closest<HTMLElement>("[data-scroll=sideways]");
    await expect.poll(() => scroller?.scrollLeft ?? 0).toBeGreaterThan(0);

    const corner = scroller?.querySelector<HTMLElement>("[data-slot=timeline-corner]");
    const edge = (corner ?? scroller)?.getBoundingClientRect().right ?? 0;
    const name = bar.element().querySelector("span.truncate");
    await expect.poll(() => (name?.getBoundingClientRect().left ?? 0) >= edge).toBe(true);
  });

  it("should_keep_the_scale_labels_at_the_start_of_a_scrolled_timeline_whole", async () => {
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Student onboarding",
              status: "active",
              starts_on: format(addDays(today, -EARLY_DAYS), DAY),
              ends_on: format(addDays(today, LATER_DAYS), DAY),
            },
          ],
        },
        [],
        { projects: { status } },
      ),
      views: NATURAL,
      viewport: { width: 390, height: 844 },
    });
    const bar = screen.getByRole("button", { name: /^Student onboarding,/ });
    await expect.element(bar).toBeInTheDocument();
    const scroller = bar.element().closest<HTMLElement>("[data-scroll=sideways]");
    await expect.poll(() => scroller?.scrollLeft ?? 0).toBeGreaterThan(0);

    const corner = scroller?.querySelector<HTMLElement>("[data-slot=timeline-corner]");
    const edge = corner?.getBoundingClientRect().right ?? 0;
    const labels = [
      ...(scroller?.querySelectorAll<HTMLElement>(
        "[data-slot=timeline-period], [data-slot=timeline-unit]",
      ) ?? []),
    ]
      .filter((label) => label.checkVisibility({ visibilityProperty: true }))
      .map((label) => label.getBoundingClientRect());
    const cut = labels.filter((box) => box.left < edge - 1 && box.right > edge + 1);
    const leading = labels.filter((box) => Math.abs(box.left - edge) <= 1);
    expect(cut).toEqual([]);
    expect(leading.length).toBeGreaterThan(0);
  });

  it("should_keep_the_lane_label_opaque_over_a_scrolled_bar_while_its_row_is_hovered", async () => {
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Student onboarding",
              status: "active",
              starts_on: format(addDays(today, -EARLY_DAYS), DAY),
              ends_on: format(addDays(today, LATER_DAYS), DAY),
            },
          ],
        },
        [],
        { projects: { status } },
      ),
      views: NATURAL,
      viewport: { width: 390, height: 844 },
    });
    const bar = screen.getByRole("button", { name: /^Student onboarding,/ });
    await expect.element(bar).toBeInTheDocument();
    const row = bar.element().closest<HTMLElement>("[role=listitem]");
    const label = row?.firstElementChild;
    if (row === null || row === undefined || !(label instanceof HTMLElement))
      throw new Error("No lane label.");

    await userEvent.hover(row);

    const alpha = (color: string) => Number(/\/\s*([\d.]+)\)$/.exec(color)?.[1] ?? "1");
    await expect.poll(() => alpha(getComputedStyle(label).backgroundColor)).toBe(1);
    await expect.poll(() => getComputedStyle(label).boxShadow).toMatch(/inset/);
  });

  it("should_stretch_the_hours_so_bars_reach_the_end_of_the_panel", async () => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const at = (hours: number) => new Date(midnight.getTime() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(-2),
            scheduledEnd: at(4),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1920, height: 900 },
    });
    const scroller = () =>
      document.querySelector<HTMLElement>('[data-slot="timeline-view"] [data-scroll=sideways]');
    const bar = () => document.querySelector<HTMLElement>('[data-slot="timeline-bar"]');
    await expect.poll(() => bar()).not.toBeNull();
    const edge = () => scroller()?.getBoundingClientRect().right ?? 0;

    expect(scroller()?.scrollWidth).toBe(scroller()?.clientWidth);
    await expect
      .poll(() => Math.round(edge() - (bar()?.getBoundingClientRect().right ?? 0)))
      .toBeLessThanOrEqual(1);
  });

  it("should_not_scroll_a_day_that_fits_because_a_late_label_runs_past_midnight", async () => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const at = (hours: number) => new Date(midnight.getTime() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-LATE-ARRIVAL",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(-1),
            scheduledEnd: at(-0.5),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1920, height: 900 },
    });
    const scroller = () =>
      document.querySelector<HTMLElement>('[data-slot="timeline-view"] [data-scroll=sideways]');
    await expect.poll(() => document.querySelector('[data-slot="timeline-bar"]')).not.toBeNull();

    expect(scroller()?.scrollWidth).toBe(scroller()?.clientWidth);
  });

  it("should_show_each_bar_s_status_on_the_bar", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "DELIVERED",
            scheduledStart: at(-3),
            scheduledEnd: at(1),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      statuses: { "trips.status": { DELIVERED: { glyph: "check", hue: "green" } } },
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .poll(() => document.querySelector('[data-slot="timeline-bar"] [data-slot="bar-status"]'))
      .not.toBeNull();
    expect(
      document.querySelector('[data-slot="timeline-bar"]')?.getAttribute("aria-label"),
    ).toContain("Delivered");
  });

  it("should_fill_each_bar_with_its_status_color_and_keep_the_label_readable", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "DELIVERED",
            scheduledStart: at(-3),
            scheduledEnd: at(1),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      statuses: { "trips.status": { DELIVERED: { glyph: "check", hue: "green" } } },
      viewport: { width: 1440, height: 900 },
    });
    const bar = () => document.querySelector<HTMLElement>('[data-slot="timeline-bar"]');
    await expect.poll(bar).not.toBeNull();

    const style = getComputedStyle(bar() ?? document.body);
    const fill = new Color(style.backgroundColor);
    const glyph = getComputedStyle(bar()?.querySelector("svg") ?? document.body).color;

    expect(fill.to("oklch").coords[1]).toBeGreaterThanOrEqual(BAR_CHROMA_MIN);
    expect(new Color(style.color).contrast(fill, "WCAG21")).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    expect(new Color(glyph).contrast(fill, "WCAG21")).toBeGreaterThanOrEqual(GLYPH_CONTRAST);
  });

  it("should_lay_out_hours_long_trips_by_vehicle_on_an_hour_scale_around_now", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const trip = (id: string, vehicle: string, from: number, to: number) => ({
      id,
      reference: `TR-${id}`,
      vehicleId: vehicle,
      status: "PLANNED",
      scheduledStart: at(from),
      scheduledEnd: at(to),
    });
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [trip("1", "v1", -3, -1), trip("2", "v1", 1, 3), trip("3", "v2", -1, 2)],
        vehicles: [
          { id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 },
          { id: "v2", plate: "FW-0002", latitude: 0, longitude: 0, odometer: 1 },
        ],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => document.querySelectorAll('[data-slot="timeline-bar"]').length).toBe(3);
    await expect
      .element(screen.getByRole("group", { name: "Zoom" }).getByRole("button", { name: "Days" }))
      .toHaveAttribute("aria-pressed", "true");

    const lanes = [...document.querySelectorAll('[data-slot="timeline-view"] [role="listitem"]')];
    expect(
      lanes.map((lane) => lane.querySelector('[data-slot="timeline-lane"]')?.textContent),
    ).toEqual(["FW-0001", "FW-0002"]);
    const now = document.querySelector<HTMLElement>('[data-slot="timeline-now"]');
    const scroller = now?.closest<HTMLElement>("[data-scroll=sideways]");
    await expect
      .poll(() => {
        const line = now?.getBoundingClientRect().left ?? 0;
        const box = scroller?.getBoundingClientRect();
        return box !== undefined && line > box.left && line < box.right;
      })
      .toBe(true);
  });

  it("should_offer_only_the_zooms_where_a_typical_record_is_visible", async () => {
    const noon = new Date();
    noon.setHours(NOON_HOUR, 0, 0, 0);
    const at = (hours: number) => new Date(noon.getTime() + hours * HOUR_MS).toISOString();
    const trip = (id: string, from: number, to: number) => ({
      id,
      reference: `TR-${id}`,
      vehicleId: "v1",
      status: "PLANNED",
      scheduledStart: at(from),
      scheduledEnd: at(to),
    });
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [trip("1", -30, 10), trip("2", -2, 60), trip("3", 4, 40)],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1440, height: 900 },
    });
    const zoom = screen.getByRole("group", { name: "Zoom" });
    await expect.element(zoom.getByRole("button", { name: "Weeks" })).toBeVisible();

    expect(zoom.getByRole("button", { name: "Days" }).query()).not.toBeNull();
    expect(zoom.getByRole("button", { name: "Months" }).query()).toBeNull();
  });

  it("should_name_a_row_link_by_the_short_id_the_screen_shows_not_the_raw_global_id", async () => {
    await renderShell("/incidents?view=table", {
      admin: fleetAdmin({
        incidents: [
          {
            id: "SW5jaWRlbnQ6NzU1",
            tripId: null,
            type: "breakdown",
            severity: "HIGH",
            notes: "Flat tyre",
            occurredAt: "2026-11-01T10:00:00Z",
          },
        ],
      }),
      views: { incidents: "table" },
      viewport: WIDE,
    });
    const link = () => document.querySelector('[data-slot="row-link"]');
    await expect.poll(() => link()).not.toBeNull();

    expect(link()?.getAttribute("aria-label")).not.toContain("SW5j");
  });

  it("should_open_at_now_on_the_scale_of_a_typical_trip_when_old_long_trips_fill_the_window", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const old = Array.from({ length: CROWDED_TRIPS }, (_, index) => ({
      id: `old-${index}`,
      reference: `TR-OLD-${index}`,
      vehicleId: "v2",
      status: "DELIVERED",
      scheduledStart: at(-OLD_TRIP_HOURS_AGO + (index % LONG_TRIP_HOURS)),
      scheduledEnd: at(-OLD_TRIP_HOURS_AGO + (index % LONG_TRIP_HOURS) + LONG_TRIP_HOURS),
    }));
    const current = Array.from({ length: PAGE_ROWS }, (_, index) => ({
      id: `now-${index}`,
      reference: `TR-NOW-${index}`,
      vehicleId: "v1",
      status: "IN_TRANSIT",
      scheduledStart: at(-1 - index * SHORT_TRIP_HOURS),
      scheduledEnd: at(1 - index * SHORT_TRIP_HOURS),
    }));
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [...old, ...current],
        vehicles: [
          { id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 },
          { id: "v2", plate: "FW-0002", latitude: 0, longitude: 0, odometer: 1 },
        ],
      }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });
    const zoom = screen.getByRole("group", { name: "Zoom" });

    await expect
      .element(zoom.getByRole("button", { name: "Days" }))
      .toHaveAttribute("aria-pressed", "true");
    const scroller = () =>
      document.querySelector<HTMLElement>('[data-slot="timeline-view"] [data-scroll=sideways]');
    await expect
      .poll(() => {
        const box = scroller()?.getBoundingClientRect();
        return [...document.querySelectorAll('[data-slot="timeline-bar"]')].some((bar) => {
          const own = bar.getBoundingClientRect();
          return box !== undefined && own.right > box.left && own.left < box.right;
        });
      })
      .toBe(true);
  });

  it("should_group_trips_by_vehicle_and_load_the_visible_weeks_on_a_week_scale", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const early = Array.from({ length: CROWDED_TRIPS }, (_, index) => ({
      id: `early-${index}`,
      reference: `TR-EARLY-${index}`,
      vehicleId: "v2",
      status: "DELIVERED",
      scheduledStart: at(-EARLY_WINDOW_HOURS),
      scheduledEnd: at(-EARLY_WINDOW_HOURS + 2),
    }));
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          ...early,
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(1),
            scheduledEnd: at(3),
          },
        ],
        vehicles: [
          { id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 },
          { id: "v2", plate: "FW-0002", latitude: 0, longitude: 0, odometer: 1 },
        ],
      }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });
    const weeks = screen
      .getByRole("group", { name: "Zoom" })
      .getByRole("button", { name: "Weeks" });
    await expect.element(weeks).toBeVisible();

    await userEvent.click(weeks);

    await expect.element(screen.getByRole("button", { name: /^TR-1,/ })).toBeInTheDocument();
    const lanes = [...document.querySelectorAll('[data-slot="timeline-lane"]')].map(
      (lane) => lane.textContent,
    );
    expect(lanes).toEqual(["FW-0001"]);
  });

  it("should_say_that_only_the_trips_nearest_now_are_shown_when_the_period_holds_more", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const trips = Array.from({ length: MANY_TRIPS }, (_, index) => ({
      id: String(index),
      reference: `TR-${index}`,
      vehicleId: "v1",
      status: "PLANNED",
      scheduledStart: at(-1),
      scheduledEnd: at(1),
    }));
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips,
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });

    await expect.element(screen.getByText(/^Showing the \d+ nearest trips$/)).toBeVisible();
  });

  it("should_offer_the_same_zooms_with_and_without_a_filter", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const trip = (id: string, status: string, from: number, to: number) => ({
      id,
      reference: `TR-${id}`,
      vehicleId: "v1",
      status,
      scheduledStart: at(from),
      scheduledEnd: at(to),
    });
    const trips = [
      trip("1", "IN_TRANSIT", -1, 2),
      trip("2", "DELIVERED", -LONG_TRIP_HOURS, -2),
      trip("3", "PLANNED", 3, LONG_TRIP_HOURS),
    ];
    const zooms = async (path: string) => {
      const { screen } = await renderShell(path, {
        admin: fleetAdmin({
          trips,
          vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
        }),
        views: { trips: "timeline" },
        viewport: WIDE,
      });
      const group = screen.getByRole("group", { name: "Zoom" });
      await expect.element(group).toBeVisible();
      const names = [...group.element().querySelectorAll("button")].map((button) => [
        button.textContent,
        button.getAttribute("aria-pressed"),
      ]);
      await cleanup();
      return names;
    };

    const all = await zooms("/trips");
    const filtered = await zooms("/trips?f.status.eq=IN_TRANSIT");

    expect(filtered).toEqual(all);
  });

  it("should_say_when_the_period_is_empty_and_jump_to_the_nearest_trip", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    const { screen } = await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(LATER_DAYS * HOURS_IN_DAY),
            scheduledEnd: at(LATER_DAYS * HOURS_IN_DAY + 2),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });

    await expect.element(screen.getByText("No trips in this period")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Show the nearest" }));

    await expect.element(screen.getByRole("button", { name: /^TR-1,/ })).toBeVisible();
  });

  it("should_leave_canceled_trips_out_of_a_vehicle_lane", async () => {
    const noon = new Date();
    noon.setHours(NOON_HOUR, 0, 0, 0);
    const at = (hours: number) => new Date(noon.getTime() + hours * HOUR_MS).toISOString();
    const trip = (id: string, status: string) => ({
      id,
      reference: `TR-${id}`,
      vehicleId: "v1",
      status,
      scheduledStart: at(1),
      scheduledEnd: at(3),
    });
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [trip("1", "PLANNED"), trip("2", "CANCELLED")],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1440, height: 900 },
    });
    const bars = () => [...document.querySelectorAll('[data-slot="timeline-bar"]')];
    await expect.poll(() => bars().length).toBeGreaterThan(0);

    expect(bars().map((bar) => bar.getAttribute("aria-label")?.split(",")[0])).toEqual(["TR-1"]);
  });

  it("should_keep_back_to_back_bars_in_a_lane_clearly_apart", async () => {
    const noon = new Date();
    noon.setHours(NOON_HOUR, 0, 0, 0);
    const at = (hours: number) => new Date(noon.getTime() + hours * HOUR_MS).toISOString();
    const trip = (id: string, from: number, to: number) => ({
      id,
      reference: `TR-${id}`,
      vehicleId: "v1",
      status: "PLANNED",
      scheduledStart: at(from),
      scheduledEnd: at(to),
    });
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [trip("1", 1, 3), trip("2", 3, 5)],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1440, height: 900 },
    });
    const bars = () => [...document.querySelectorAll('[data-slot="timeline-bar"]')];
    await expect.poll(() => bars().length).toBe(2);

    const [first, second] = bars().map((bar) => bar.getBoundingClientRect());
    const sameTrack = first?.top === second?.top;
    expect(!sameTrack || (second?.left ?? 0) - (first?.right ?? 0) >= BAR_GAP_PX).toBe(true);
  });

  it("should_run_a_bar_that_began_before_the_day_open_from_the_day_edge", async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const at = (hours: number) => new Date(start.getTime() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "IN_TRANSIT",
            scheduledStart: at(-6),
            scheduledEnd: at(4),
          },
          {
            id: "2",
            reference: "TR-2",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(10),
            scheduledEnd: at(12),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: { width: 1440, height: 900 },
    });
    const bar = () => document.querySelector<HTMLElement>('[data-slot="timeline-bar"]');
    await expect.poll(() => bar()?.getAttribute("aria-label") ?? "").toContain("TR-1");

    const track = bar()?.parentElement?.getBoundingClientRect();
    expect(bar()?.getBoundingClientRect().left).toBe(track?.left);
    expect(getComputedStyle(bar() ?? document.body).borderInlineStartWidth).toBe("0px");
  });

  it("should_keep_a_bar_that_starts_just_before_the_day_closes_inside_the_day", async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const at = (hours: number) => new Date(start.getTime() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            vehicleId: "v1",
            status: "PLANNED",
            scheduledStart: at(HOURS_IN_DAY - LATE_START_HOURS),
            scheduledEnd: at(HOURS_IN_DAY + SHORT_TRIP_HOURS),
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });
    const bar = () => document.querySelector<HTMLElement>('[data-slot="timeline-bar"]');
    await expect.poll(() => bar()?.getAttribute("aria-label") ?? "").toContain("TR-1");

    const track = bar()?.parentElement?.getBoundingClientRect();
    expect(bar()?.getBoundingClientRect().right).toBeLessThanOrEqual(track?.right ?? 0);
  });

  it("should_name_the_day_of_an_hour_timeline_on_one_line_on_a_phone", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [
          {
            id: "1",
            reference: "TR-1",
            status: "PLANNED",
            scheduledStart: at(1),
            scheduledEnd: at(3),
          },
        ],
      }),
      views: { trips: "timeline" },
      viewport: { width: 390, height: 844 },
    });
    const title = () => document.querySelector<HTMLElement>('[data-slot="timeline-view"] h2');
    await expect.poll(() => document.querySelectorAll('[data-slot="timeline-bar"]').length).toBe(1);

    expect(title()?.getBoundingClientRect().height ?? 0).toBeLessThanOrEqual(LINE_PX);
  });

  it("should_point_to_a_bar_outside_the_view_and_scroll_to_it", async () => {
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Gradebook",
              status: "active",
              starts_on: format(addDays(today, -1), DAY),
              ends_on: format(addDays(today, 4), DAY),
            },
            {
              id: "p2",
              organization_id: ORG,
              name: "Report cards",
              status: "planned",
              starts_on: format(addDays(today, LATER_DAYS), DAY),
              ends_on: format(addDays(today, LATER_DAYS + 3), DAY),
            },
          ],
        },
        [],
        { projects: { status } },
      ),
      views: NATURAL,
      viewport: { width: 390, height: 844 },
    });
    const bar = screen.getByRole("button", { name: /^Report cards,/ });
    await expect.element(bar).toBeInTheDocument();
    const scroller = bar.element().closest<HTMLElement>("[data-scroll=sideways]");
    const shown = () => {
      const box = bar.element().getBoundingClientRect();
      const view = scroller?.getBoundingClientRect();
      return view !== undefined && box.left < view.right && box.right > view.left;
    };
    expect(shown()).toBe(false);

    const marker = screen.getByRole("button", { name: "Show Report cards" });
    expect(marker.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(CONTROL_PX);

    await userEvent.click(marker);

    await expect.poll(shown).toBe(true);
    await expect
      .element(screen.getByRole("button", { name: "Show Report cards" }))
      .not.toBeInTheDocument();
  });

  it.each([
    [1440, 900, "3 more"],
    [390, 844, "6 tasks"],
  ])("should_keep_every_busy_day_inside_its_cell_at_%ipx", async (width, height, more) => {
    const tasks = Array.from({ length: 6 }, (_, index) => ({
      id: `00000000-0000-4000-8000-0000000000c${index}`,
      organization_id: ORG,
      title: `Busy task ${index + 1}`,
      status: "todo",
      due_on: due,
    }));
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin({ tasks }),
      views: NATURAL,
      viewport: { width, height },
    });
    await expect.element(screen.getByRole("button", { name: more })).toBeVisible();

    const spilled = [...document.querySelectorAll<HTMLElement>("[data-day]")]
      .filter((cell) => cell.scrollHeight > cell.clientHeight + 1)
      .map((cell) => cell.dataset["day"]);
    expect(spilled).toEqual([]);
  });

  it("should_name_bars_and_leave_room_for_them_on_a_phone", async () => {
    const { screen } = await renderShell("/projects", {
      admin: teamflowAdmin(
        {
          projects: [
            {
              id: "p1",
              organization_id: ORG,
              name: "Gradebook",
              status: "active",
              starts_on: format(addDays(today, -1), DAY),
              ends_on: format(addDays(today, 4), DAY),
            },
          ],
        },
        [],
        { projects: { status } },
      ),
      views: NATURAL,
      viewport: { width: 390, height: 844 },
    });
    const bar = screen.getByRole("button", { name: /^Gradebook,/ });
    await expect.element(bar).toBeVisible();

    expect(bar.element().textContent).toBe("Gradebook");
    const label = screen.getByRole("button", { name: "Gradebook", exact: true });
    expect(label.element().closest("span")?.getBoundingClientRect().width).toBeLessThanOrEqual(
      PHONE_LABEL_PX,
    );
  });

  it("should_give_calendar_chips_and_the_more_link_the_control_height_with_a_compact_face", async () => {
    const tasks = Array.from({ length: 6 }, (_, index) => ({
      id: `00000000-0000-4000-8000-0000000000d${index}`,
      organization_id: ORG,
      title: `Busy task ${index + 1}`,
      status: "todo",
      due_on: due,
    }));
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin({ tasks }),
      views: NATURAL,
    });
    const more = screen.getByRole("button", { name: "3 more" });
    await expect.element(more).toBeVisible();

    const chip = screen.getByRole("button", { name: "Busy task 1" }).element();
    const face = chip.querySelector('[data-slot="calendar-event-face"]');
    expect(chip.getBoundingClientRect().height).toBe(CONTROL_PX);
    expect(face?.getBoundingClientRect().height).toBeLessThanOrEqual(CHIP_FACE_PX);
    expect(more.element().getBoundingClientRect().height).toBe(CONTROL_PX);
  });

  it.each([WIDE, { width: 390, height: 844 }])(
    "should_frame_the_month_grid_at_the_inset_of_the_month_title_at_$width",
    async (viewport) => {
      await renderShell("/tasks?view=calendar", {
        admin: teamflowAdmin({
          tasks: [
            { id: TASK, organization_id: ORG, title: "Ship export", status: "todo", due_on: due },
          ],
        }),
        views: NATURAL,
        viewport,
      });
      const view = () => document.querySelector<HTMLElement>('[data-slot="calendar-view"]');
      await expect.poll(() => view()?.querySelector("h2") ?? null).not.toBeNull();

      const title = view()?.querySelector("h2")?.getBoundingClientRect().left ?? 0;
      const month = view()?.querySelector("[data-slot=calendar-month]");
      const frame = month?.getBoundingClientRect();
      const panel = view()?.getBoundingClientRect();
      expect(Math.round(frame?.left ?? 0)).toBe(Math.round(title));
      expect(Math.round((panel?.right ?? 0) - (frame?.right ?? 0))).toBe(
        Math.round(title - (panel?.left ?? 0)),
      );
      expect(getComputedStyle(month ?? document.body).borderInlineStartWidth).toBe("1px");
    },
  );

  it("should_place_a_trip_on_its_day_in_the_business_time_zone", async () => {
    const trip = {
      id: "t1",
      reference: "TR-1",
      vehicleId: "v1",
      status: "PLANNED",
      scheduledStart: "2026-11-11T20:00:00Z",
      scheduledEnd: "2026-11-11T21:00:00Z",
    };
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips: [trip],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "calendar" },
      viewport: WIDE,
      format: { timeZone: "Pacific/Kiritimati" },
    });

    await expect
      .poll(() => document.querySelector('[data-slot="calendar-event"]')?.closest("[data-day]"))
      .not.toBeNull();
    expect(
      document
        .querySelector('[data-slot="calendar-event"]')
        ?.closest<HTMLElement>("[data-day]")
        ?.getAttribute("data-day"),
    ).toBe("2026-11-12");
  });

  it("should_count_days_from_hours_in_the_business_time_zone", async () => {
    const { admin, buckets } = hourlyAggregates(
      fleetAdmin({
        trips: [],
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
    );
    await renderShell("/trips", {
      admin,
      views: { trips: "calendar" },
      viewport: WIDE,
      format: { timeZone: "Asia/Tokyo" },
    });

    await expect.poll(buckets).toContain("hour");
    expect(buckets()).not.toContain("day");
  });

  it("should_treat_every_day_alike_when_the_month_holds_more_than_was_loaded", async () => {
    const first = new Date();
    first.setDate(1);
    first.setHours(NOON_HOUR, 0, 0, 0);
    const trips = Array.from({ length: CROWDED_TRIPS }, (_, index) => ({
      id: String(index),
      reference: `TR-${index}`,
      vehicleId: "v1",
      status: "PLANNED",
      scheduledStart: first.toISOString(),
      scheduledEnd: first.toISOString(),
    }));
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips,
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "calendar" },
      viewport: WIDE,
    });
    await expect
      .poll(() => document.querySelector('[data-slot="calendar-view"] h2'))
      .not.toBeNull();
    await settled();

    expect(document.querySelectorAll('[data-slot="calendar-event"]').length).toBe(0);
    expect(document.querySelector('[data-slot="calendar-counts"]')?.textContent).toContain(
      String(CROWDED_TRIPS),
    );
  });

  it("should_name_the_first_items_of_every_day_when_the_month_holds_a_few_hundred", async () => {
    const first = new Date();
    first.setDate(1);
    first.setHours(NOON_HOUR, 0, 0, 0);
    const trips = Array.from({ length: BUSY_DAYS * TRIPS_A_DAY }, (_, index) => {
      const day = new Date(first);
      day.setDate(1 + Math.floor(index / TRIPS_A_DAY));
      return {
        id: String(index),
        reference: `TR-${index}`,
        vehicleId: "v1",
        status: "PLANNED",
        scheduledStart: day.toISOString(),
        scheduledEnd: day.toISOString(),
      };
    });
    await renderShell("/trips", {
      admin: fleetAdmin({
        trips,
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { trips: "calendar" },
      viewport: WIDE,
    });

    await expect
      .poll(() => document.querySelectorAll('[data-slot="calendar-event"]').length, {
        timeout: LOAD_MS,
      })
      .toBe(BUSY_DAYS * 3);
    expect(document.querySelector('[data-slot="calendar-counts"]')).toBeNull();
  });

  it("should_have_no_axe_violations_on_the_calendar", async () => {
    await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin({
        tasks: [
          { id: TASK, organization_id: ORG, title: "Ship export", status: "todo", due_on: due },
        ],
      }),
      views: NATURAL,
    });
    await expect.poll(() => document.querySelector('[data-slot="calendar-event"]')).not.toBeNull();

    expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
  });
});

describe("chart view", () => {
  it("should_show_usage_as_a_chart_with_series_totals_and_toggles", async () => {
    const { screen } = await renderShell("/monthly_usage?view=chart", {
      admin: teamflowAdmin({
        monthly_usage: [
          {
            organization_id: ORG,
            month: "2026-10-01",
            tasks_created: 4,
            comments_created: 9,
            transitions: 2,
          },
          {
            organization_id: ORG,
            month: "2026-11-01",
            tasks_created: 6,
            comments_created: 1,
            transitions: 3,
          },
        ],
      }),
      views: NATURAL,
    });
    const series = screen.getByRole("group", { name: "Series" });
    await expect.element(series.getByRole("button", { name: /Tasks created\s*10/ })).toBeVisible();

    await series.getByRole("button", { name: /Comments created/ }).click();

    await expect
      .element(series.getByRole("button", { name: /Comments created/ }))
      .toHaveAttribute("aria-pressed", "false");
    expect(document.querySelectorAll('[data-slot="chart-view"] tbody tr')).toHaveLength(2);
  });
});

describe("chart view decimals", () => {
  it("should_give_every_value_in_a_column_the_same_decimals_when_the_chart_lists_rows", async () => {
    await renderShell("/monthly_usage?view=chart", {
      admin: teamflowAdmin(
        {
          monthly_usage: [
            {
              organization_id: ORG,
              month: "2026-10-01",
              tasks_created: 57.2,
              comments_created: 1,
              transitions: 2,
            },
            {
              organization_id: ORG,
              month: "2026-11-01",
              tasks_created: 92,
              comments_created: 1,
              transitions: 3,
            },
            {
              organization_id: ORG,
              month: "2026-09-01",
              tasks_created: 0.06,
              comments_created: 1,
              transitions: 1,
            },
          ],
        },
        [],
        { monthly_usage: { tasks_created: { type: "number" } } },
      ),
      views: NATURAL,
    });
    await expect
      .poll(() => document.querySelectorAll('[data-slot="chart-view"] tbody tr').length)
      .toBe(3);

    const column = [...document.querySelectorAll('[data-slot="chart-view"] tbody tr')].map(
      (row) => /[\d.,]+$/u.exec(row.querySelectorAll("td")[1]?.textContent?.trim() ?? "")?.[0],
    );
    expect(column.toSorted()).toEqual(["0.06", "57.20", "92.00"]);
  });
});

describe("readings chart", () => {
  const reading = (id: string, vehicle: string, hour: number, speed: number) => ({
    id,
    vehicleId: vehicle,
    ts: new Date(Date.UTC(2026, 10, 14, hour)).toISOString(),
    latitude: 0,
    longitude: 0,
    speed,
    fuel: 1,
  });
  const readings = () =>
    fleetAdmin({
      telemetryPoints: [
        reading("b1", "v2", 0, 90),
        ...Array.from({ length: 12 }, (_, hour) =>
          reading(`a${hour}`, "v1", hour + 1, 20 + hour * 3),
        ),
      ],
      vehicles: [
        { id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 },
        { id: "v2", plate: "FW-0002", latitude: 0, longitude: 0, odometer: 1 },
      ],
    });
  const axis = (slot: string) =>
    [...document.querySelectorAll(`[data-slot="${slot}"] span`)]
      .map((label) => label.textContent ?? "")
      .filter((text) => text !== "");

  it("should_chart_one_vehicle_at_a_time_with_a_value_axis_and_hour_ticks", async () => {
    await renderShell("/telemetry-points", {
      admin: readings(),
      views: { telemetryPoints: "chart" },
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => axis("chart-y-axis").length).toBeGreaterThan(1);

    expect(new Set(axis("chart-x-axis")).size).toBeGreaterThan(2);
    expect(document.querySelector('[data-slot="chart-subject"]')?.textContent).toContain("FW-0001");
    expect(document.querySelectorAll('[data-slot="chart-view"] tbody tr')).toHaveLength(12);
  });

  it("should_mark_time_on_round_hours_when_readings_fall_between_them", async () => {
    const odd = (id: string, minutes: number) => ({
      ...reading(id, "v1", 0, 30),
      ts: new Date(Date.UTC(2026, 10, 14, 0, minutes)).toISOString(),
    });
    await renderShell("/telemetry-points", {
      admin: fleetAdmin({
        telemetryPoints: Array.from({ length: 9 }, (_, index) =>
          odd(`o${index}`, 7 + index * ODD_STEP_MINUTES),
        ),
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { telemetryPoints: "chart" },
      viewport: { width: 1440, height: 900 },
    });
    await expect.poll(() => axis("chart-x-axis").length).toBeGreaterThan(1);

    expect(axis("chart-x-axis").every((text) => !/:\d[1-9]|:[1-5]\d/.test(text))).toBe(true);
  });

  it("should_mark_daily_readings_on_their_day_in_the_business_time_zone", async () => {
    const daily = (day: number) => ({
      ...reading(`d${day}`, "v1", 0, 30),
      ts: new Date(Date.UTC(2026, 10, day, 12)).toISOString(),
    });
    await renderShell("/telemetry-points", {
      admin: fleetAdmin({
        telemetryPoints: [10, 11, 12, 13, 14].map(daily),
        vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
      }),
      views: { telemetryPoints: "chart" },
      viewport: { width: 1440, height: 900 },
      format: { timeZone: "Pacific/Kiritimati" },
    });
    await expect.poll(() => axis("chart-x-axis").length).toBeGreaterThan(1);

    expect(axis("chart-x-axis")).toContain("Nov 15");
    expect(axis("chart-x-axis")).not.toContain("Nov 10");
  });
});

describe("map view", () => {
  const spec = lumenSpecWith({
    CustomerResource: {
      latitude: { type: "number", nullable: true },
      longitude: { type: "number", nullable: true },
    },
  });

  function mapAdmin() {
    return createTestAdmin(
      [
        lumen.list("customers", [
          customer(1, { name: "Ada Park", latitude: 52.52, longitude: 13.4 }),
          customer(2, { name: "Ben Ito", latitude: 52.39, longitude: 13.06 }),
          customer(3, { name: "Cleo Diaz", latitude: null, longitude: null }),
        ]),
        lumen.record("customers", () => customer(1, { name: "Ada Park" })),
        lumen.list("orders", []),
      ],
      {},
      {},
      spec,
    );
  }

  beforeEach(() => commands.stubBasemap("blank"));
  afterEach(() => commands.stubBasemap("network"));

  function pinLabels(): readonly string[] {
    return [...document.querySelectorAll('[data-slot="map-pin-label"]')]
      .map((label) => label.textContent)
      .toSorted();
  }

  async function mapIdle(): Promise<void> {
    const busy = () =>
      [...document.querySelectorAll('[data-slot="map-view"] [role="region"]')].map((region) =>
        region.getAttribute("aria-busy"),
      );
    await expect.poll(busy, { timeout: MAP_LOAD_MS }).not.toContain("true");
  }

  function mapMessagesWithin(ms: number): Promise<number> {
    const post = vi.spyOn(Worker.prototype, "postMessage");
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(post.mock.calls.length);
        post.mockRestore();
      }, ms);
    });
  }

  it("should_keep_the_record_map_inside_its_banner", async () => {
    await renderShell("/customers/1", { admin: mapAdmin(), views: NATURAL });

    await expect
      .poll(() => document.querySelector('[data-slot="asset-header"] [role="region"]'))
      .not.toBeNull();
    const banner = document.querySelector('[data-slot="asset-header"] [data-slot="map-view"]');
    const canvas = banner?.querySelector('[role="region"]');
    expect(canvas?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      banner?.getBoundingClientRect().bottom ?? 0,
    );
  });

  it("should_mark_the_map_busy_until_it_settles", async () => {
    const { screen } = await renderShell("/customers?view=map", {
      admin: mapAdmin(),
      views: NATURAL,
    });
    const region = () =>
      document.querySelector('[data-slot="map-view"] [role="region"]')?.getAttribute("aria-busy");
    await expect
      .element(screen.getByRole("region", { name: "Customers map" }).first())
      .toBeVisible();

    await expect.poll(region, { timeout: MAP_LOAD_MS }).toBe("false");
    expect(
      document.querySelectorAll('[data-slot="map-pin"], [data-slot="map-cluster"]').length,
    ).toBeGreaterThan(0);
  });

  it("should_show_records_with_coordinates_on_a_map_with_a_list", async () => {
    const { screen } = await renderShell("/customers?view=map", {
      admin: mapAdmin(),
      views: NATURAL,
    });

    await expect
      .element(screen.getByRole("region", { name: "Customers map" }).first())
      .toBeVisible();
    await expect.element(screen.getByRole("button", { name: /Ada Park/ }).first()).toBeVisible();
    await expect.element(screen.getByText("1 without a location")).toBeVisible();
    await expect
      .poll(
        () => document.querySelectorAll('[data-slot="map-pin"], [data-slot="map-cluster"]').length,
        { timeout: MAP_LOAD_MS },
      )
      .toBeGreaterThan(0);
  });

  it("should_fit_a_route_so_the_label_of_its_last_stop_stays_on_the_map", async () => {
    const stop = (
      id: string,
      sequence: number,
      name: string,
      latitude: number,
      longitude: number,
    ) => ({
      id,
      tripId: "t1",
      sequence,
      name,
      latitude,
      longitude,
      eta: "2026-11-15T10:00:00Z",
      arrivedAt: null,
    });
    await renderShell("/trips/t1", {
      admin: fleetAdmin({
        trips: [{ id: "t1", reference: "TR-1", status: "PLANNED" }],
        stops: [
          stop("s1", 1, "Madrid Distribution", 40.42, -3.7),
          stop("s2", 2, "Barcelona Distribution", 41.39, 2.17),
        ],
      }),
      viewport: { width: 1100, height: 800 },
    });
    const labels = () => [...document.querySelectorAll<HTMLElement>('[data-slot="map-pin-label"]')];
    await expect.poll(() => labels().length, { timeout: MAP_LOAD_MS }).toBe(2);
    await mapIdle();

    const map = labels()[0]?.closest('[data-slot="map-view"]')?.getBoundingClientRect();
    const outside = labels().filter((label) => {
      const box = label.getBoundingClientRect();
      return map === undefined || box.right > map.right || box.left < map.left;
    });
    expect(outside.map((label) => label.textContent)).toEqual([]);
  });

  it("should_never_cluster_the_stops_of_a_records_own_route", async () => {
    const stop = (id: string, sequence: number, name: string, lat: number, lon: number) => ({
      id,
      tripId: "t1",
      sequence,
      name,
      latitude: lat,
      longitude: lon,
      eta: "2026-11-15T10:00:00Z",
      arrivedAt: null,
    });
    await renderShell("/trips/t1", {
      admin: fleetAdmin({
        trips: [{ id: "t1", reference: "TR-1", status: "PLANNED" }],
        stops: [
          stop("s1", 1, "Munich", 48.14, 11.58),
          stop("s2", 2, "Augsburg", 48.37, 10.9),
          stop("s3", 3, "Lisbon", 38.72, -9.14),
        ],
      }),
      viewport: { width: 1100, height: 800 },
    });

    await expect
      .poll(() => document.querySelectorAll('[data-slot="map-pin"]').length, {
        timeout: MAP_LOAD_MS,
      })
      .toBe(3);
    expect(document.querySelector('[data-slot="map-cluster"]')).toBeNull();
  });

  it("should_keep_a_clear_target_for_each_stop_when_stops_crowd_on_a_route", async () => {
    const stop = (id: string, sequence: number, lat: number, lon: number) => ({
      id,
      tripId: "t1",
      sequence,
      name: `Stop ${sequence}`,
      latitude: lat,
      longitude: lon,
      eta: "2026-11-15T10:00:00Z",
      arrivedAt: null,
    });
    await renderShell("/trips/t1", {
      admin: fleetAdmin({
        trips: [{ id: "t1", reference: "TR-1", status: "PLANNED" }],
        stops: [
          stop("s1", 1, 41.39, 2.17),
          stop("s2", 2, 41.6, 2.3),
          stop("s3", 3, 41.8, 2.5),
          stop("s4", 4, 48.85, 2.35),
        ],
      }),
      viewport: { width: 1100, height: 800 },
    });
    await expect
      .poll(() => document.querySelectorAll('[data-slot="map-pin"]').length, {
        timeout: MAP_LOAD_MS,
      })
      .toBe(4);
    await mapIdle();

    const results = await axe.run(document.body, {
      runOnly: { type: "rule", values: ["target-size"] },
    });
    expect(
      results.violations.flatMap((violation) =>
        violation.nodes.map((node) => node.target.join(" ")),
      ),
    ).toEqual([]);
  });

  it("should_name_pins_on_the_map_when_their_labels_have_room", async () => {
    await renderShell("/customers?view=map", { admin: mapAdmin(), views: NATURAL });

    await expect.poll(pinLabels, { timeout: MAP_LOAD_MS }).toEqual(["Ada Park", "Ben Ito"]);
    expect(document.querySelector('[data-slot="map-pin"] [data-slot="map-pin-label"]')).toBeNull();
  });

  it("should_name_pins_on_the_map_when_its_basemap_cannot_load", async () => {
    await commands.stubBasemap("offline");
    await renderShell("/customers?view=map", { admin: mapAdmin(), views: NATURAL });

    await expect.poll(pinLabels, { timeout: MAP_LOAD_MS }).toEqual(["Ada Park", "Ben Ito"]);
  });

  it("should_leave_a_settled_map_alone_when_the_page_around_it_changes", async () => {
    const { screen } = await renderShell("/customers?view=map", {
      admin: mapAdmin(),
      views: NATURAL,
    });
    await expect.poll(pinLabels, { timeout: MAP_LOAD_MS }).toEqual(["Ada Park", "Ben Ito"]);
    await expect.poll(() => mapMessagesWithin(IDLE_MS), { timeout: MAP_LOAD_MS }).toBe(0);

    const counting = mapMessagesWithin(IDLE_MS);
    await userEvent.hover(screen.getByRole("button", { name: /Ada Park/ }).first());
    await expect
      .poll(() => document.querySelector('[data-slot="map-pin"][data-active]'))
      .not.toBeNull();

    expect(await counting).toBe(0);
  });

  function changesWithin(ms: number): Promise<readonly string[]> {
    return new Promise((resolve) => {
      const changes: string[] = [];
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          const { target } = record;
          if (target instanceof Element && target.closest(".maplibregl-map") !== null) continue;
          const slot = target instanceof Element ? target.closest("[data-slot]") : null;
          changes.push(
            `${record.type} ${record.attributeName ?? ""} ${slot?.getAttribute("data-slot") ?? target.nodeName}`,
          );
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, attributes: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(changes);
      }, ms);
    });
  }

  function pagedCustomers(total: number, failFrom: number, seen: number[]) {
    return http.get(`${LUMEN_BASE_URL}/customers`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get("page") ?? 1);
      const perPage = Number(params.get("per_page") ?? PAGE_ROWS);
      seen.push(page);
      if (page >= failFrom) return HttpResponse.json({ message: "No" }, { status: 422 });
      const data = Array.from(
        { length: Math.max(0, Math.min(perPage, total - (page - 1) * perPage)) },
        (_, index) => {
          const id = (page - 1) * perPage + index + 1;
          return customer(id, { name: `Customer ${id}`, latitude: 52 + id / 1000, longitude: 13 });
        },
      );
      return HttpResponse.json({ data, meta: { total } });
    });
  }

  function pagedAdmin(total: number, failFrom: number, seen: number[]) {
    return createTestAdmin(
      [pagedCustomers(total, failFrom, seen), lumen.list("orders", [])],
      {},
      {},
      spec,
    );
  }

  it("should_load_every_page_for_the_map_and_then_go_idle", async () => {
    const seen: number[] = [];
    const total = PAGE_ROWS * 3 + 1;
    await renderShell("/customers?view=map", {
      admin: pagedAdmin(total, Infinity, seen),
      views: NATURAL,
    });

    await expect
      .poll(() => document.querySelectorAll('[data-slot="map-item"]').length, {
        timeout: MAP_LOAD_MS,
      })
      .toBe(total);
    await mapIdle();

    expect((await changesWithin(IDLE_MS)).length).toBeLessThan(IDLE_CHANGES);
    expect(seen.filter((page) => page > 1)).toEqual([2, 3, 4]);
  });

  it("should_say_how_many_records_the_map_shows_when_it_stops_at_its_limit", async () => {
    const seen: number[] = [];
    const total = MAP_LIMIT + PAGE_ROWS * 2;
    const { screen } = await renderShell("/customers?view=map", {
      admin: pagedAdmin(total, Infinity, seen),
      views: NATURAL,
    });

    await expect
      .element(screen.getByText(`${MAP_LIMIT} of ${total} on the map`), { timeout: MAP_LOAD_MS })
      .toBeVisible();
  });

  it("should_stop_loading_pages_for_the_map_when_a_page_fails", async () => {
    const seen: number[] = [];
    await renderShell("/customers?view=map", {
      admin: pagedAdmin(PAGE_ROWS * 4, 2, seen),
      views: NATURAL,
    });

    await expect
      .poll(() => document.querySelectorAll('[data-slot="map-item"]').length, {
        timeout: MAP_LOAD_MS,
      })
      .toBe(PAGE_ROWS);
    await mapIdle();

    expect((await changesWithin(IDLE_MS)).length).toBeLessThan(IDLE_CHANGES);
    expect(seen.filter((page) => page === 2).length).toBeLessThanOrEqual(1);
  });

  it("should_keep_a_usable_height_when_placed_without_one", async () => {
    await renderShell("/places", {
      admin: mapAdmin(),
      views: NATURAL,
      viewport: { width: 390, height: 844 },
      pages: [
        {
          path: "/places",
          element: (
            <Dashboard title="Places">
              <DashboardRow columns="minmax(0, 1.6fr) minmax(0, 1fr)">
                <MapView resource="customers" list={false} />
              </DashboardRow>
            </Dashboard>
          ),
        },
      ],
    });

    await expect
      .poll(() => document.querySelector('[data-slot="map-view"]')?.getBoundingClientRect().height)
      .toBeGreaterThanOrEqual(MAP_MIN_PX);
  });

  it("should_ease_the_hover_colour_of_the_map_attribution_links", () => {
    const control = document.createElement("div");
    control.className = "maplibregl-ctrl-attrib";
    const link = document.createElement("a");
    link.href = "#";
    control.append(link);
    document.body.append(control);

    expect(getComputedStyle(link).transitionProperty).toBe("color");
    control.remove();
  });

  it("should_not_repeat_the_record_its_title_comes_from_as_a_chip", async () => {
    await renderShell("/telemetryPoints?view=map", {
      admin: fleetAdmin({
        telemetryPoints: [
          {
            id: "10000000-0000-4000-8000-000000000001",
            vehicleId: "v1",
            ts: "2026-11-15T09:00:00Z",
            latitude: 52.5,
            longitude: 13.4,
            speed: 60,
            fuel: 0.4,
          },
        ],
        vehicles: [{ id: "v1", plate: "FW-0200", latitude: 52.5, longitude: 13.4 }],
      }),
      views: NATURAL,
    });
    await expect
      .poll(() => document.querySelector('[data-slot="map-item"]')?.textContent ?? "")
      .toContain("FW-0200");

    const text = document.querySelector('[data-slot="map-item"]')?.textContent ?? "";
    expect(text.split("FW-0200")).toHaveLength(2);
  });

  it("should_open_the_peek_from_the_list", async () => {
    const { screen, router } = await renderShell("/customers?view=map", {
      admin: mapAdmin(),
      views: NATURAL,
    });
    await expect.poll(() => document.querySelector('[data-slot="map-item"] button')).not.toBeNull();

    document.querySelector<HTMLElement>('[data-slot="map-item"] button')?.click();

    await expect.poll(() => router.state.location.searchStr).toContain("peek=1");
    expect(screen).toBeDefined();
  });
});
