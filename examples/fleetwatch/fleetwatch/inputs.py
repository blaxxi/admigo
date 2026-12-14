from datetime import datetime
from enum import Enum

import strawberry

from fleetwatch.enums import Direction, RegionKind, Severity, TripStatus, VehicleStatus


@strawberry.input
class CertificationInput:
    name: str
    expires_at: str


@strawberry.input
class StringFilter:
    eq: str | None = None
    in_: list[str] | None = strawberry.field(name="in", default=None)
    contains: str | None = None


@strawberry.input
class IntFilter:
    eq: int | None = None
    in_: list[int] | None = strawberry.field(name="in", default=None)
    gte: int | None = None
    lte: int | None = None


@strawberry.input
class FloatFilter:
    eq: float | None = None
    in_: list[float] | None = strawberry.field(name="in", default=None)
    gte: float | None = None
    lte: float | None = None


@strawberry.input
class DateTimeFilter:
    eq: datetime | None = None
    in_: list[datetime] | None = strawberry.field(name="in", default=None)
    gte: datetime | None = None
    lte: datetime | None = None


@strawberry.input
class IDFilter:
    eq: strawberry.ID | None = None
    in_: list[strawberry.ID] | None = strawberry.field(name="in", default=None)


@strawberry.input
class BoundingBox:
    west: float
    south: float
    east: float
    north: float


@strawberry.input
class RegionCreateInput:
    name: str
    kind: RegionKind
    parent_id: strawberry.ID | None = None


@strawberry.input
class RegionUpdateInput:
    name: str | None = strawberry.UNSET
    kind: RegionKind | None = strawberry.UNSET
    parent_id: strawberry.ID | None = strawberry.UNSET


@strawberry.input
class RegionFilter:
    id: IDFilter | None = None
    name: StringFilter | None = None
    kind: StringFilter | None = None
    parent_id: IDFilter | None = None


@strawberry.enum
class RegionOrderField(Enum):
    ID = "id"
    NAME = "name"
    KIND = "kind"


@strawberry.input
class RegionOrder:
    field: RegionOrderField = RegionOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class DepotCreateInput:
    name: str
    region_id: strawberry.ID
    latitude: float
    longitude: float


@strawberry.input
class DepotUpdateInput:
    name: str | None = strawberry.UNSET
    region_id: strawberry.ID | None = strawberry.UNSET
    latitude: float | None = strawberry.UNSET
    longitude: float | None = strawberry.UNSET


@strawberry.input
class DepotFilter:
    id: IDFilter | None = None
    name: StringFilter | None = None
    region_id: IDFilter | None = None
    latitude: FloatFilter | None = None
    longitude: FloatFilter | None = None
    bbox: BoundingBox | None = None


@strawberry.enum
class DepotOrderField(Enum):
    ID = "id"
    NAME = "name"
    REGION_ID = "region_id"
    LATITUDE = "latitude"
    LONGITUDE = "longitude"


@strawberry.input
class DepotOrder:
    field: DepotOrderField = DepotOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class VehicleCreateInput:
    depot_id: strawberry.ID
    type: str
    plate: str
    capacity: float
    status: VehicleStatus
    latitude: float
    longitude: float
    odometer: float


@strawberry.input
class VehicleUpdateInput:
    depot_id: strawberry.ID | None = strawberry.UNSET
    type: str | None = strawberry.UNSET
    plate: str | None = strawberry.UNSET
    capacity: float | None = strawberry.UNSET
    status: VehicleStatus | None = strawberry.UNSET
    latitude: float | None = strawberry.UNSET
    longitude: float | None = strawberry.UNSET
    odometer: float | None = strawberry.UNSET


@strawberry.input
class VehicleFilter:
    id: IDFilter | None = None
    depot_id: IDFilter | None = None
    type: StringFilter | None = None
    plate: StringFilter | None = None
    capacity: FloatFilter | None = None
    status: StringFilter | None = None
    latitude: FloatFilter | None = None
    longitude: FloatFilter | None = None
    odometer: FloatFilter | None = None
    bbox: BoundingBox | None = None


@strawberry.enum
class VehicleOrderField(Enum):
    ID = "id"
    DEPOT_ID = "depot_id"
    TYPE = "type"
    PLATE = "plate"
    CAPACITY = "capacity"
    STATUS = "status"
    LATITUDE = "latitude"
    LONGITUDE = "longitude"
    ODOMETER = "odometer"


@strawberry.input
class VehicleOrder:
    field: VehicleOrderField = VehicleOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class DriverCreateInput:
    name: str
    subject: str
    depot_id: strawberry.ID
    license_classes: list[str]
    phones: list[str]
    certifications: list[CertificationInput]


