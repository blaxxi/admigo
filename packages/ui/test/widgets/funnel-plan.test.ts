import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { terminalValues } from "../../src/entities/resource";
import { defaultSteps, funnelPlan } from "../../src/widgets/insights/ui/funnel";

const STATUS: FieldDef = {
  name: "status",
  type: "enum",
  label: "Status",
  nullable: false,
  readOnly: false,
  required: true,
  enumValues: ["pending", "paid", "shipped", "refunded", "cancelled"],
};
const COUNTS = new Map([
  ["pending", 3],
  ["paid", 6],
  ["shipped", 2],
  ["refunded", 1],
  ["cancelled", 4],
]);

describe("funnel plan", () => {
  it("should_count_every_record_at_or_past_a_step_as_having_reached_it", () => {
    const plan = funnelPlan(STATUS.enumValues ?? [], ["pending", "paid", "shipped"], COUNTS);

    expect(plan.steps.map((step) => step.reached)).toEqual([11, 8, 2]);
    expect(plan.dropped).toBe(5);
  });

  it("should_leave_negative_outcomes_out_of_the_default_steps", () => {
    expect(defaultSteps(STATUS)).toEqual(["pending", "paid", "shipped"]);
  });

  it("should_find_terminal_states_whatever_their_case", () => {
    const upper = { ...STATUS, enumValues: ["PLANNED", "IN_TRANSIT", "DELIVERED", "CANCELLED"] };

    expect(terminalValues(upper)).toEqual(["DELIVERED", "CANCELLED"]);
  });
});
