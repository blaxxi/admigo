import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from fleetwatch import models
from fleetwatch.auth import Principal
from fleetwatch.context import Context


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    url = os.getenv(
        "TEST_DATABASE_URL",
        "postgresql+psycopg://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    )
    if not url.rsplit("/", 1)[-1].endswith("_test"):
        raise RuntimeError("Tests require a database ending in _test")
    engine = create_async_engine(url, poolclass=NullPool)
    async with engine.connect() as connection:
        transaction = await connection.begin()
        await connection.execute(
            text(
                "TRUNCATE "
                + ", ".join(table.name for table in models.Base.metadata.sorted_tables)
                + " RESTART IDENTITY CASCADE"
            )
        )
        async with AsyncSession(
            bind=connection,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        ) as value:
            yield value
        await transaction.rollback()
    await engine.dispose()


@pytest.fixture
async def sample(session: AsyncSession) -> dict[str, Any]:
    country = models.Region(name="Portugal", kind="country", parent_id=None)
    session.add(country)
    await session.flush()
    region = models.Region(name="Lisbon", kind="region", parent_id=country.id)
    session.add(region)
    await session.flush()
    depot_region = models.Region(
        name="Lisbon Oriente", kind="depot", parent_id=region.id
    )
    session.add(depot_region)
    await session.flush()
    depot = models.Depot(
        name="Lisbon Oriente", region_id=depot_region.id, latitude=38.76, longitude=-9.1
    )
    session.add(depot)
    await session.flush()
    vehicles = [
        models.Vehicle(
            depot_id=depot.id,
            type="van",
            plate=f"FW-TEST-{i}",
            capacity=1400,
            status="available",
            latitude=38.76 + i,
            longitude=-9.1,
            odometer=50000 + i,
        )
        for i in range(3)
    ]
    drivers = [
        models.Driver(
            name=name,
            subject=subject,
            depot_id=depot.id,
            license_classes=["B", "C"],
            phones=["+351912345678"],
            certifications=[{"name": "ADR", "expires_at": "2027-12-31"}],
        )
        for name, subject in [("Ana Silva", "driver-001"), ("Luis Costa", "driver-002")]
    ]
    route = models.Route(
        name="Lisbon to Porto",
        origin_depot_id=depot.id,
        destination_depot_id=depot.id,
        distance_km=315,
    )
    session.add_all([*vehicles, *drivers, route])
    await session.flush()
    start = datetime(2026, 10, 30, 8, tzinfo=UTC)
    trips = [
        models.Trip(
            route_id=route.id,
            vehicle_id=vehicles[i % 3].id,
            driver_id=drivers[i % 2].id,
            status="planned",
            scheduled_start=start + timedelta(days=i // 3),
            scheduled_end=start + timedelta(days=i // 3, hours=4),
            actual_start=None,
            actual_end=None,
        )
        for i in range(9)
    ]
    session.add_all(trips)
    await session.flush()
    for i, trip in enumerate(trips):
        session.add(
            models.Stop(
                trip_id=trip.id,
                sequence=1,
                name="Porto Campanha",
                latitude=41.15,
                longitude=-8.58,
                eta=trip.scheduled_end,
                arrived_at=None,
            )
        )
        session.add(
            models.Shipment(
                trip_id=trip.id,
                customer="Mercado Atlantico",
                weight=120 + i * 10,
                volume=3,
                sla_deadline=trip.scheduled_end,
                delivered_at=None,
            )
        )
    for i, vehicle in enumerate(vehicles):
        session.add_all(
            [
                models.TelemetryPoint(
                    vehicle_id=vehicle.id,
                    ts=start + timedelta(hours=h),
                    latitude=vehicle.latitude,
                    longitude=vehicle.longitude,
                    speed=60,
                    fuel=2 + i,
                )
                for h in range(3)
            ]
        )
    await session.flush()
    return {
        "country": country,
        "region": region,
        "depot_region": depot_region,
        "depot": depot,
        "vehicles": vehicles,
        "drivers": drivers,
        "route": route,
        "trips": trips,
        "start": start,
    }


@pytest.fixture
def dispatcher(session: AsyncSession) -> Context:
    return Context(session, Principal("dispatcher", frozenset({"dispatcher"})))
