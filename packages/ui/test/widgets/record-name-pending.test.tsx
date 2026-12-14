import { describe, expect, it } from "vitest";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "10000000-0000-4000-8000-000000000005";
const NAME = "Cedar Learning";
const NAMED_BY = "organizations";

function heldAdmin() {
  const { promise: answered, resolve: answer, reject: fail } = Promise.withResolvers<void>();
  const admin = teamflowAdmin(
    {
      subscriptions: [{ organization_id: ORG, plan: "team", seats: 15 }],
      organizations: [{ id: ORG, name: NAME, slug: "cedar" }],
    },
    [],
    {},
    {},
    {},
    (table) => (table === NAMED_BY ? answered : Promise.resolve()),
  );
  return { admin, answer, fail };
}

function crumb(): Element | null {
  return document.querySelector(
    'nav[aria-label="Breadcrumb"] li:has(a[href$="/subscriptions/' + ORG + '"])',
  );
}

describe("record names that come from a related record", () => {
  it("should_mark_the_record_crumb_busy_until_its_related_name_loads", async () => {
    const { admin, answer } = heldAdmin();
    await renderShell(`/subscriptions/${ORG}/edit`, { admin });

    await expect.poll(() => crumb()?.querySelector('[aria-busy="true"]') ?? null).not.toBeNull();
    expect(crumb()?.textContent).not.toContain("#");

    answer();

    await expect.poll(() => crumb()?.textContent).toBe(NAME);
    expect(crumb()?.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it("should_mark_the_record_title_busy_until_its_related_name_loads", async () => {
    const { admin, answer } = heldAdmin();
    await renderShell(`/subscriptions/${ORG}`, { admin });
    const title = () => document.querySelector('[data-slot="record-title"]');

    await expect.poll(() => title()?.getAttribute("aria-busy")).toBe("true");
    expect(title()?.textContent).not.toContain("#");

    answer();

    await expect.poll(() => title()?.textContent).toBe(NAME);
    expect(title()?.getAttribute("aria-busy")).toBeNull();
  });
  it("should_fall_back_to_the_id_when_the_related_name_cannot_load", async () => {
    const { admin, fail } = heldAdmin();
    await renderShell(`/subscriptions/${ORG}/edit`, { admin });
    await expect.poll(() => crumb()?.querySelector('[aria-busy="true"]') ?? null).not.toBeNull();

    fail(new TypeError("Failed to fetch"));

    await expect.poll(() => crumb()?.textContent).toContain("#");
    expect(crumb()?.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
