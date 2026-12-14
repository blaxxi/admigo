from datetime import datetime

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    CheckConstraint,
    Computed,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    UniqueConstraint,
    cast,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, column_property, mapped_column


class Base(DeclarativeBase):
    pass


class Region(Base):
    __tablename__ = "regions"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String)
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("regions.id", ondelete="RESTRICT")
    )
    __table_args__ = (
        CheckConstraint("kind IN ('country','region','depot')", name="ck_regions_0"),
    )


class Depot(Base):
    __tablename__ = "depots"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String)
    region_id: Mapped[int] = mapped_column(
        ForeignKey("regions.id", ondelete="RESTRICT")
    )
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    position: Mapped[WKBElement] = mapped_column(
        Geometry("POINT", srid=4326),
        Computed("ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)", persisted=True),
    )
    __table_args__ = (
        CheckConstraint("latitude BETWEEN -90 AND 90", name="ck_depots_0"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="ck_depots_1"),
    )


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    depot_id: Mapped[int] = mapped_column(ForeignKey("depots.id", ondelete="RESTRICT"))
    type: Mapped[str] = mapped_column(String)
    plate: Mapped[str] = mapped_column(String, unique=True)
    capacity: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    odometer: Mapped[float] = mapped_column(Float)
    position: Mapped[WKBElement] = mapped_column(
        Geometry("POINT", srid=4326),
        Computed("ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)", persisted=True),
    )
    __table_args__ = (
        CheckConstraint("capacity > 0", name="ck_vehicles_0"),
        CheckConstraint("odometer >= 0", name="ck_vehicles_1"),
        CheckConstraint(
            "status IN ('available','on_route','maintenance','offline')",
            name="ck_vehicles_2",
        ),
        CheckConstraint("latitude BETWEEN -90 AND 90", name="ck_vehicles_3"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="ck_vehicles_4"),
    )


class Driver(Base):
    __tablename__ = "drivers"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String)
    subject: Mapped[str] = mapped_column(String, unique=True)
    depot_id: Mapped[int] = mapped_column(ForeignKey("depots.id", ondelete="RESTRICT"))
    license_classes: Mapped[list[str]] = mapped_column(ARRAY(String))
    phones: Mapped[list[str]] = mapped_column(ARRAY(String))
    certifications: Mapped[list[dict[str, str]]] = mapped_column(JSONB)


class Route(Base):
    __tablename__ = "routes"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String)
    origin_depot_id: Mapped[int] = mapped_column(
        ForeignKey("depots.id", ondelete="RESTRICT")
    )
    destination_depot_id: Mapped[int] = mapped_column(
        ForeignKey("depots.id", ondelete="RESTRICT")
    )
    distance_km: Mapped[float] = mapped_column(Float)
    __table_args__ = (CheckConstraint("distance_km > 0", name="ck_routes_0"),)


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    route_id: Mapped[int] = mapped_column(ForeignKey("routes.id", ondelete="RESTRICT"))
    vehicle_id: Mapped[int] = mapped_column(
        ForeignKey("vehicles.id", ondelete="RESTRICT")
    )
    driver_id: Mapped[int] = mapped_column(
        ForeignKey("drivers.id", ondelete="RESTRICT")
    )
    status: Mapped[str] = mapped_column(String)
    scheduled_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    scheduled_end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    actual_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    actual_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reference: Mapped[str] = column_property(
        func.concat(
            "TR-",
            func.lpad(
                cast(id, String), func.greatest(5, func.length(cast(id, String))), "0"
            ),
        )
    )
    __table_args__ = (
        CheckConstraint(
            "status IN ('planned','dispatched','in_transit','delivered','delayed','cancelled')",
            name="ck_trips_0",
        ),
        CheckConstraint("scheduled_end >= scheduled_start", name="ck_trips_1"),
        CheckConstraint(
            "actual_end IS NULL OR (actual_start IS NOT NULL AND actual_end >= actual_start)",
            name="ck_trips_2",
        ),
        Index("ix_trips_status_scheduled_start_id", "status", "scheduled_start", "id"),
        Index(
            "uq_trips_active_vehicle",
            "vehicle_id",
            unique=True,
            postgresql_where=text("status IN ('dispatched','in_transit','delayed')"),
        ),
        Index(
            "uq_trips_active_driver",
            "driver_id",
            unique=True,
            postgresql_where=text("status IN ('dispatched','in_transit','delayed')"),
        ),
        Index("ix_trips_driver_id_id", "driver_id", "id"),
        Index("ix_trips_vehicle_id_id", "vehicle_id", "id"),
        Index("ix_trips_scheduled_start_id", "scheduled_start", "id"),
    )


class Stop(Base):
    __tablename__ = "stops"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="RESTRICT"))
    sequence: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    eta: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    position: Mapped[WKBElement] = mapped_column(
        Geometry("POINT", srid=4326),
        Computed("ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)", persisted=True),
    )
    __table_args__ = (
        CheckConstraint("sequence > 0", name="ck_stops_0"),
        CheckConstraint("latitude BETWEEN -90 AND 90", name="ck_stops_1"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="ck_stops_2"),
        UniqueConstraint("trip_id", "sequence"),
    )


class Shipment(Base):
    __tablename__ = "shipments"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="RESTRICT"))
    weight: Mapped[float] = mapped_column(Float)
    volume: Mapped[float] = mapped_column(Float)
    customer: Mapped[str] = mapped_column(String)
    sla_deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint("weight > 0", name="ck_shipments_0"),
        CheckConstraint("volume > 0", name="ck_shipments_1"),
        Index("ix_shipments_trip_id", "trip_id"),
    )


class TelemetryPoint(Base):
    __tablename__ = "telemetry_points"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(
        ForeignKey("vehicles.id", ondelete="RESTRICT")
    )
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    speed: Mapped[float] = mapped_column(Float)
    fuel: Mapped[float] = mapped_column(Float)
    position: Mapped[WKBElement] = mapped_column(
        Geometry("POINT", srid=4326),
        Computed("ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)", persisted=True),
    )
    __table_args__ = (
        CheckConstraint("speed >= 0", name="ck_telemetry_points_0"),
        CheckConstraint("fuel >= 0", name="ck_telemetry_points_1"),
        CheckConstraint("latitude BETWEEN -90 AND 90", name="ck_telemetry_points_2"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="ck_telemetry_points_3"),
        Index("ix_telemetry_points_vehicle_id_ts_id", "vehicle_id", "ts", "id"),
        Index("ix_telemetry_points_ts", "ts"),
    )


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    trip_id: Mapped[int] = mapped_column(ForeignKey("trips.id", ondelete="RESTRICT"))
    type: Mapped[str] = mapped_column(String)
    severity: Mapped[str] = mapped_column(String)
    notes: Mapped[str] = mapped_column(String)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint(
            "severity IN ('low','medium','high','critical')", name="ck_incidents_0"
        ),
        Index("ix_incidents_trip_id", "trip_id"),
    )


class MaintenanceEvent(Base):
    __tablename__ = "maintenance_events"

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(
        ForeignKey("vehicles.id", ondelete="RESTRICT")
    )
    type: Mapped[str] = mapped_column(String)
    notes: Mapped[str] = mapped_column(String)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cost: Mapped[float] = mapped_column(Float)
    __table_args__ = (
        CheckConstraint("cost >= 0", name="ck_maintenance_events_0"),
        CheckConstraint(
            "completed_at IS NULL OR completed_at >= scheduled_at",
            name="ck_maintenance_events_1",
        ),
        Index("ix_maintenance_events_vehicle_id", "vehicle_id"),
    )
