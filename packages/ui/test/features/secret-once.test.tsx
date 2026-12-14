import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { revealSecret } from "../../src/features/edit-record/model/secret";
import { createTestAdmin } from "../factories";
import { axeViolations } from "../axe";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { clearToasts } from "../toast";
import "../../src/app/styles/styles.css";

const TOKEN = `lumen_${"once".repeat(12)}`;
const KEY = {
  id: 5,
  name: "CI deploys",
  last4: TOKEN.slice(-4),
  created_at: "2026-11-13T09:00:00Z",
};

const READ_ONLY = {
  resources: {
    "api-keys": {
      fields: {
        id: { readOnly: true },
        last4: { readOnly: true },
        created_at: { readOnly: true },
      },
    },
  },
};

function storedText(): string {
  return [...Object.values({ ...localStorage }), ...Object.values({ ...sessionStorage })].join(" ");
}

afterEach(clearToasts);

describe("secret once model", () => {
  it("should_split_a_one_time_secret_from_the_created_record", () => {
    const def = createTestAdmin().resource("api-keys").def;

    const split = revealSecret(def, { api_key: KEY, token: TOKEN });

    expect(split.secret).toEqual({ name: "token", value: TOKEN });
    expect(split.record).toEqual(KEY);
  });

  it("should_leave_an_ordinary_created_record_alone", () => {
    const def = createTestAdmin().resource("api-keys").def;

    expect(revealSecret(def, KEY)).toEqual({ record: KEY });
  });
});

describe("secret once dialog", () => {
  it("should_show_the_new_token_once_with_copy_and_keep_it_out_of_caches", async () => {
    const created: unknown[] = [];
    const { screen, router } = await renderShell("/api-keys/new", {
      admin: createTestAdmin(
        [
          lumen.list("api-keys", [KEY]),
          http.post(`${LUMEN_BASE_URL}/api-keys`, async ({ request }) => {
            created.push(await request.json());
            return HttpResponse.json(
              { api_key: KEY, token: TOKEN },
              { status: 201, headers: { "Cache-Control": "no-store" } },
            );
          }),
        ],
        READ_ONLY,
      ),
    });

    await screen.getByLabelText("Name").fill(KEY.name);
    await screen.getByRole("button", { name: /^Create/ }).click();

    const dialog = screen.getByRole("alertdialog");
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByRole("textbox")).toHaveValue(TOKEN);
    await expect.element(dialog.getByRole("button", { name: "Copy secret" })).toBeVisible();
    expect(await axeViolations()).toEqual([]);
    await dialog.getByRole("button", { name: "I’ve saved it" }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/api-keys");
    expect(created).toEqual([{ name: KEY.name }]);
    expect(document.body.textContent).not.toContain(TOKEN);
    expect(storedText()).not.toContain(TOKEN);
  });
});
