import asyncio
import os
from typing import Any

import psycopg
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from fleetwatch.auth import Principal
from fleetwatch.context import Context
from fleetwatch.enums import TripStatus
from fleetwatch.ids import global_id
from fleetwatch.models import Trip, Vehicle
from fleetwatch.mutations import bulk_dispatch, transition
from fleetwatch.seed import seed


def prepare() -> tuple[str, list[int]]:
    url = os.getenv(
        "TEST_DATABASE_URL",
        "postgresql+psycopg://fleetwatch:fleetwatch@localhost:54330/fleetwatch_test",
    )
    if not url.endswith("/fleetwatch_test"):
        raise RuntimeError("Concurrency tests require fleetwatch_test")
    seed(url, reset=True, vehicles=6, drivers=6, trips=18, telemetry=12)
    with psycopg.connect(
        url.replace("postgresql+psycopg://", "postgresql://")
    ) as connection:
        connection.execute(
            "UPDATE trips SET status = 'cancelled' WHERE status IN ('dispatched','in_transit','delayed')"
        )
        connection.execute("UPDATE vehicles SET status = 'available'")
        ids = [
            row[0]
            for row in connection.execute("SELECT id FROM trips ORDER BY id LIMIT 2")
        ]
        connection.execute(
            "UPDATE trips SET status = 'planned', vehicle_id = 1, driver_id = 1 WHERE id = ANY(%s)",
            (ids,),
        )
    return url, ids


async def test_competing_dispatches_only_assign_vehicle_once() -> None:
    url, ids = await asyncio.to_thread(prepare)
    engine = create_async_engine(url)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def dispatch(row_id: int) -> Any:
        async with factory() as session:
            return await transition(
                Context(session, Principal("dispatcher", frozenset({"dispatcher"}))),
                str(global_id("Trip", row_id)),
                TripStatus.DISPATCHED,
            )

    try:
        results = await asyncio.wait_for(
            asyncio.gather(*(dispatch(row_id) for row_id in ids)), timeout=10
        )
        assert sum(not result.errors for result in results) == 1
        assert [error.code.value for result in results for error in result.errors] == [
            "conflict"
        ]
        async with factory() as session:
            active = list(
                (
                    await session.scalars(
                        select(Trip).where(Trip.status == "dispatched")
                    )
                ).all()
            )
            assert len(active) == 1
            assert (
                await session.scalar(select(Vehicle.status).where(Vehicle.id == 1))
                == "on_route"
            )
    finally:
        await engine.dispose()


async def test_rejected_bulk_items_release_row_locks() -> None:
    url, ids = await asyncio.to_thread(prepare)
    with psycopg.connect(
        url.replace("postgresql+psycopg://", "postgresql://")
    ) as connection:
        connection.execute(
            "UPDATE trips SET status = 'cancelled' WHERE id = ANY(%s)", (ids,)
        )
    engine = create_async_engine(url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    global_ids = [global_id("Trip", row_id) for row_id in ids]
    try:
        async with factory() as first_session, factory() as second_session:
            first_context = Context(
                first_session, Principal("dispatcher", frozenset({"dispatcher"}))
            )
            second_context = Context(
                second_session, Principal("dispatcher", frozenset({"dispatcher"}))
            )
            first = await bulk_dispatch(first_context, global_ids)
            second = await asyncio.wait_for(
                bulk_dispatch(second_context, list(reversed(global_ids))), timeout=3
            )
            assert all(
                item.errors[0].code.value == "invalid_transition"
                for item in [*first.results, *second.results]
            )
    finally:
        await engine.dispose()
