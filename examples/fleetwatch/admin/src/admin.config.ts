import { createQuery, defineConfig } from "@admigo/core";
import type { AggregateRequest } from "@admigo/core";

const PER_PAGE = 50;
const page = { kind: "cursor", first: PER_PAGE } as const;
const readOnly = { create: false, update: false, delete: false } as const;
const euros = { type: "money", money: { scale: "decimal", currency: "EUR" } } as const;

type Metric = AggregateRequest["metric"];
type Group = NonNullable<AggregateRequest["groupBy"]>;

interface AggregateSpec {
  readonly metric: Metric;
  readonly groupBy?: Group;
}

interface GraphqlBinding {
  readonly enums?: Readonly<Record<string, string>>;
  readonly aggregates?: readonly AggregateSpec[];
}

const BUCKETS = ["day", "week", "month"] as const;
const count: Metric = { fn: "count" };
const sum = (field: string): Metric => ({ fn: "sum", field });
const avg = (field: string): Metric => ({ fn: "avg", field });
const by = (...fields: readonly string[]): Group[] => fields.map((field) => ({ field }));
const over = (field: string): Group[] => BUCKETS.map((bucket) => ({ field, bucket }));

function aggregates(
  metrics: readonly Metric[],
  groups: readonly Group[],
): readonly AggregateSpec[] {
  return metrics.flatMap((metric) => [
    { metric },
    ...groups.map((groupBy) => ({ metric, groupBy })),
  ]);
}

export const graphqlBindings: Readonly<Record<string, GraphqlBinding>> = {
  regions: { enums: { kind: "RegionKind" } },
  vehicles: {
    enums: { status: "VehicleStatus" },
    aggregates: [
      ...aggregates([count], by("status", "type", "depotId")),
      ...aggregates([sum("capacity"), sum("odometer")], by("status", "type", "depotId")),
      ...aggregates([avg("capacity"), avg("odometer")], []),
    ],
  },
  trips: {
    enums: { status: "TripStatus" },
    aggregates: aggregates(
      [count],
      [
        ...by("status", "vehicleId", "driverId", "routeId"),
        ...over("scheduledStart"),
        ...over("actualEnd"),
      ],
    ),
  },
  incidents: {
    enums: { severity: "Severity" },
    aggregates: aggregates([count], [...by("severity", "type", "tripId"), ...over("occurredAt")]),
  },
  maintenanceEvents: {
    aggregates: [
      ...aggregates(
        [count, sum("cost")],
        [...by("type", "vehicleId"), ...over("scheduledAt"), ...over("completedAt")],
      ),
      ...aggregates([avg("cost")], []),
    ],
  },
  shipments: {
    aggregates: [
      ...aggregates(
        [count],
        [...by("tripId", "customer"), ...over("slaDeadline"), ...over("deliveredAt")],
      ),
      ...aggregates([sum("weight"), sum("volume")], [...by("customer"), ...over("slaDeadline")]),
    ],
  },
};

const tripColumns = [
  "reference",
  "status",
  "routeId",
  "vehicleId",
  "driverId",
  "scheduledStart",
  "scheduledEnd",
];
const vehicleColumns = ["plate", "type", "status", "depotId", "capacity", "odometer"];
const incidentColumns = ["severity", "type", "tripId", "occurredAt", "notes"];
type StepGraph = Readonly<Record<string, Readonly<Record<string, string>>>>;

function lifecycle(graph: StepGraph) {
  return {
    transitions: Object.fromEntries(
      Object.entries(graph).map(([from, steps]) => [from, Object.keys(steps)]),
    ),
    steps: graph,
  };
}

