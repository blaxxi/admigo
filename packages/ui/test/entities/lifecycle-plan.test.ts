import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { lifecycleTimeline } from "../../src/entities/resource/model/lifecycle";

const STEPS = ["draft", "review", "live"];

function stage(transitions: Readonly<Record<string, readonly string[]>>): FieldDef {
  return {
    name: "stage",
    label: "Stage",
    type: "enum",
    nullable: false,
    readOnly: false,
    required: true,
    enumValues: [...STEPS, "withdrawn", "failed"],
    lifecycle: { transitions },
  };
}

function states(field: FieldDef, record: Readonly<Record<string, unknown>>): readonly string[] {
  return lifecycleTimeline(field, record, { steps: STEPS }).steps.map(
    (step) => `${step.value}:${step.state}`,
  );
}

describe("lifecycle plan", () => {
  it("should_infer_the_last_reached_step_from_the_moves_that_lead_to_the_status", () => {
    const field = stage({ draft: ["review"], review: ["live", "failed"], live: ["failed"] });

    expect(states(field, { stage: "failed" })).toEqual([
      "draft:done",
      "review:done",
      "failed:ended",
    ]);
  });

  it("should_keep_the_whole_path_unreached_when_no_step_leads_to_the_status", () => {
    const field = stage({ draft: ["review"], review: ["live"] });

    expect(states(field, { stage: "withdrawn" })).toEqual([
      "draft:next",
      "review:next",
      "live:next",
      "withdrawn:ended",
    ]);
  });

  it("should_keep_an_untouched_path_when_the_record_has_no_status", () => {
    const field = stage({ draft: ["review"] });
    const plan = lifecycleTimeline(field, { stage: null }, { steps: STEPS });

    expect(plan.offPath).toBe(false);
    expect(plan.steps.map((step) => step.state)).toEqual(["next", "next", "next"]);
  });

  it("should_prefer_the_history_over_the_declared_moves", () => {
    const field = stage({ draft: ["failed"], review: ["failed"], live: ["failed"] });
    const record = {
      stage: "failed",
      moves: [
        { to: "live", created_at: "2026-11-07T10:00:00Z" },
        { to: "failed", created_at: "2026-11-08T10:00:00Z" },
      ],
    };
    const plan = lifecycleTimeline(field, record, { steps: STEPS, historyField: "moves" });

    expect(plan.steps.map((step) => `${step.value}:${step.state}`)).toEqual([
      "draft:done",
      "review:done",
      "live:done",
      "failed:ended",
    ]);
    expect(plan.steps.at(-1)?.at).toBe("2026-11-08T10:00:00Z");
    expect(plan.offPath).toBe(true);
  });
});
