import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TAKEN = "A customer with this email already exists";
const CONFLICT_TITLE = "This record changed";

function admin(sent: unknown[], status = 409) {
  return createTestAdmin(
    [
      lumen.list("customers", []),
      http.post(`${LUMEN_BASE_URL}/customers`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ message: "Duplicate" }, { status });
      }),
    ],
    {
      operations: {
        "customers.store": {
          errors: { "409": { message: TAKEN, field: "email" } },
          fields: { email: { transform: "lowercase" } },
        },
      },
    },
  );
}

describe("resource forms with their bound operation", () => {
  it("should_show_the_create_operation_error_copy_on_its_field", async () => {
    const sent: unknown[] = [];
    const { screen } = await renderShell("/customers/new", { admin: admin(sent) });

    await screen.getByLabelText(/^Name/).fill("Ada");
    await screen.getByLabelText(/^Email/).fill("Ada@Example.test");
    await screen.getByRole("button", { name: /^Create/ }).click();

    await expect.element(screen.getByText(TAKEN)).toBeVisible();
    expect(screen.getByText(CONFLICT_TITLE).query()).toBeNull();
    await expect.element(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
  });

  it("should_send_the_value_shaped_by_the_create_operation_field", async () => {
    const sent: unknown[] = [];
    const { screen } = await renderShell("/customers/new", { admin: admin(sent) });

    await screen.getByLabelText(/^Name/).fill("Ada");
    await screen.getByLabelText(/^Email/).fill("Ada@Example.test");
    await screen.getByRole("button", { name: /^Create/ }).click();

    await expect.poll(() => sent).toEqual([expect.objectContaining({ email: "ada@example.test" })]);
  });
});
