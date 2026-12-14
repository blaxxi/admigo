import { describe, expect, it } from "vitest";
import { SIGN_IN_LAYOUTS } from "../src/catalog";

const IMPORT = /from "([^"]+)"/g;

describe("sign-in layout catalog", () => {
  it("should_offer_each_layout_once_in_install_order", () => {
    expect(SIGN_IN_LAYOUTS.map(({ id }) => id)).toEqual([
      "centered",
      "split",
      "backdrop",
      "picker",
      "bare",
    ]);
  });

  it.each(SIGN_IN_LAYOUTS.map((choice) => [choice.id, choice] as const))(
    "should_write_a_%s_sign_in_route_from_public_exports_only",
    (id, choice) => {
      const imports = [...choice.source.matchAll(IMPORT)].map((match) => match[1]);

      expect(choice.file).toBe("src/app/sign-in.tsx");
      expect(imports).toEqual(["@admigo/ui"]);
      expect(choice.source).toContain("export function SignIn()");
      expect(choice.source).toContain(`layout="${id}"`);
      expect(choice.summary.length).toBeGreaterThan(0);
    },
  );
});
