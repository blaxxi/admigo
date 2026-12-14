import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTenant } from "../../src/shared/tenancy";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";
import { settled } from "../settled";

const ORG = "10000000-0000-4000-8000-000000000005";
const OTHER = "10000000-0000-4000-8000-000000000004";
const SEATS = 15;
const WIDE = 1440;
const TALL = 900;

function plan(organization: string) {
  return {
    organization_id: organization,
    plan: "team",
    seats: SEATS,
    created_at: "2026-08-03T05:00:00Z",
  };
}

function slot(name: string): Element | null {
  return document.querySelector(`[data-slot="${name}"]`);
}

afterEach(() => cleanup());

describe("one record per parent", () => {
  it("should_open_the_only_record_in_place_of_a_one_row_list", async () => {
    await renderShell("/subscriptions", {
      admin: teamflowAdmin({ subscriptions: [plan(ORG)], organizations: [] }),
    });

    await expect.poll(() => slot("record-page") ?? slot("record-profile")).not.toBeNull();
    expect(slot("metrics-band")).toBeNull();
    expect(document.querySelector('[role="grid"], table')).toBeNull();
    expect(document.body.textContent).toContain(String(SEATS));
  });

  it("should_not_list_the_record_among_its_own_siblings", async () => {
    await renderShell(`/subscriptions/${ORG}`, {
      admin: teamflowAdmin({
        subscriptions: [plan(ORG)],
        organizations: [{ id: ORG, name: "Cedar Learning" }],
      }),
    });

    await expect.poll(() => document.body.textContent).toContain(String(SEATS));
    await expect.poll(() => document.body.textContent).toContain("Cedar Learning");
    expect(slot("related-list")).toBeNull();
  });

  it("should_lay_the_facts_out_in_the_main_column_when_the_page_has_no_sections", async () => {
    await renderShell("/subscriptions", {
      admin: teamflowAdmin({
        subscriptions: [plan(ORG)],
        organizations: [{ id: ORG, name: "Cedar Learning" }],
      }),
      viewport: { width: WIDE, height: TALL },
    });

    await expect.poll(() => slot("record-rail-panel")).not.toBeNull();
    const page = slot("record-page")?.getBoundingClientRect();
    const rail = slot("record-rail-panel")?.getBoundingClientRect();
    expect(Math.abs((rail?.left ?? 0) - (page?.left ?? Number.NaN))).toBeLessThanOrEqual(1);
    expect(rail?.width ?? 0).toBeGreaterThanOrEqual((page?.width ?? 0) - 1);
  });

  it("should_fill_the_page_with_the_usage_and_people_of_its_parent", async () => {
    const user = "20000000-0000-4000-8000-000000000049";
    await renderShell(`/subscriptions/${ORG}`, {
      admin: teamflowAdmin(
        {
          subscriptions: [plan(ORG)],
          organizations: [{ id: ORG, name: "Cedar Learning" }],
          monthly_usage: [
            {
              organization_id: ORG,
              month: "2026-10-01",
              tasks_created: 40,
              comments_created: 12,
              transitions: 9,
            },
          ],
          memberships: [
            {
              organization_id: ORG,
              user_id: user,
              role: "owner",
              created_at: "2026-08-03T09:00:00Z",
            },
          ],
          profiles: [{ id: user, name: "Lucia Moreno" }],
        },
        [],
        { monthly_usage: { organization_id: { filterOps: [] } } },
      ),
      tenant: createTenant({ resource: "organizations" }),
      viewport: { width: WIDE, height: TALL },
    });

    await expect
      .poll(() =>
        [
          ...document.querySelectorAll(
            '[data-slot="related-list"] h2, [data-slot="related-list"] h3',
          ),
        ]
          .map((heading) => heading.textContent)
          .join(" | "),
      )
      .toMatch(/Monthly usage \| Profiles/u);
  });

  it("should_show_the_person_behind_a_membership_rather_than_the_whole_organization", async () => {
    const user = "20000000-0000-4000-8000-000000000049";
    await renderShell(`/memberships/${ORG}~${user}`, {
      admin: teamflowAdmin({
        memberships: [
          {
            organization_id: ORG,
            user_id: user,
            role: "owner",
            created_at: "2026-08-03T09:00:00Z",
          },
        ],
        profiles: [{ id: user, name: "Lucia Moreno" }],
        organizations: [{ id: ORG, name: "Cedar Learning" }],
        tasks: [
          {
            id: "40000000-0000-4000-8000-000000000001",
            organization_id: ORG,
            title: "Grade essays",
            status: "todo",
            created_by: user,
          },
        ],
      }),
      tenant: createTenant({ resource: "organizations" }),
      viewport: { width: WIDE, height: TALL },
    });

    await expect
      .poll(() =>
        [
          ...document.querySelectorAll(
            '[data-slot="related-list"] h2, [data-slot="related-list"] h3',
          ),
        ]
          .map((heading) => heading.textContent)
          .join(" | "),
      )
      .toContain("Tasks they created");
  });

  it("should_not_count_the_only_record_in_the_crumb", async () => {
    await renderShell("/subscriptions", {
      admin: teamflowAdmin({ subscriptions: [plan(ORG)], organizations: [] }),
    });

    await expect.poll(() => slot("record-page")).not.toBeNull();
    await settled();
    expect(slot("crumb-count")).toBeNull();
  });

  it("should_not_show_a_sibling_list_that_holds_only_the_record_itself", async () => {
    const user = "20000000-0000-4000-8000-000000000049";
    await renderShell(`/memberships/${ORG}~${user}`, {
      admin: teamflowAdmin({
        memberships: [
          {
            organization_id: ORG,
            user_id: user,
            role: "owner",
            created_at: "2026-08-03T09:00:00Z",
          },
        ],
        profiles: [{ id: user, name: "Lucia Moreno" }],
        organizations: [{ id: ORG, name: "Cedar Learning" }],
      }),
    });

    await expect.poll(() => slot("record-page")).not.toBeNull();
    await expect.poll(() => document.body.textContent).toContain("Cedar Learning");
    await settled();
    expect(slot("related-list")).toBeNull();
  });

  it("should_keep_the_list_when_several_parents_are_visible", async () => {
    await renderShell("/subscriptions", {
      admin: teamflowAdmin({ subscriptions: [plan(ORG), plan(OTHER)], organizations: [] }),
    });

    await expect.poll(() => document.querySelector('[role="grid"], table')).not.toBeNull();
    expect(slot("record-page")).toBeNull();
  });
});
