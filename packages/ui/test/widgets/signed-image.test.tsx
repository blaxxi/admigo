import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { SignedImage } from "../../src";
import { createTestAdmin } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ORDER_ID = 22;
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const BROKEN = "https://files.example.test/expired.png";

function grantWith(urls: readonly string[], grants: { count: number }) {
  return http.post(`${LUMEN_BASE_URL}/orders/:id/refund`, () => {
    const url = urls[Math.min(grants.count, urls.length - 1)];
    grants.count += 1;
    return HttpResponse.json({ data: { url } });
  });
}

function onPage(element: ReactNode, urls: readonly string[], grants: { count: number }) {
  return renderShell("/scan", {
    admin: createTestAdmin([grantWith(urls, grants), ...emptyLists()]),
    pages: [{ path: "/scan", element }],
  });
}

const image = (
  <SignedImage
    operation="orders.refund"
    input={{ path: { order: ORDER_ID } }}
    path="data.url"
    alt="Page 1"
    width={800}
    height={1100}
  />
);

describe("SignedImage", () => {
  it("should_show_the_image_at_the_url_the_operation_grants", async () => {
    const grants = { count: 0 };
    const { screen } = await onPage(image, [PIXEL], grants);

    await expect.element(screen.getByRole("img", { name: "Page 1" })).toHaveAttribute("src", PIXEL);
    expect(grants.count).toBe(1);
  });

  it("should_ask_for_a_new_url_once_when_the_image_fails", async () => {
    const grants = { count: 0 };
    const { screen } = await onPage(image, [BROKEN, PIXEL], grants);

    await expect.element(screen.getByRole("img", { name: "Page 1" })).toHaveAttribute("src", PIXEL);
    expect(grants.count).toBe(2);
  });

  it("should_offer_a_refresh_when_the_new_url_fails_too", async () => {
    const grants = { count: 0 };
    const { screen } = await onPage(image, [BROKEN], grants);

    await screen.getByRole("button", { name: "Refresh image" }).click();

    await expect.poll(() => grants.count).toBe(3);
  });

  it("should_tell_the_page_once_the_image_has_loaded", async () => {
    const grants = { count: 0 };
    const loads: string[] = [];
    await onPage(
      <SignedImage
        operation="orders.refund"
        input={{ path: { order: ORDER_ID } }}
        path="data.url"
        alt="Page 1"
        width={800}
        height={1100}
        onLoad={() => loads.push("loaded")}
      />,
      [BROKEN, PIXEL],
      grants,
    );

    await expect.poll(() => loads).toEqual(["loaded"]);
  });
});
