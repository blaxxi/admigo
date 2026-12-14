import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TRANSITION_ALLOWANCES } from "../../scripts/transition-allowances";
import { auditDirectory, auditSource } from "../../scripts/transition-audit";

const SOURCE = fileURLToPath(new URL("../../src", import.meta.url));
const FILE = "sample.tsx";

function kinds(text: string): readonly string[] {
  return auditSource(text, FILE).map((finding) => finding.kind);
}

const PACKAGE_SCAN_MS = 30_000;

describe("transition audit", () => {
  it("should_flag_hover_colour_when_element_has_no_transition", () => {
    expect(kinds(`<a className="text-foreground hover:bg-muted" />`)).toEqual(["missing"]);
  });

  it("should_pass_hover_colour_when_element_declares_a_transition", () => {
    expect(kinds(`<a className="transition-colors duration-fast hover:bg-muted" />`)).toEqual([]);
  });

  it("should_read_every_string_inside_cn_when_classes_are_conditional", () => {
    const text = `<a className={cn("transition-colors", active && "hover:bg-muted")} />`;

    expect(kinds(text)).toEqual([]);
  });

  it("should_treat_cva_base_and_variants_as_one_element_when_auditing", () => {
    const text = `const button = cva("transition-colors", { variants: { v: { a: "hover:bg-muted" } } });`;

    expect(kinds(text)).toEqual([]);
  });

  it("should_flag_cva_variants_when_base_has_no_transition", () => {
    const text = `const button = cva("flex", { variants: { v: { a: "data-[state=open]:bg-muted" } } });`;

    expect(kinds(text)).toEqual(["missing"]);
  });

  it("should_ignore_focus_ring_and_cursor_when_auditing_states", () => {
    expect(kinds(`<a className="focus-visible:focus-ring hover:cursor-pointer" />`)).toEqual([]);
  });

  it("should_flag_transition_all_when_element_animates_everything", () => {
    expect(kinds(`<a className="transition-all hover:bg-muted" />`)).toEqual(["all"]);
  });

  it("should_flag_layout_properties_when_transition_lists_width", () => {
    expect(kinds(`<a className="transition-[width] hover:bg-muted" />`)).toEqual(["layout"]);
  });

  it("should_not_count_transition_none_as_a_transition", () => {
    expect(kinds(`<a className="transition-none hover:bg-muted" />`)).toEqual(["missing"]);
  });

  it(
    "should_find_no_untransitioned_state_when_scanning_the_package",
    async () => {
      const findings = await auditDirectory(SOURCE, TRANSITION_ALLOWANCES);

      expect(findings).toEqual([]);
    },
    PACKAGE_SCAN_MS,
  );
});
