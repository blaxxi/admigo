from __future__ import annotations

from datetime import datetime

import strawberry

from fleetwatch import models
from fleetwatch.context import Info
from fleetwatch.enums import (
    Direction,
    RegionKind,
    Severity,
    TripStatus,
    VehicleStatus,
)
from fleetwatch.extensions import database_field
from fleetwatch.ids import global_id
from fleetwatch.inputs import (
    IDFilter,
    StopFilter,
    StopOrder,
    StopOrderField,
    TelemetryPointFilter,
    TelemetryPointOrder,
    TelemetryPointOrderField,
)
from fleetwatch.pagination import Connection


@strawberry.type
class Certification:
    name: str
    expires_at: str


@strawberry.interface
class Node:
    id: strawberry.ID


@strawberry.type
class Region(Node):
    name: str
    kind: RegionKind
    parent_id: strawberry.ID | None

    @classmethod
    def from_row(cls, row: models.Region) -> Region:
        return cls(
            id=global_id("Region", row.id),
            name=row.name,
            kind=RegionKind(row.kind),
            parent_id=global_id("Region", row.parent_id)
            if row.parent_id is not None
            else None,
        )


@strawberry.type
class Depot(Node):
    name: str
    region_id: strawberry.ID
    latitude: float
    longitude: float

    @classmethod
    def from_row(cls, row: models.Depot) -> Depot:
        return cls(
            id=global_id("Depot", row.id),
            name=row.name,
            region_id=global_id("Region", row.region_id),
            latitude=row.latitude,
            longitude=row.longitude,
        )


@strawberry.type
class Vehicle(Node):
    depot_id: strawberry.ID
    type: str
    plate: str
    capacity: float
    status: VehicleStatus
    latitude: float
    longitude: float
    odometer: float

    @database_field
    async def telemetry(
        self,
        info: Info,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[TelemetryPoint]:
        from fleetwatch.queries import connection

        return await connection(
            info.context,
            models.TelemetryPoint,
            TelemetryPointFilter(vehicle_id=IDFilter(eq=self.id)),
            TelemetryPointOrder(
                field=TelemetryPointOrderField.TS, direction=Direction.DESC
            ),
            first,
            after,
            last,
            before,
        )

    @classmethod
    def from_row(cls, row: models.Vehicle) -> Vehicle:
        return cls(
            id=global_id("Vehicle", row.id),
            depot_id=global_id("Depot", row.depot_id),
            type=row.type,
            plate=row.plate,
            capacity=row.capacity,
            status=VehicleStatus(row.status),
            latitude=row.latitude,
            longitude=row.longitude,
            odometer=row.odometer,
        )


@strawberry.type
class Driver(Node):
    name: str
    subject: str
    depot_id: strawberry.ID
    license_classes: list[str]
    phones: list[str]
    certifications: list[Certification]

    @classmethod
    def from_row(cls, row: models.Driver) -> Driver:
        return cls(
            id=global_id("Driver", row.id),
            name=row.name,
            subject=row.subject,
            depot_id=global_id("Depot", row.depot_id),
            license_classes=row.license_classes,
            phones=row.phones,
            certifications=[
                Certification(name=c["name"], expires_at=c["expires_at"])
                for c in row.certifications
            ],
        )


@strawberry.type
class Route(Node):
    name: str
    origin_depot_id: strawberry.ID
    destination_depot_id: strawberry.ID
    distance_km: float

    @classmethod
    def from_row(cls, row: models.Route) -> Route:
        return cls(
            id=global_id("Route", row.id),
            name=row.name,
            origin_depot_id=global_id("Depot", row.origin_depot_id),
            destination_depot_id=global_id("Depot", row.destination_depot_id),
            distance_km=row.distance_km,
        )


@strawberry.type
class Trip(Node):
    reference: str
    route_id: strawberry.ID
    vehicle_id: strawberry.ID
    driver_id: strawberry.ID
    status: TripStatus
    scheduled_start: datetime
    scheduled_end: datetime
    actual_start: datetime | None
    actual_end: datetime | None

    @database_field
    async def stops(
        self,
        info: Info,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[Stop]:
        from fleetwatch.queries import connection

        return await connection(
            info.context,
            models.Stop,
            StopFilter(trip_id=IDFilter(eq=self.id)),
            StopOrder(field=StopOrderField.SEQUENCE),
            first,
            after,
            last,
            before,
        )

    @classmethod
    def from_row(cls, row: models.Trip) -> Trip:
        return cls(
            id=global_id("Trip", row.id),
            reference=f"TR-{row.id:05d}",
            route_id=global_id("Route", row.route_id),
            vehicle_id=global_id("Vehicle", row.vehicle_id),
            driver_id=global_id("Driver", row.driver_id),
            status=TripStatus(row.status),
            scheduled_start=row.scheduled_start,
            scheduled_end=row.scheduled_end,
            actual_start=row.actual_start,
            actual_end=row.actual_end,
        )


@strawberry.type
class Stop(Node):
    trip_id: strawberry.ID
    sequence: int
    name: str
    latitude: float
    longitude: float
    eta: datetime
    arrived_at: datetime | None

    @classmethod
    def from_row(cls, row: models.Stop) -> Stop:
        return cls(
            id=global_id("Stop", row.id),
            trip_id=global_id("Trip", row.trip_id),
            sequence=row.sequence,
            name=row.name,
            latitude=row.latitude,
            longitude=row.longitude,
            eta=row.eta,
            arrived_at=row.arrived_at,
        )


@strawberry.type
class Shipment(Node):
    trip_id: strawberry.ID
    weight: float
    volume: float
    customer: str
    sla_deadline: datetime
    delivered_at: datetime | None

    @classmethod
    def from_row(cls, row: models.Shipment) -> Shipment:
        return cls(
            id=global_id("Shipment", row.id),
            trip_id=global_id("Trip", row.trip_id),
            weight=row.weight,
            volume=row.volume,
            customer=row.customer,
            sla_deadline=row.sla_deadline,
            delivered_at=row.delivered_at,
        )


@strawberry.type
class TelemetryPoint(Node):
    vehicle_id: strawberry.ID
    ts: datetime
    latitude: float
    longitude: float
    speed: float
    fuel: float

    @classmethod
    def from_row(cls, row: models.TelemetryPoint) -> TelemetryPoint:
        return cls(
            id=global_id("TelemetryPoint", row.id),
            vehicle_id=global_id("Vehicle", row.vehicle_id),
            ts=row.ts,
            latitude=row.latitude,
            longitude=row.longitude,
            speed=row.speed,
            fuel=row.fuel,
        )


@strawberry.type
class Incident(Node):
    trip_id: strawberry.ID
    type: str
    severity: Severity
    notes: str
    occurred_at: datetime

    @classmethod
    def from_row(cls, row: models.Incident) -> Incident:
        return cls(
            id=global_id("Incident", row.id),
            trip_id=global_id("Trip", row.trip_id),
            type=row.type,
            severity=Severity(row.severity),
            notes=row.notes,
            occurred_at=row.occurred_at,
        )


@strawberry.type
class MaintenanceEvent(Node):
    vehicle_id: strawberry.ID
    type: str
    notes: str
    scheduled_at: datetime
    completed_at: datetime | None
    cost: float

    @classmethod
    def from_row(cls, row: models.MaintenanceEvent) -> MaintenanceEvent:
        return cls(
            id=global_id("MaintenanceEvent", row.id),
            vehicle_id=global_id("Vehicle", row.vehicle_id),
            type=row.type,
            notes=row.notes,
            scheduled_at=row.scheduled_at,
            completed_at=row.completed_at,
            cost=row.cost,
        )