@strawberry.input
class DriverUpdateInput:
    name: str | None = strawberry.UNSET
    subject: str | None = strawberry.UNSET
    depot_id: strawberry.ID | None = strawberry.UNSET
    license_classes: list[str] | None = strawberry.UNSET
    phones: list[str] | None = strawberry.UNSET
    certifications: list[CertificationInput] | None = strawberry.UNSET


@strawberry.input
class DriverFilter:
    id: IDFilter | None = None
    name: StringFilter | None = None
    subject: StringFilter | None = None
    depot_id: IDFilter | None = None


@strawberry.enum
class DriverOrderField(Enum):
    ID = "id"
    NAME = "name"
    SUBJECT = "subject"
    DEPOT_ID = "depot_id"


@strawberry.input
class DriverOrder:
    field: DriverOrderField = DriverOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class RouteCreateInput:
    name: str
    origin_depot_id: strawberry.ID
    destination_depot_id: strawberry.ID
    distance_km: float


@strawberry.input
class RouteUpdateInput:
    name: str | None = strawberry.UNSET
    origin_depot_id: strawberry.ID | None = strawberry.UNSET
    destination_depot_id: strawberry.ID | None = strawberry.UNSET
    distance_km: float | None = strawberry.UNSET


@strawberry.input
class RouteFilter:
    id: IDFilter | None = None
    name: StringFilter | None = None
    origin_depot_id: IDFilter | None = None
    destination_depot_id: IDFilter | None = None
    distance_km: FloatFilter | None = None


@strawberry.enum
class RouteOrderField(Enum):
    ID = "id"
    NAME = "name"
    ORIGIN_DEPOT_ID = "origin_depot_id"
    DESTINATION_DEPOT_ID = "destination_depot_id"
    DISTANCE_KM = "distance_km"


@strawberry.input
class RouteOrder:
    field: RouteOrderField = RouteOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class TripCreateInput:
    route_id: strawberry.ID
    vehicle_id: strawberry.ID
    driver_id: strawberry.ID
    status: TripStatus
    scheduled_start: datetime
    scheduled_end: datetime
    actual_start: datetime | None = None
    actual_end: datetime | None = None


@strawberry.input
class TripUpdateInput:
    route_id: strawberry.ID | None = strawberry.UNSET
    vehicle_id: strawberry.ID | None = strawberry.UNSET
    driver_id: strawberry.ID | None = strawberry.UNSET
    scheduled_start: datetime | None = strawberry.UNSET
    scheduled_end: datetime | None = strawberry.UNSET
    actual_start: datetime | None = strawberry.UNSET
    actual_end: datetime | None = strawberry.UNSET


@strawberry.input
class TripFilter:
    id: IDFilter | None = None
    reference: StringFilter | None = None
    route_id: IDFilter | None = None
    vehicle_id: IDFilter | None = None
    driver_id: IDFilter | None = None
    status: StringFilter | None = None
    scheduled_start: DateTimeFilter | None = None
    scheduled_end: DateTimeFilter | None = None
    actual_start: DateTimeFilter | None = None
    actual_end: DateTimeFilter | None = None


@strawberry.enum
class TripOrderField(Enum):
    ID = "id"
    ROUTE_ID = "route_id"
    VEHICLE_ID = "vehicle_id"
    DRIVER_ID = "driver_id"
    STATUS = "status"
    SCHEDULED_START = "scheduled_start"
    SCHEDULED_END = "scheduled_end"


@strawberry.input
class TripOrder:
    field: TripOrderField = TripOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class StopCreateInput:
    trip_id: strawberry.ID
    sequence: int
    name: str
    latitude: float
    longitude: float
    eta: datetime
    arrived_at: datetime | None = None


@strawberry.input
class StopUpdateInput:
    trip_id: strawberry.ID | None = strawberry.UNSET
    sequence: int | None = strawberry.UNSET
    name: str | None = strawberry.UNSET
    latitude: float | None = strawberry.UNSET
    longitude: float | None = strawberry.UNSET
    eta: datetime | None = strawberry.UNSET
    arrived_at: datetime | None = strawberry.UNSET


@strawberry.input
class StopFilter:
    id: IDFilter | None = None
    trip_id: IDFilter | None = None
    sequence: IntFilter | None = None
    name: StringFilter | None = None
    latitude: FloatFilter | None = None
    longitude: FloatFilter | None = None
    eta: DateTimeFilter | None = None
    arrived_at: DateTimeFilter | None = None
    bbox: BoundingBox | None = None


@strawberry.enum
class StopOrderField(Enum):
    ID = "id"
    TRIP_ID = "trip_id"
    SEQUENCE = "sequence"
    NAME = "name"
    LATITUDE = "latitude"
    LONGITUDE = "longitude"
    ETA = "eta"


@strawberry.input
class StopOrder:
    field: StopOrderField = StopOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class ShipmentCreateInput:
    trip_id: strawberry.ID
    weight: float
    volume: float
    customer: str
    sla_deadline: datetime
    delivered_at: datetime | None = None


