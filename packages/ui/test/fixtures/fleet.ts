import type { FieldDef, ResourceDef } from "@admigo/core";

type Relation = NonNullable<ResourceDef["relations"]>[number];

const OPERATIONS = { list: true, get: true, create: true, update: true, delete: true } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

function belongsTo(name: string, resource: string): FieldDef {
  return field(name, "relation", { relation: { kind: "belongsTo", resource } });
}

function resource(
  name: string,
  fields: readonly FieldDef[],
  relations: readonly Relation[] = [],
): ResourceDef {
  return {
    name,
    label: name,
    path: name,
    idField: "id",
    fields: [field("id", "string", { readOnly: true }), ...fields],
    relations,
    operations: OPERATIONS,
  };
}

export const TRIP_STATUSES = [
  "PLANNED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "DELAYED",
  "CANCELLED",
] as const;

export const trips = resource(
  "trips",
  [
    field("reference", "string"),
    belongsTo("routeId", "routes"),
    belongsTo("vehicleId", "vehicles"),
    belongsTo("driverId", "drivers"),
    field("status", "enum", { enumValues: [...TRIP_STATUSES] }),
    field("scheduledStart", "datetime"),
    field("scheduledEnd", "datetime"),
    field("actualStart", "datetime", { nullable: true, required: false }),
    field("actualEnd", "datetime", { nullable: true, required: false }),
  ],
  [{ name: "stops", label: "Stops", resource: "stops", foreignKey: "tripId", kind: "hasMany" }],
);

export const stops = resource("stops", [
  belongsTo("tripId", "trips"),
  field("sequence", "integer"),
  field("name", "string"),
  field("latitude", "number"),
  field("longitude", "number"),
  field("eta", "datetime"),
  field("arrivedAt", "datetime", { nullable: true, required: false }),
]);

export const incidents = resource("incidents", [
  belongsTo("tripId", "trips"),
  field("type", "string"),
  field("severity", "enum", { enumValues: ["LOW", "MEDIUM", "HIGH", "CRITICAL"] }),
  field("notes", "string"),
  field("occurredAt", "datetime"),
]);

export const vehicles = resource(
  "vehicles",
  [
    field("plate", "string"),
    field("latitude", "number"),
    field("longitude", "number"),
    field("odometer", "number"),
  ],
  [
    {
      name: "telemetry",
      label: "Telemetry",
      resource: "telemetryPoints",
      foreignKey: "vehicleId",
      kind: "hasMany",
    },
  ],
);

export const telemetryPoints = resource("telemetryPoints", [
  belongsTo("vehicleId", "vehicles"),
  field("ts", "datetime"),
  field("latitude", "number"),
  field("longitude", "number"),
  field("speed", "number"),
  field("fuel", "number"),
]);

export const maintenanceEvents = resource("maintenanceEvents", [
  belongsTo("vehicleId", "vehicles"),
  field("type", "enum", { enumValues: ["inspection", "oil_change", "tires"] }),
  field("notes", "string"),
  field("scheduledAt", "datetime"),
  field("completedAt", "datetime", { nullable: true, required: false }),
  field("cost", "number"),
]);

export const routes = resource("routes", [field("name", "string")]);
export const drivers = resource("drivers", [
  field("name", "string"),
  field("licenseClasses", "list", {
    nullable: true,
    required: false,
    items: field("licenseClass", "string"),
  }),
]);

export const FLEET: readonly ResourceDef[] = [
  trips,
  stops,
  incidents,
  vehicles,
  telemetryPoints,
  maintenanceEvents,
  routes,
  drivers,
];

export function findFleet(name: string): ResourceDef | undefined {
  return FLEET.find((def) => def.name === name);
}
