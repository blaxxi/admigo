import { describe, expect, it } from "vitest";
import {
  contextField,
  dataShape,
  listArchetypes,
  routeRelation,
} from "../../src/entities/resource/model/archetype";
import { recordLayout, timelineEvents } from "../../src/widgets/record-view/model/layout";
import { findFleet, incidents, telemetryPoints, trips, vehicles } from "../fixtures/fleet";

describe("records of a fleet", () => {
  it("should_give_an_incident_note_its_own_section_in_the_main_column", () => {
    const layout = recordLayout(incidents, {});

    expect(layout.sections).toContainEqual(
      expect.objectContaining({ kind: "text", field: expect.objectContaining({ name: "notes" }) }),
    );
    expect(layout.details.map((field) => field.name)).not.toContain("notes");
  });

  it("should_read_an_incident_note_as_the_body_of_its_feed_item", () => {
    expect(dataShape(incidents, findFleet).body?.name).toBe("notes");
  });

  it("should_place_a_trip_on_a_route_through_its_stops", () => {
    expect(routeRelation(trips, findFleet)?.relation.name).toBe("stops");
  });

  it("should_not_draw_a_route_through_a_log_of_readings", () => {
    expect(routeRelation(vehicles, findFleet)).toBeUndefined();
  });

  it("should_show_an_incident_in_the_context_of_its_trip", () => {
    expect(contextField(incidents, findFleet)?.name).toBe("tripId");
  });

  it("should_not_give_a_dated_record_without_an_event_a_context_record", () => {
    const plan = {
      ...incidents,
      fields: incidents.fields.filter((field) => field.name !== "notes" && field.name !== "type"),
    };

    expect(contextField(plan, findFleet)).toBeUndefined();
  });

  it("should_not_give_a_trip_a_context_record", () => {
    expect(contextField(trips, findFleet)).toBeUndefined();
  });

  it("should_chart_readings_stamped_with_a_short_ts_field", () => {
    expect(listArchetypes(telemetryPoints, findFleet)).toContain("chart");
  });

  it("should_tell_a_trip_story_from_what_happened_not_from_its_plan", () => {
    const events = timelineEvents(
      recordLayout(trips, {}),
      {
        scheduledStart: "2026-11-10T08:00:00Z",
        scheduledEnd: "2026-11-10T18:00:00Z",
        actualStart: "2026-11-10T08:10:00Z",
        actualEnd: "2026-11-10T17:45:00Z",
      },
      new Date("2026-11-12T00:00:00Z"),
    );

    expect(events.map((event) => event.field.name)).toEqual(["actualEnd", "actualStart"]);
  });
});
