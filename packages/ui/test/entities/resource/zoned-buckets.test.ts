import { AdminError } from "@admigo/core";
import type { AdminResource, AggregateBucket, AggregateRequest } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { zonedAggregate } from "../../../src/entities/resource/model/zoned-buckets";
import { createTestAdmin } from "../../factories";

const WARSAW = "Europe/Warsaw";
const KOLKATA = "Asia/Kolkata";
const FROM = "2026-11-01T00:00:00Z";
const TO = "2026-11-08T00:00:00Z";
const YEAR_LATER = "2027-11-01T00:00:00Z";

type Answer = (request: AggregateRequest) => readonly AggregateBucket[];

function resourceWith(answer: Answer, hourBuckets = true) {
  const base = createTestAdmin().resource("orders");
  const sent: AggregateRequest[] = [];
  const resource: AdminResource = {
    ...base,
    def: {
      ...base.def,
      fields: base.def.fields.map((field) =>
        field.name === "placed_on" ? { ...field, type: "datetime" as const } : field,
      ),
    },
    capabilities: () => ({ ...base.capabilities(), aggregate: "native", hourBuckets }),
    aggregate: (request) => {
      sent.push(request);
      return Promise.resolve(answer(request));
    },
  };
  return { resource, sent };
}

function daily(
  fn: AggregateRequest["metric"]["fn"],
  bucket: "day" | "week" | "month" = "day",
  to = TO,
): AggregateRequest {
  return {
    metric: fn === "count" ? { fn } : { fn, field: "total" },
    groupBy: { field: "placed_on", bucket },
    filters: [
      { field: "placed_on", op: "gte", value: FROM },
      { field: "placed_on", op: "lt", value: to },
    ],
  };
}

const HOURS: readonly AggregateBucket[] = [
  { key: "2026-11-01T22:00:00.000Z", value: 2 },
  { key: "2026-11-01T23:00:00.000Z", value: 3 },
  { key: "2026-11-02T10:00:00.000Z", value: 4 },
];

describe("zoned aggregate buckets", () => {
  it("should_regroup_hours_into_days_of_the_business_time_zone", async () => {
    const { resource, sent } = resourceWith(() => HOURS);

    const buckets = await zonedAggregate(resource, daily("count"), WARSAW);

    expect(sent.map((request) => request.groupBy?.bucket)).toEqual(["hour"]);
    expect(buckets).toEqual([
      { key: "2026-11-01", value: 2 },
      { key: "2026-11-02", value: 7 },
    ]);
  });

  it("should_give_an_hour_to_the_day_that_holds_most_of_it_when_the_offset_is_not_whole", async () => {
    const { resource } = resourceWith(() => [
      { key: "2026-11-01T17:00:00.000Z", value: 1 },
      { key: "2026-11-01T19:00:00.000Z", value: 5 },
    ]);

    const buckets = await zonedAggregate(resource, daily("sum"), KOLKATA);

    expect(buckets).toEqual([
      { key: "2026-11-01", value: 1 },
      { key: "2026-11-02", value: 5 },
    ]);
  });

  it("should_start_weeks_on_monday_and_months_on_the_first_in_the_zone", async () => {
    const { resource } = resourceWith(() => HOURS);

    const weeks = await zonedAggregate(resource, daily("count", "week"), WARSAW);
    const months = await zonedAggregate(resource, daily("count", "month"), WARSAW);

    expect(weeks).toEqual([
      { key: "2026-10-26", value: 2 },
      { key: "2026-11-02", value: 7 },
    ]);
    expect(months).toEqual([{ key: "2026-11-01", value: 9 }]);
  });

  it("should_keep_the_extremes_of_hours_for_minimums_and_maximums", async () => {
    const { resource } = resourceWith(() => HOURS);

    expect(await zonedAggregate(resource, daily("min"), WARSAW)).toEqual([
      { key: "2026-11-01", value: 2 },
      { key: "2026-11-02", value: 3 },
    ]);
    expect(await zonedAggregate(resource, daily("max"), WARSAW)).toEqual([
      { key: "2026-11-01", value: 2 },
      { key: "2026-11-02", value: 4 },
    ]);
  });

  it("should_average_from_hourly_sums_and_counts", async () => {
    const { resource, sent } = resourceWith((request) =>
      request.metric.fn === "count"
        ? [
            { key: "2026-11-02T08:00:00.000Z", value: 1 },
            { key: "2026-11-02T09:00:00.000Z", value: 3 },
          ]
        : [
            { key: "2026-11-02T08:00:00.000Z", value: 10 },
            { key: "2026-11-02T09:00:00.000Z", value: 30 },
          ],
    );

    const buckets = await zonedAggregate(resource, daily("avg"), WARSAW);

    expect(sent.map((request) => request.metric.fn).toSorted()).toEqual(["count", "sum"]);
    expect(buckets).toEqual([{ key: "2026-11-02", value: 10 }]);
  });

  it("should_ask_for_server_days_when_the_range_is_too_long_for_hours", async () => {
    const { resource, sent } = resourceWith(() => []);

    await zonedAggregate(resource, daily("count", "day", YEAR_LATER), WARSAW);

    expect(sent.map((request) => request.groupBy?.bucket)).toEqual(["day"]);
  });

  it("should_ask_for_server_days_when_the_backend_has_no_hours", async () => {
    const { resource, sent } = resourceWith(() => [], false);

    await zonedAggregate(resource, daily("count"), WARSAW);

    expect(sent.map((request) => request.groupBy?.bucket)).toEqual(["day"]);
  });

  it("should_ask_for_server_days_when_the_backend_refuses_hours_for_the_field", async () => {
    const { resource, sent } = resourceWith((request) => {
      if (request.groupBy?.bucket === "hour")
        throw new AdminError("unsupported", "No hours", { delivery: "notSent" });
      return [{ key: "2026-11-02", value: 1 }];
    });

    const buckets = await zonedAggregate(resource, daily("count"), WARSAW);

    expect(sent.map((request) => request.groupBy?.bucket)).toEqual(["hour", "day"]);
    expect(buckets).toEqual([{ key: "2026-11-02", value: 1 }]);
  });

  it("should_keep_server_days_for_a_plain_date_field", async () => {
    const { resource, sent } = resourceWith(() => []);
    const dated = {
      ...resource,
      def: {
        ...resource.def,
        fields: resource.def.fields.map((field) =>
          field.name === "placed_on" ? { ...field, type: "date" as const } : field,
        ),
      },
    };

    await zonedAggregate(dated, daily("count"), WARSAW);

    expect(sent.map((request) => request.groupBy?.bucket)).toEqual(["day"]);
  });
});
