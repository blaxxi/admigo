import { createQuery } from "@admigo/core";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WIDE = { width: 1440, height: 900 } as const;
const PAGE = { kind: "cursor", first: 50 } as const;
const CURSOR = { cursor: true, total: true } as const;

function at(offset: number): string {
  return new Date(Date.now() + offset).toISOString();
}

function trip(reference: string, status: string, start: number, hours: number) {
  return {
    id: reference,
    reference,
    routeId: "r1",
    vehicleId: "v1",
    driverId: "d1",
    status,
    scheduledStart: at(start),
    scheduledEnd: at(start + hours * HOUR_MS),
  };
}

const TRIPS = [
  trip("TR-FAR", "PLANNED", 40 * DAY_MS, 6),
  trip("TR-OLD", "DELIVERED", -10 * DAY_MS, 6),
  trip("TR-NOW", "IN_TRANSIT", -2 * HOUR_MS, 4),
  trip("TR-SOON", "PLANNED", DAY_MS, 6),
  trip("TR-LAST", "DELIVERED", -DAY_MS, 6),
];

const LATEST_FIRST = {
  resources: {
    trips: {
      views: [
        {
          id: "all",
          resource: "trips",
          name: "All",
          scope: "global" as const,
          isDefault: true,
          query: createQuery({ sort: [{ field: "scheduledStart", dir: "desc" }], page: PAGE }),
        },
      ],
    },
  },
};

function tables() {
  return {
    trips: TRIPS,
    routes: [{ id: "r1", name: "Lyon to Paris" }],
    vehicles: [{ id: "v1", plate: "FW-0001", latitude: 0, longitude: 0, odometer: 1 }],
    drivers: [{ id: "d1", name: "Aicha Benali" }],
  };
}

function references(scope: ParentNode = document): readonly string[] {
  return [...scope.querySelectorAll<HTMLElement>('tr[data-slot="row"], [data-slot="board-card"]')]
    .map((row) => /TR-(FAR|OLD|NOW|SOON|LAST)/.exec(row.textContent ?? "")?.[0] ?? "")
    .filter((reference) => reference !== "");
}

afterEach(() => cleanup());

describe("scheduled lists open around now", () => {
  it("should_list_running_and_upcoming_trips_soonest_first_then_past_ones_latest_first", async () => {
    await renderShell("/trips?view=table", {
      admin: fleetAdmin(tables(), LATEST_FIRST, CURSOR),
      views: {},
      viewport: WIDE,
    });

    await expect
      .poll(() => references())
      .toEqual(["TR-NOW", "TR-SOON", "TR-FAR", "TR-LAST", "TR-OLD"]);
  });

  it("should_page_numbered_lists_around_now_as_well", async () => {
    await renderShell("/trips?view=table", {
      admin: fleetAdmin(tables(), LATEST_FIRST),
      views: {},
      viewport: WIDE,
    });

    await expect
      .poll(() => references())
      .toEqual(["TR-NOW", "TR-SOON", "TR-FAR", "TR-LAST", "TR-OLD"]);
  });

  it("should_order_a_board_column_of_future_work_soonest_first", async () => {
    await renderShell("/trips?view=board", {
      admin: fleetAdmin(tables(), LATEST_FIRST, CURSOR),
      boards: { trips: "status" },
      views: {},
      viewport: WIDE,
    });
    const column = (status: string) =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="board-column"]')].find(
        (element) => element.querySelector("h2")?.textContent?.includes(status) === true,
      );

    await expect
      .poll(() => references(column("Planned") ?? document))
      .toEqual(["TR-SOON", "TR-FAR"]);
    expect(references(column("Delivered") ?? document)).toEqual(["TR-LAST", "TR-OLD"]);
  });
});
