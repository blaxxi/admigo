import type { OperationDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { isFieldOperation } from "../../../src/entities/resource/model/field-operations";
import { trips } from "../../fixtures/fleet";

function operation(id: string): OperationDef {
  return {
    id,
    method: "post",
    path: id,
    label: id,
    tags: [],
    resource: "trips",
    scope: "member",
    params: [],
  };
}

const routed: ResourceDef = {
  ...trips,
  writes: {
    transitions: [
      { field: "status", operation: "transitionTrip", input: { id: "id", value: "status" } },
    ],
  },
};

describe("field operations", () => {
  it("should_treat_an_operation_behind_a_status_transition_as_part_of_the_field", () => {
    expect(isFieldOperation(routed, operation("transitionTrip"))).toBe(true);
  });

  it("should_keep_other_operations_as_actions", () => {
    expect(isFieldOperation(routed, operation("bulkDispatch"))).toBe(false);
  });
});
