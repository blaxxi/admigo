from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from fleetwatch import models
from fleetwatch.auth import Principal
from fleetwatch.context import Context
from fleetwatch.ids import global_id
from fleetwatch.schema import schema


async def buckets(
    context: Context, query: str, **variables: object
) -> dict[str, list[dict[str, Any]]]:
    result = await schema.execute(
        query, variable_values=variables, context_value=context
    )
    assert not result.errors, result.errors
    assert result.data is not None
    return result.data


def as_map(rows: list[dict[str, Any]]) -> dict[str | None, float]:
    return {row["key"]: row["value"] for row in rows}


async def test_trip_counts_group_by_status_day_and_reference(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    sample["trips"][0].status = "delivered"
    await dispatcher.session.flush()
    data = await buckets(
        dispatcher,
        """{
      byStatus: tripsAggregate(groupBy: STATUS) { key value }
      byDay: tripsAggregate(groupBy: SCHEDULED_START, bucket: DAY) { key value }
      byMonth: tripsAggregate(groupBy: SCHEDULED_START, bucket: MONTH) { key value }
      byVehicle: tripsAggregate(groupBy: VEHICLE_ID) { key value }
      total: tripsAggregate { key value }
    }""",
    )
    assert as_map(data["byStatus"]) == {"delivered": 1, "planned": 8}
    assert data["byDay"] == [
        {"key": "2026-10-30", "value": 3},
        {"key": "2026-10-31", "value": 3},
        {"key": "2026-11-01", "value": 3},
    ]
    assert as_map(data["byMonth"]) == {"2026-10-01": 6, "2026-11-01": 3}
    assert as_map(data["byVehicle"]) == {
        str(global_id("Vehicle", vehicle.id)): 3 for vehicle in sample["vehicles"]
    }
    assert data["total"] == [{"key": None, "value": 9}]


async def test_filters_narrow_aggregates_like_lists(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    driver = str(global_id("Driver", sample["drivers"][0].id))
    data = await buckets(
        dispatcher,
        """query($driver: ID!, $from: DateTime!) {
      tripsAggregate(
        filter: {driverId: {eq: $driver}, scheduledStart: {gte: $from}}
        groupBy: DRIVER_ID
      ) { key value }
    }""",
        driver=driver,
        **{"from": (sample["start"] + timedelta(days=1)).isoformat()},
    )
    assert data["tripsAggregate"] == [{"key": driver, "value": 3}]


async def test_metrics_sum_average_and_extremes_over_fields(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    vehicle = sample["vehicles"][0]
    dispatcher.session.add_all(
        [
            models.MaintenanceEvent(
                vehicle_id=vehicle.id,
                type=kind,
                notes="",
                scheduled_at=sample["start"] + timedelta(days=day),
                completed_at=None,
                cost=cost,
            )
            for kind, day, cost in [
                ("tyres", 0, 120.5),
                ("service", 0, 80),
                ("tyres", 9, 40),
            ]
        ]
    )
    await dispatcher.session.flush()
    depot = str(global_id("Depot", sample["depot"].id))
    data = await buckets(
        dispatcher,
        """{
      capacity: vehiclesAggregate(metric: SUM, field: CAPACITY, groupBy: DEPOT_ID) { key value }
      odometer: vehiclesAggregate(metric: AVG, field: ODOMETER) { key value }
      highest: vehiclesAggregate(metric: MAX, field: ODOMETER) { key value }
      lowest: vehiclesAggregate(metric: MIN, field: ODOMETER) { key value }
      costPerDay: maintenanceEventsAggregate(metric: SUM, field: COST, groupBy: SCHEDULED_AT, bucket: DAY) { key value }
      costPerWeek: maintenanceEventsAggregate(metric: SUM, field: COST, groupBy: SCHEDULED_AT, bucket: WEEK) { key value }
      events: maintenanceEventsAggregate(groupBy: TYPE) { key value }
      weight: shipmentsAggregate(metric: SUM, field: WEIGHT) { key value }
      noCost: maintenanceEventsAggregate(metric: SUM, field: COST, filter: {cost: {gte: 1000}}) { key value }
    }""",
    )
    assert data["capacity"] == [{"key": depot, "value": 4200}]
    assert data["odometer"] == [{"key": None, "value": 50001}]
    assert data["highest"] == [{"key": None, "value": 50002}]
    assert data["lowest"] == [{"key": None, "value": 50000}]
    assert data["costPerDay"] == [
        {"key": "2026-10-30", "value": 200.5},
        {"key": "2026-11-08", "value": 40},
    ]
    assert as_map(data["costPerWeek"]) == {"2026-10-26": 200.5, "2026-11-02": 40}
    assert as_map(data["events"]) == {"service": 1, "tyres": 2}
    assert data["weight"] == [
        {"key": None, "value": sum(120 + i * 10 for i in range(9))}
    ]
    assert data["noCost"] == []


async def test_incident_counts_group_by_severity_and_day(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    dispatcher.session.add_all(
        [
            models.Incident(
                trip_id=sample["trips"][0].id,
                type="delay",
                severity=severity,
                notes="",
                occurred_at=sample["start"] + timedelta(hours=hours),
            )
            for severity, hours in [("low", 1), ("high", 2), ("high", 30)]
        ]
    )
    await dispatcher.session.flush()
    data = await buckets(
        dispatcher,
        """{
      severity: incidentsAggregate(groupBy: SEVERITY) { key value }
      days: incidentsAggregate(groupBy: OCCURRED_AT, bucket: DAY) { key value }
    }""",
    )
    assert as_map(data["severity"]) == {"high": 2, "low": 1}
    assert as_map(data["days"]) == {"2026-10-30": 2, "2026-10-31": 1}


async def test_drivers_aggregate_only_their_own_records(
    sample: dict[str, Any], session: AsyncSession
) -> None:
    driver = Context(session, Principal("driver-001", frozenset({"driver"})))
    data = await buckets(
        driver,
        """{
      tripsAggregate(groupBy: DRIVER_ID) { key value }
      vehiclesAggregate { key value }
    }""",
    )
    own = str(global_id("Driver", sample["drivers"][0].id))
    assert data["tripsAggregate"] == [{"key": own, "value": 5}]
    assert data["vehiclesAggregate"] == [{"key": None, "value": 3}]
    result = await schema.execute(
        "{ maintenanceEventsAggregate { key value } }", context_value=driver
    )
    assert result.errors is not None
    assert result.errors[0].extensions == {"code": "FORBIDDEN"}


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        ("metric: SUM", "SUM needs a field"),
        ("metric: COUNT, field: CAPACITY", "COUNT takes no field"),
        ("groupBy: STATUS, bucket: DAY", "STATUS cannot be bucketed"),
        ("bucket: WEEK", "A bucket needs a time groupBy"),
    ],
)
async def test_invalid_metric_and_group_combinations_are_rejected(
    sample: dict[str, Any], dispatcher: Context, arguments: str, message: str
) -> None:
    result = await schema.execute(
        f"{{ vehiclesAggregate({arguments}) {{ key value }} }}",
        context_value=dispatcher,
    )
    assert result.errors is not None
    assert result.errors[0].message == message
    assert result.errors[0].extensions == {"code": "BAD_USER_INPUT"}


async def test_time_groups_require_a_bucket(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    result = await schema.execute(
        "{ tripsAggregate(groupBy: SCHEDULED_START) { key value } }",
        context_value=dispatcher,
    )
    assert result.errors is not None
    assert result.errors[0].message == "SCHEDULED_START needs a bucket"
