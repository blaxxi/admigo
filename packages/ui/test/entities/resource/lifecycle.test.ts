import type { ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { canMove, lifecycleField, nextSteps } from "../../../src/entities/resource/model/lifecycle";
import { demoDefs } from "../../demo-configs";
import { trips } from "../../fixtures/fleet";

const LIFECYCLE = {
  transitions: {
    PLANNED: ["DISPATCHED", "CANCELLED"],
    DISPATCHED: ["IN_TRANSIT", "DELAYED", "CANCELLED"],
    DELAYED: ["IN_TRANSIT", "PLANNED"],
    DELIVERED: [],
  },
  actions: { DISPATCHED: "Dispatch", IN_TRANSIT: "Start trip", CANCELLED: "Cancel" },
  steps: { DELAYED: { IN_TRANSIT: "Resume trip" } },
};

const managed: ResourceDef = {
  ...trips,
  fields: trips.fields.map((field) =>
    field.name === "status" ? { ...field, lifecycle: LIFECYCLE } : field,
  ),
};

const label = ({ to, back }: { readonly to: string; readonly back: boolean }) =>
  `${back ? "back" : "move"}:${to}`;

describe("lifecycle steps", () => {
  it("should_find_the_field_that_declares_a_lifecycle", () => {
    expect(lifecycleField(managed)?.name).toBe("status");
    expect(lifecycleField(trips)).toBeUndefined();
  });

  it("should_name_each_allowed_step_by_its_action", () => {
    const field = lifecycleField(managed);
    if (field === undefined) throw new Error("status has no lifecycle");

    expect(nextSteps(field, "DISPATCHED", label)).toEqual([
      { to: "IN_TRANSIT", label: "Start trip" },
      { to: "DELAYED", label: "move:DELAYED" },
      { to: "CANCELLED", label: "Cancel" },
    ]);
  });

  it("should_name_a_step_by_its_transition_before_its_target", () => {
    const field = lifecycleField(managed);
    if (field === undefined) throw new Error("status has no lifecycle");

    expect(nextSteps(field, "DELAYED", label)).toEqual([
      { to: "IN_TRANSIT", label: "Resume trip" },
      { to: "PLANNED", label: "back:PLANNED" },
    ]);
  });

  it("should_offer_nothing_from_a_final_or_unknown_state", () => {
    const field = lifecycleField(managed);
    if (field === undefined) throw new Error("status has no lifecycle");

    expect(nextSteps(field, "DELIVERED", label)).toEqual([]);
    expect(nextSteps(field, undefined, label)).toEqual([]);
  });

  it("should_resume_a_delayed_fleetwatch_trip_rather_than_start_it", async () => {
    const defs = await demoDefs("fleetwatch/admin");
    const def = defs.find((candidate) => candidate.name === "trips");
    const field = def === undefined ? undefined : lifecycleField(def);
    if (field === undefined) throw new Error("trips have no lifecycle");

    expect(nextSteps(field, "DELAYED", label).map((step) => step.label)).toContain("Resume trip");
    expect(nextSteps(field, "DISPATCHED", label).map((step) => step.label)).toContain("Start trip");
  });
});

describe("moves allowed per record", () => {
  const stage = {
    name: "stage",
    type: "enum" as const,
    label: "Stage",
    nullable: false,
    readOnly: false,
    required: true,
    enumValues: ["new", "quoted", "won", "lost"],
    lifecycle: { transitions: {}, allowedFrom: "available_moves[]" },
  };
  const name = ({ to }: { readonly to: string }) => `To ${to}`;

  it("should_offer_only_the_moves_the_record_lists", () => {
    const record = { stage: "new", available_moves: ["quoted", "lost"] };

    expect(nextSteps(stage, "new", name, record).map((step) => step.to)).toEqual([
      "quoted",
      "lost",
    ]);
    expect(canMove(stage, record, "won")).toBe(false);
    expect(canMove(stage, record, "quoted")).toBe(true);
    expect(canMove(stage, record, "new")).toBe(true);
  });

  it("should_read_moves_from_objects_in_the_record", () => {
    const record = { stage: "new", available_transitions: [{ to: "won" }] };
    const field = {
      ...stage,
      lifecycle: { transitions: {}, allowedFrom: "available_transitions[].to" },
    };

    expect(canMove(field, record, "won")).toBe(true);
    expect(canMove(field, record, "lost")).toBe(false);
  });
});
