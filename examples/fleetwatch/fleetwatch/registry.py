from typing import Any

from fleetwatch import models, types

MODELS: dict[str, type[models.Base]] = {
    "Region": models.Region,
    "Depot": models.Depot,
    "Vehicle": models.Vehicle,
    "Driver": models.Driver,
    "Route": models.Route,
    "Trip": models.Trip,
    "Stop": models.Stop,
    "Shipment": models.Shipment,
    "TelemetryPoint": models.TelemetryPoint,
    "Incident": models.Incident,
    "MaintenanceEvent": models.MaintenanceEvent,
}

TYPES: dict[str, Any] = {
    "Region": types.Region,
    "Depot": types.Depot,
    "Vehicle": types.Vehicle,
    "Driver": types.Driver,
    "Route": types.Route,
    "Trip": types.Trip,
    "Stop": types.Stop,
    "Shipment": types.Shipment,
    "TelemetryPoint": types.TelemetryPoint,
    "Incident": types.Incident,
    "MaintenanceEvent": types.MaintenanceEvent,
}

REFERENCES: dict[str, dict[str, str]] = {
    "Region": {"parent_id": "Region"},
    "Depot": {"region_id": "Region"},
    "Vehicle": {"depot_id": "Depot"},
    "Driver": {"depot_id": "Depot"},
    "Route": {"origin_depot_id": "Depot", "destination_depot_id": "Depot"},
    "Trip": {"route_id": "Route", "vehicle_id": "Vehicle", "driver_id": "Driver"},
    "Stop": {"trip_id": "Trip"},
    "Shipment": {"trip_id": "Trip"},
    "TelemetryPoint": {"vehicle_id": "Vehicle"},
    "Incident": {"trip_id": "Trip"},
    "MaintenanceEvent": {"vehicle_id": "Vehicle"},
}


def to_node(row: models.Base) -> types.Node:
    result: types.Node = TYPES[type(row).__name__].from_row(row)
    return result
