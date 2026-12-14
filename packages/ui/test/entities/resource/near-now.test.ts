import { createQuery } from "@admigo/core";
import type { FieldDef, Query, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { nearNow } from "../../../src/entities/resource/model/near-now";
import { trips } from "../../fixtures/fleet";

const NOW = "2026-11-16T09:00:00.000Z";
const PAGE = { kind: "cursor", first: 50 } as const;
const LATEST_FIRST = createQuery({ sort: [{ field: "scheduledStart", dir: "desc" }], page: PAGE });

function scheduled(query: Query, fields: readonly FieldDef[] = trips.fields): ResourceDef {
  return {
    ...trips,
    fields,
    views: [{ id: "all", resource: "trips", name: "All", scope: "global", isDefault: true, query }],
  };
}

describe("nearNow", () => {
  it("should_split_a_default_schedule_order_into_upcoming_soonest_first_and_past_latest_first", () => {
    const def = scheduled(LATEST_FIRST);
    const status = { field: "status", op: "eq", value: "PLANNED" } as const;

    const near = nearNow(def, { ...LATEST_FIRST, filters: [status] }, NOW);

    expect(near?.ahead.filters).toEqual([status, { field: "scheduledEnd", op: "gte", value: NOW }]);
    expect(near?.ahead.sort).toEqual([{ field: "scheduledStart", dir: "asc" }]);
    expect(near?.past.filters).toEqual([status, { field: "scheduledEnd", op: "lt", value: NOW }]);
    expect(near?.past.sort).toEqual([{ field: "scheduledStart", dir: "desc" }]);
  });

  it("should_keep_an_order_the_user_chose", () => {
    const def = scheduled(LATEST_FIRST);

    const near = nearNow(
      def,
      { ...LATEST_FIRST, sort: [{ field: "scheduledStart", dir: "asc" }] },
      NOW,
    );

    expect(near).toBeUndefined();
  });

  it("should_keep_a_default_order_that_is_not_the_schedule", () => {
    const byReference = createQuery({ sort: [{ field: "reference", dir: "asc" }], page: PAGE });

    expect(nearNow(scheduled(byReference), byReference, NOW)).toBeUndefined();
  });

  it("should_keep_the_order_when_the_end_cannot_be_filtered_before_now", () => {
    const fields = trips.fields.map((field) =>
      field.name === "scheduledEnd" ? { ...field, filterOps: ["gte" as const] } : field,
    );

    expect(nearNow(scheduled(LATEST_FIRST, fields), LATEST_FIRST, NOW)).toBeUndefined();
  });

  it("should_end_the_past_just_before_now_when_the_end_takes_only_lte", () => {
    const fields = trips.fields.map((field) =>
      field.name === "scheduledEnd"
        ? { ...field, filterOps: ["gte" as const, "lte" as const] }
        : field,
    );

    const near = nearNow(scheduled(LATEST_FIRST, fields), LATEST_FIRST, NOW);

    expect(near?.past.filters).toEqual([
      { field: "scheduledEnd", op: "lte", value: "2026-11-16T08:59:59.999Z" },
    ]);
  });
});
