import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, lumenSpecWith } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const SCORES = [20.66, 92, 57.2] as const;
const TABLE_FIRST = { customers: "table" } as const;

function admin() {
  return createTestAdmin(
    [
      lumen.list(
        "customers",
        SCORES.map((score, index) => customer(index + 1, { name: `Customer ${index}`, score })),
      ),
      lumen.list("orders", []),
    ],
    {},
    {},
    lumenSpecWith({ CustomerResource: { score: { type: "number", nullable: true } } }),
  );
}

describe("numeric columns", () => {
  it("should_give_every_value_the_same_fraction_digits_and_align_them_at_the_end", async () => {
    await renderShell("/customers", { admin: admin(), views: TABLE_FIRST });

    const cells = () => [...document.querySelectorAll<HTMLElement>('td[data-col="score"]')];
    await expect
      .poll(() => cells().map((cell) => cell?.textContent?.trim()))
      .toEqual(["20.66", "92.00", "57.20"]);
    const ends = cells().map((cell) => {
      const text = cell?.querySelector("span");
      return Math.round(text?.getBoundingClientRect().right ?? 0);
    });
    expect(new Set(ends).size).toBe(1);
    expect(
      getComputedStyle(cells()[0]?.querySelector("span") ?? document.body).fontVariantNumeric,
    ).toContain("tabular-nums");
  });
});
