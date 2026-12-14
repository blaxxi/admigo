import { describe, expect, it } from "vitest";
import { navKeys } from "../../src/widgets/app-shell/model/nav";

const GO = "G";

describe("nav keys", () => {
  it("should_give_each_resource_its_first_letter_when_letters_are_free", () => {
    expect(navKeys(["Orders", "Products", "Customers"])).toEqual([
      [GO, "O"],
      [GO, "P"],
      [GO, "C"],
    ]);
  });

  it("should_take_the_next_free_letter_when_first_letters_collide", () => {
    expect(navKeys(["Categories", "Customers"])).toEqual([
      [GO, "C"],
      [GO, "U"],
    ]);
  });

  it("should_fold_accents_and_skip_other_scripts_when_picking_letters", () => {
    expect(navKeys(["Заказы", "Éclairs"])).toEqual([undefined, [GO, "E"]]);
  });

  it("should_skip_the_layout_letters_when_picking_keys", () => {
    expect(navKeys(["Teams", "Brands"])).toEqual([
      [GO, "E"],
      [GO, "R"],
    ]);
  });

  it("should_leave_a_resource_without_keys_when_every_letter_is_taken", () => {
    expect(navKeys(["Ac", "Ca", "Ac"])).toEqual([[GO, "A"], [GO, "C"], undefined]);
  });
});