const tripSteps = lifecycle({
  PLANNED: { DISPATCHED: "Dispatch", CANCELLED: "Cancel" },
  DISPATCHED: { IN_TRANSIT: "Start trip", DELAYED: "Mark delayed", CANCELLED: "Cancel" },
  IN_TRANSIT: { DELIVERED: "Complete", DELAYED: "Mark delayed", CANCELLED: "Cancel" },
  DELAYED: { IN_TRANSIT: "Resume trip", DELIVERED: "Complete", CANCELLED: "Cancel" },
  DELIVERED: {},
  CANCELLED: {},
});
const active = {
  field: "status",
  op: "in",
  value: ["DISPATCHED", "IN_TRANSIT", "DELAYED"],
} as const;

export const overrides = defineConfig({
  order: [
    "trips",
    "shipments",
    "stops",
    "incidents",
    "vehicles",
    "drivers",
    "maintenanceEvents",
    "telemetryPoints",
    "routes",
    "depots",
    "regions",
  ],
  resources: {
    trips: {
      globalSearch: { title: "reference" },
      writes: {
        transitions: [
          { field: "status", operation: "transitionTrip", input: { id: "id", value: "status" } },
        ],
      },
      fields: {
        reference: { label: "Reference" },
        status: {
          enumLabels: {
            PLANNED: "Planned",
            DISPATCHED: "Dispatched",
            IN_TRANSIT: "In transit",
            DELIVERED: "Delivered",
            DELAYED: "Delayed",
            CANCELLED: "Canceled",
          },
          lifecycle: tripSteps,
        },
        routeId: { label: "Route" },
        vehicleId: { label: "Vehicle" },
        driverId: { label: "Driver" },
        scheduledStart: { label: "Scheduled start" },
        scheduledEnd: { label: "Scheduled end" },
        actualStart: { label: "Started" },
        actualEnd: { label: "Finished" },
      },
      views: [
        {
          id: "all",
          resource: "trips",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: tripColumns,
          query: createQuery({ sort: [{ field: "scheduledStart", dir: "desc" }], page }),
        },
        {
          id: "active",
          resource: "trips",
          name: "Active",
          scope: "global",
          columns: tripColumns,
          query: createQuery({
            filters: [active],
            sort: [{ field: "scheduledStart", dir: "asc" }],
            page,
          }),
        },
        {
          id: "delayed",
          resource: "trips",
          name: "Delayed",
          scope: "global",
          columns: tripColumns,
          query: createQuery({
            filters: [{ field: "status", op: "eq", value: "DELAYED" }],
            sort: [{ field: "scheduledStart", dir: "asc" }],
            page,
          }),
        },
      ],
    },
    vehicles: {
      globalSearch: { title: "plate" },
      fields: {
        depotId: { label: "Depot" },
        type: {
          type: "enum",
          enumValues: ["van", "rigid", "articulated"],
          enumLabels: { van: "Van", rigid: "Rigid truck", articulated: "Articulated truck" },
        },
        capacity: { label: "Capacity (kg)" },
        odometer: { label: "Odometer (km)" },
        status: {
          enumLabels: {
            AVAILABLE: "Available",
            ON_ROUTE: "On route",
            MAINTENANCE: "In maintenance",
            OFFLINE: "Offline",
          },
        },
      },
      views: [
        {
          id: "all",
          resource: "vehicles",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: vehicleColumns,
          query: createQuery({ sort: [{ field: "plate", dir: "asc" }], page }),
        },
      ],
    },
    drivers: {
      globalSearch: { title: "name" },
      fields: {
        depotId: { label: "Depot" },
        subject: {
          label: "Account ID",
          description:
            "The driver's user ID in the sign-in service. Signed in, drivers see only their own trips.",
        },
        licenseClasses: { label: "License classes" },
        certifications: {
          items: {
            name: "certification",
            label: "Certification",
            nullable: false,
            required: true,
            readOnly: false,
            type: "object",
            fields: [
              {
                name: "name",
                label: "Certification",
                nullable: false,
                required: true,
                readOnly: false,
                type: "string",
              },
              {
                name: "expiresAt",
                label: "Expires",
                nullable: false,
                required: true,
                readOnly: false,
                type: "date",
              },
            ],
          },
        },
      },
      views: [
        {
          id: "all",
          resource: "drivers",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["name", "depotId", "phones", "licenseClasses", "certifications"],
          query: createQuery({ sort: [{ field: "name", dir: "asc" }], page }),
        },
      ],
    },
    incidents: {
      fields: {
        tripId: { label: "Trip" },
        occurredAt: { label: "Occurred" },
        type: {
          type: "enum",
          enumValues: ["traffic", "breakdown", "delay", "weather", "accident"],
          enumLabels: {
            traffic: "Traffic",
            breakdown: "Breakdown",
            delay: "Delay",
            weather: "Weather",
            accident: "Accident",
          },
        },
        severity: {
          enumLabels: { LOW: "Low", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" },
        },
      },
      views: [
        {
          id: "all",
          resource: "incidents",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: incidentColumns,
          query: createQuery({ sort: [{ field: "occurredAt", dir: "desc" }], page }),
        },
        {
          id: "serious",
          resource: "incidents",
          name: "Serious",
          scope: "global",
          columns: incidentColumns,
          query: createQuery({
            filters: [{ field: "severity", op: "in", value: ["HIGH", "CRITICAL"] }],
            sort: [{ field: "occurredAt", dir: "desc" }],
            page,
          }),
        },
      ],
    },
    maintenanceEvents: {
      label: "Maintenance",
      fields: {
        vehicleId: { label: "Vehicle" },
        type: {
          type: "enum",
          enumValues: ["inspection", "oil_change", "tires", "brakes", "repair", "tachograph"],
          enumLabels: {
            inspection: "Inspection",
            oil_change: "Oil change",
            tires: "Tires",
            brakes: "Brakes",
            repair: "Repair",
            tachograph: "Tachograph calibration",
          },
        },
        scheduledAt: { label: "Scheduled" },
        completedAt: { label: "Completed" },
        cost: { ...euros, label: "Cost" },
      },
      views: [
        {
          id: "all",
          resource: "maintenanceEvents",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["type", "vehicleId", "scheduledAt", "completedAt", "cost"],
          query: createQuery({ sort: [{ field: "scheduledAt", dir: "desc" }], page }),
        },
      ],
    },
    shipments: {
      globalSearch: { title: "customer" },
      fields: {
        tripId: { label: "Trip" },
        weight: { label: "Weight (kg)" },
        volume: { label: "Volume (m³)" },
        slaDeadline: { label: "SLA deadline" },
        deliveredAt: { label: "Delivered" },
      },
    },
    stops: {
      fields: { tripId: { label: "Trip" }, eta: { label: "ETA" }, arrivedAt: { label: "Arrived" } },
    },
    telemetryPoints: {
      label: "Telemetry",
      operations: readOnly,
      fields: {
        vehicleId: { label: "Vehicle" },
        ts: { label: "Recorded" },
        speed: { label: "Speed (km/h)" },
        fuel: { label: "Fuel (l)" },
      },
      views: [
        {
          id: "all",
          resource: "telemetryPoints",
          name: "All",
          scope: "global",
          isDefault: true,
          query: createQuery({ sort: [{ field: "ts", dir: "desc" }], page }),
        },
      ],
    },
    routes: {
      globalSearch: { title: "name" },
      fields: {
        originDepotId: { label: "Origin" },
        destinationDepotId: { label: "Destination" },
        distanceKm: { label: "Distance (km)" },
      },
    },
    depots: {
      globalSearch: { title: "name" },
      fields: { regionId: { label: "Region" } },
    },
    regions: {
      globalSearch: { title: "name" },
      fields: {
        parentId: { label: "Parent region" },
        kind: { enumLabels: { COUNTRY: "Country", REGION: "Region", DEPOT: "Depot area" } },
      },
    },
  },
});
