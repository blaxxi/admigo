import { describe, expect, it } from "vitest";
import { act } from "../../act";
import { createTestAdmin, customer } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const ADA = customer(2, { name: "Ada Lovelace", email: "ada@example.test" });

describe("masked fields", () => {
  it("should_hide_a_sensitive_value_until_it_is_revealed", async () => {
    const admin = createTestAdmin([lumen.list("customers", [ADA])], {
      resources: { customers: { fields: { email: { sensitive: "masked" } } } },
    });
    const { screen } = await renderShell("/customers", { admin });
    await expect.element(screen.getByText("Ada Lovelace")).toBeVisible();

    expect(screen.getByText("ada@example.test").query()).toBeNull();
    await act(() => screen.getByRole("button", { name: "Show Email" }).click());

    await expect.element(screen.getByText("ada@example.test")).toBeVisible();
  });
});
