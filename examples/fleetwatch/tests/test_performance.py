import gc
import os
from statistics import median
from time import perf_counter

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from fleetwatch import models
from fleetwatch.auth import Principal
from fleetwatch.context import Context
from fleetwatch.schema import schema


async def test_full_seed_list_latency() -> None:
    url = os.getenv(
        "PERFORMANCE_DATABASE_URL",
        "postgresql+psycopg://fleetwatch:fleetwatch@localhost:54330/fleetwatch",
    )
    engine = create_async_engine(url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        assert (
            await session.scalar(select(func.count()).select_from(models.Vehicle))
            == 200
        )
        assert (
            await session.scalar(select(func.count()).select_from(models.Driver)) == 300
        )
        assert (
            await session.scalar(select(func.count()).select_from(models.Trip))
            == 20_000
        )
        assert (
            await session.scalar(
                select(func.count()).select_from(models.TelemetryPoint)
            )
            == 1_000_000
        )
        context = Context(session, Principal("auditor", frozenset({"auditor"})))
        queries = {
            "vehicles": "{vehicles(first:50){totalCount edges{node{id plate latitude longitude}} pageInfo{endCursor}}}",
            "trips": '{trips(first:50,filter:{status:{eq:"delivered"}},order:{field:SCHEDULED_START,direction:DESC}){totalCount edges{node{id status scheduledStart}} pageInfo{endCursor}}}',
            "telemetry": "{telemetryPoints(first:50,order:{field:TS,direction:DESC}){totalCount edges{node{id ts speed}} pageInfo{endCursor}}}",
            "vehicle telemetry": '{telemetryPoints(first:50,filter:{vehicleId:{eq:"VmVoaWNsZTox"}},order:{field:TS,direction:DESC}){totalCount edges{node{id ts speed}}}}',
            "latest positions": "{latestPositions(first:100){totalCount edges{node{id vehicleId ts latitude longitude}}}}",
        }
        for name, query in queries.items():
            gc.collect()
            samples: list[float] = []
            for _ in range(6):
                started = perf_counter()
                result = await schema.execute(query, context_value=context)
                elapsed = (perf_counter() - started) * 1000
                assert not result.errors, result.errors
                samples.append(elapsed)
            measured = samples[1:]
            print(f"{name}: median={median(measured):.1f}ms max={max(measured):.1f}ms")
            assert max(measured) < 200, (name, measured)
    await engine.dispose()