@strawberry.input
class ShipmentUpdateInput:
    trip_id: strawberry.ID | None = strawberry.UNSET
    weight: float | None = strawberry.UNSET
    volume: float | None = strawberry.UNSET
    customer: str | None = strawberry.UNSET
    sla_deadline: datetime | None = strawberry.UNSET
    delivered_at: datetime | None = strawberry.UNSET


@strawberry.input
class ShipmentFilter:
    id: IDFilter | None = None
    trip_id: IDFilter | None = None
    weight: FloatFilter | None = None
    volume: FloatFilter | None = None
    customer: StringFilter | None = None
    sla_deadline: DateTimeFilter | None = None
    delivered_at: DateTimeFilter | None = None


@strawberry.enum
class ShipmentOrderField(Enum):
    ID = "id"
    TRIP_ID = "trip_id"
    WEIGHT = "weight"
    VOLUME = "volume"
    CUSTOMER = "customer"
    SLA_DEADLINE = "sla_deadline"


@strawberry.input
class ShipmentOrder:
    field: ShipmentOrderField = ShipmentOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class TelemetryPointCreateInput:
    vehicle_id: strawberry.ID
    ts: datetime
    latitude: float
    longitude: float
    speed: float
    fuel: float


@strawberry.input
class TelemetryPointUpdateInput:
    vehicle_id: strawberry.ID | None = strawberry.UNSET
    ts: datetime | None = strawberry.UNSET
    latitude: float | None = strawberry.UNSET
    longitude: float | None = strawberry.UNSET
    speed: float | None = strawberry.UNSET
    fuel: float | None = strawberry.UNSET


@strawberry.input
class TelemetryPointFilter:
    id: IDFilter | None = None
    vehicle_id: IDFilter | None = None
    ts: DateTimeFilter | None = None
    latitude: FloatFilter | None = None
    longitude: FloatFilter | None = None
    speed: FloatFilter | None = None
    fuel: FloatFilter | None = None
    bbox: BoundingBox | None = None


@strawberry.enum
class TelemetryPointOrderField(Enum):
    ID = "id"
    VEHICLE_ID = "vehicle_id"
    TS = "ts"
    LATITUDE = "latitude"
    LONGITUDE = "longitude"
    SPEED = "speed"
    FUEL = "fuel"


@strawberry.input
class TelemetryPointOrder:
    field: TelemetryPointOrderField = TelemetryPointOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class IncidentCreateInput:
    trip_id: strawberry.ID
    type: str
    severity: Severity
    notes: str
    occurred_at: datetime


@strawberry.input
class IncidentUpdateInput:
    trip_id: strawberry.ID | None = strawberry.UNSET
    type: str | None = strawberry.UNSET
    severity: Severity | None = strawberry.UNSET
    notes: str | None = strawberry.UNSET
    occurred_at: datetime | None = strawberry.UNSET


@strawberry.input
class IncidentFilter:
    id: IDFilter | None = None
    trip_id: IDFilter | None = None
    type: StringFilter | None = None
    severity: StringFilter | None = None
    notes: StringFilter | None = None
    occurred_at: DateTimeFilter | None = None


@strawberry.enum
class IncidentOrderField(Enum):
    ID = "id"
    TRIP_ID = "trip_id"
    TYPE = "type"
    SEVERITY = "severity"
    NOTES = "notes"
    OCCURRED_AT = "occurred_at"


@strawberry.input
class IncidentOrder:
    field: IncidentOrderField = IncidentOrderField.ID
    direction: Direction = Direction.ASC


@strawberry.input
class MaintenanceEventCreateInput:
    vehicle_id: strawberry.ID
    type: str
    notes: str
    scheduled_at: datetime
    cost: float
    completed_at: datetime | None = None


@strawberry.input
class MaintenanceEventUpdateInput:
    vehicle_id: strawberry.ID | None = strawberry.UNSET
    type: str | None = strawberry.UNSET
    notes: str | None = strawberry.UNSET
    scheduled_at: datetime | None = strawberry.UNSET
    cost: float | None = strawberry.UNSET
    completed_at: datetime | None = strawberry.UNSET


@strawberry.input
class MaintenanceEventFilter:
    id: IDFilter | None = None
    vehicle_id: IDFilter | None = None
    type: StringFilter | None = None
    notes: StringFilter | None = None
    scheduled_at: DateTimeFilter | None = None
    completed_at: DateTimeFilter | None = None
    cost: FloatFilter | None = None


@strawberry.enum
class MaintenanceEventOrderField(Enum):
    ID = "id"
    VEHICLE_ID = "vehicle_id"
    TYPE = "type"
    NOTES = "notes"
    SCHEDULED_AT = "scheduled_at"
    COST = "cost"


@strawberry.input
class MaintenanceEventOrder:
    field: MaintenanceEventOrderField = MaintenanceEventOrderField.ID
    direction: Direction = Direction.ASC
