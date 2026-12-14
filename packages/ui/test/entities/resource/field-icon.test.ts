import type { FieldDef } from "@admigo/core";
import { SmartPhone01Icon } from "@hugeicons/core-free-icons";
import { describe, expect, it } from "vitest";
import { fieldIcon } from "../../../src/entities/resource/ui/field-icon";

function listOf(name: string, items: FieldDef["type"]): FieldDef {
  return {
    name,
    label: name,
    type: "list",
    nullable: false,
    readOnly: false,
    required: false,
    items: {
      name: "item",
      label: "Item",
      type: items,
      nullable: true,
      readOnly: false,
      required: false,
    },
  };
}

describe("fieldIcon", () => {
  it("should_mark_a_list_of_phone_numbers_with_the_phone_icon", () => {
    expect(fieldIcon(listOf("phones", "string"))).toBe(SmartPhone01Icon);
  });

  it("should_not_mark_a_list_of_plain_strings_with_the_phone_icon", () => {
    expect(fieldIcon(listOf("aliases", "string"))).not.toBe(SmartPhone01Icon);
  });
});
