import type { ConfigOverrides } from "@admigo/core";

export const policy = {
  resources: {
    depots: { hiddenFields: [] },
    drivers: { hiddenFields: [] },
    incidents: { hiddenFields: [] },
    maintenanceEvents: { hiddenFields: [] },
    regions: { hiddenFields: [] },
    routes: { hiddenFields: [] },
    shipments: { hiddenFields: [] },
    stops: { hiddenFields: [] },
    telemetryPoints: { hiddenFields: [] },
    trips: { hiddenFields: [] },
    vehicles: { hiddenFields: [] },
  },
  operations: {},
} satisfies ConfigOverrides;
