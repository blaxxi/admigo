import { describe, expect, it } from "vitest";
import { opensPeek } from "../../src/widgets/resource-table/model/row-link";

const PLAIN = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe("row link", () => {
  it("should_open_the_peek_when_the_primary_button_is_clicked_without_modifiers", () => {
    expect(opensPeek(PLAIN)).toBe(true);
  });

  it.each([
    ["meta", { ...PLAIN, metaKey: true }],
    ["ctrl", { ...PLAIN, ctrlKey: true }],
    ["shift", { ...PLAIN, shiftKey: true }],
    ["alt", { ...PLAIN, altKey: true }],
    ["middle", { ...PLAIN, button: 1 }],
  ])("should_leave_a_%s_click_to_the_browser_link", (_name, event) => {
    expect(opensPeek(event)).toBe(false);
  });
});
