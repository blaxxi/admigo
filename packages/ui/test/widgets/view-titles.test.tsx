import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { fixClock, freeClock } from "../clock";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 900 } as const;
const HOUR_MS = 3_600_000;
const EVENT_ID = btoa("MaintenanceEvent:42");
const TRIP_ID = btoa("Trip:7");
const ROUTE = { id: "r1", name: "Barcelona to Madrid" };
const VEHICLE = { id: "v1", plate: "FW-0176", latitude: 0, longitude: 0, odometer: 1 };
const TRIP_TITLE = "Barcelona to Madrid · FW-0176";

function at(hours: number): string {
  return new Date(Date.now() + hours * HOUR_MS).toISOString();
}

function untitledTrip() {
  return {
    id: TRIP_ID,
    reference: null,
    routeId: ROUTE.id,
    vehicleId: VEHICLE.id,
    status: "PLANNED",
    scheduledStart: at(1),
    scheduledEnd: at(3),
  };
}

function rawIdShown(): boolean {
  return (
    document.body.textContent.includes(EVENT_ID) || document.body.textContent.includes(TRIP_ID)
  );
}

beforeEach(() => fixClock());
afterEach(() => {
  cleanup();
  freeClock();
});

describe("view item titles", () => {
  it("should_title_calendar_chips_with_the_record_name_when_ids_are_opaque", async () => {
    await renderShell("/maintenance-events?view=calendar", {
      admin: fleetAdmin({
        maintenanceEvents: [
          {
            id: EVENT_ID,
            vehicleId: VEHICLE.id,
            type: "oil_change",
            notes: "Engine oil and filter change",
            scheduledAt: at(0),
            completedAt: null,
            cost: 296,
          },
        ],
        vehicles: [VEHICLE],
      }),
      views: {},
      viewport: WIDE,
    });
    const chip = () => document.querySelector('[data-slot="calendar-event"]');
    await expect.poll(() => chip()?.textContent ?? "").toBe("Engine oil and filter change");

    expect(rawIdShown()).toBe(false);
  });

  it("should_title_timeline_bars_with_the_record_name_when_ids_are_opaque", async () => {
    await renderShell("/trips", {
      admin: fleetAdmin({ trips: [untitledTrip()], routes: [ROUTE], vehicles: [VEHICLE] }),
      views: { trips: "timeline" },
      viewport: WIDE,
    });
    const bar = () => document.querySelector('[data-slot="timeline-bar"]');
    await expect.poll(() => bar()?.getAttribute("aria-label") ?? "").toContain(TRIP_TITLE);

    expect(rawIdShown()).toBe(false);
  });

  it("should_title_board_cards_with_the_record_name_when_ids_are_opaque", async () => {
    await renderShell("/trips?view=board", {
      admin: fleetAdmin({ trips: [untitledTrip()], routes: [ROUTE], vehicles: [VEHICLE] }),
      boards: { trips: "status" },
      views: {},
      viewport: WIDE,
    });
    const title = () => document.querySelector('[data-slot="board-title"]');
    await expect.poll(() => title()?.textContent ?? "").toBe(TRIP_TITLE);

    expect(rawIdShown()).toBe(false);
  });
});
