import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORG = "00000000-0000-4000-8000-000000000001";
const MAYA = "00000000-0000-4000-8000-0000000000a1";
const READABLE = `${ORG}~${MAYA}`;

afterEach(() => cleanup());

function admin() {
  return teamflowAdmin({
    memberships: [
      { organization_id: ORG, user_id: MAYA, role: "member", created_at: "2026-11-01T09:00:00Z" },
    ],
    profiles: [{ id: MAYA, name: "Maya Chen" }],
  });
}

function memberLink(): HTMLAnchorElement | null {
  return document.querySelector<HTMLAnchorElement>('[role="grid"] a[href*="/memberships/"]');
}

describe("links to a record with a composite key", () => {
  it("should_write_the_key_as_readable_parts_in_the_record_link", async () => {
    await renderShell("/memberships", { admin: admin() });

    await expect.poll(() => memberLink()).not.toBeNull();
    const href = decodeURIComponent(memberLink()?.getAttribute("href") ?? "");
    expect(href).toContain(`/memberships/${READABLE}`);
    expect(href).not.toContain("[");
  });

  it("should_write_the_key_as_readable_parts_in_the_peek_param", async () => {
    const { router } = await renderShell("/memberships", { admin: admin() });
    await expect.poll(() => memberLink()).not.toBeNull();

    memberLink()?.click();

    await expect
      .poll(() => new URLSearchParams(router.state.location.searchStr).get("peek"))
      .toBe(READABLE);
  });
});
