import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { Sent } from "../../msw/teamflow";
import { teamflowAdmin } from "../../msw/teamflow";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const MAYA = "00000000-0000-4000-8000-0000000000a1";

function person() {
  return {
    id: MAYA,
    name: "Maya Chen",
    email: "maya@example.com",
    avatar_url: null,
    locale: "en-US",
    timezone: "Europe/Berlin",
  };
}

afterEach(() => cleanup());

describe("vocabulary fields in a form", () => {
  it("should_pick_a_time_zone_by_city_with_its_offset", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/profiles/${MAYA}/edit`, {
      admin: teamflowAdmin({ profiles: [person()] }, sent),
    });
    const zone = screen.getByRole("combobox", { name: "Timezone" });
    await expect.poll(() => zone.element().textContent).toContain("Berlin");
    expect(zone.element().textContent).toMatch(/Central European Time · GMT\+[12]/u);

    await zone.click();
    await userEvent.keyboard("lisbon");
    await screen.getByRole("option", { name: /Lisbon/u }).click();
    await screen.getByRole("button", { name: /^Save/u }).click();

    await expect
      .poll(() => sent.find((entry) => entry.table === "profiles")?.body)
      .toMatchObject({ timezone: "Europe/Lisbon" });
  });

  it("should_pick_a_locale_by_its_name_in_the_interface_language", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/profiles/${MAYA}/edit`, {
      admin: teamflowAdmin({ profiles: [person()] }, sent),
    });
    const locale = screen.getByRole("combobox", { name: "Locale" });
    await expect.poll(() => locale.element().textContent).toContain("American English");

    await locale.click();
    await userEvent.keyboard("brazil");
    await screen.getByRole("option", { name: /Brazilian Portuguese/u }).click();
    await screen.getByRole("button", { name: /^Save/u }).click();

    await expect
      .poll(() => sent.find((entry) => entry.table === "profiles")?.body)
      .toMatchObject({ locale: "pt-BR" });
  });
});
