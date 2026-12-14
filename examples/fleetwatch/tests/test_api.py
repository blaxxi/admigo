from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from fleetwatch.auth import Principal
from fleetwatch.context import Context
from fleetwatch.ids import global_id
from fleetwatch.schema import schema


async def execute(context: Context, query: str, **variables: object) -> dict[str, Any]:
    result = await schema.execute(
        query, variable_values=variables, context_value=context
    )
    assert not result.errors, result.errors
    assert result.data is not None
    return result.data


async def test_cursor_pages_preserve_ties_and_reverse(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    query = """query($after: String, $before: String, $first: Int, $last: Int) {
      trips(first:$first, after:$after, last:$last, before:$before,
        order:{field:SCHEDULED_START}) {
        totalCount edges { cursor node { id scheduledStart } }
        pageInfo {hasNextPage hasPreviousPage startCursor endCursor}
      }
    }"""
    first = (await execute(dispatcher, query, first=3))["trips"]
    second = (
        await execute(dispatcher, query, first=3, after=first["pageInfo"]["endCursor"])
    )["trips"]
    back = (
        await execute(
            dispatcher, query, last=3, before=second["pageInfo"]["startCursor"]
        )
    )["trips"]
    assert first["totalCount"] == second["totalCount"] == 9
    assert first["edges"] == back["edges"]
    assert {e["node"]["id"] for e in first["edges"]}.isdisjoint(
        e["node"]["id"] for e in second["edges"]
    )
    assert first["pageInfo"]["hasNextPage"] is True
    assert first["pageInfo"]["hasPreviousPage"] is False
    assert second["pageInfo"]["hasPreviousPage"] is True


async def test_filters_and_global_node(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    vehicle_id = str(global_id("Vehicle", sample["vehicles"][0].id))
    result = await execute(
        dispatcher,
        """query($id: ID!) {
      vehicles(filter:{id:{eq:$id}, plate:{contains:"TEST"}, odometer:{gte:50000,lte:50001}, bbox:{west:-10,south:38,east:-8,north:39}}) {
        totalCount edges { node {id plate} }
      }
      node(id:$id) { id ... on Vehicle {plate} }
    }""",
        id=vehicle_id,
    )
    assert result["vehicles"]["totalCount"] == 1
    assert result["node"]["id"] == vehicle_id
    assert result["node"]["plate"] == "FW-TEST-0"


@pytest.mark.parametrize("role", ["dispatcher", "auditor", "driver"])
async def test_role_scopes(
    sample: dict[str, Any], session: AsyncSession, role: str
) -> None:
    context = Context(
        session,
        Principal("driver-001" if role == "driver" else role, frozenset({role})),
    )
    data = await execute(context, "{ trips { totalCount edges {node {driverId}}} }")
    assert data["trips"]["totalCount"] == (5 if role == "driver" else 9)
    own = str(global_id("Driver", sample["drivers"][0].id))
    if role == "driver":
        assert all(edge["node"]["driverId"] == own for edge in data["trips"]["edges"])
        foreign = str(global_id("Trip", sample["trips"][1].id))
        assert (await execute(context, "query($id:ID!){node(id:$id){id}}", id=foreign))[
            "node"
        ] is None


async def test_transition_errors_and_driver_ownership(
    sample: dict[str, Any], session: AsyncSession, dispatcher: Context
) -> None:
    query = "mutation($id:ID!, $status:TripStatus!){transitionTrip(id:$id,status:$status){node{id ... on Trip {status actualStart actualEnd}} errors{code}}}"
    own = str(global_id("Trip", sample["trips"][0].id))
    foreign = str(global_id("Trip", sample["trips"][1].id))
    result = await execute(dispatcher, query, id=own, status="DELIVERED")
    assert result["transitionTrip"]["errors"][0]["code"] == "INVALID_TRANSITION"
    auditor = Context(session, Principal("auditor", frozenset({"auditor"})))
    assert (await execute(auditor, query, id=own, status="DISPATCHED"))[
        "transitionTrip"
    ]["errors"][0]["code"] == "FORBIDDEN"
    driver = Context(session, Principal("driver-001", frozenset({"driver"})))
    assert (await execute(driver, query, id=foreign, status="DISPATCHED"))[
        "transitionTrip"
    ]["errors"][0]["code"] == "NOT_FOUND"
    for status in ["DISPATCHED", "IN_TRANSIT", "DELIVERED"]:
        response = (await execute(driver, query, id=own, status=status))[
            "transitionTrip"
        ]
        assert response["errors"] == []
        assert response["node"]["status"] == status
    assert response["node"]["actualStart"] is not None
    assert response["node"]["actualEnd"] is not None


async def test_bulk_dispatch_partial_success(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    trip = str(global_id("Trip", sample["trips"][0].id))
    missing = str(global_id("Trip", 2147483640))
    result = (
        await execute(
            dispatcher,
            "mutation($ids:[ID!]!){bulkDispatch(ids:$ids){results{id node{id} errors{code}}}}",
            ids=[trip, missing, trip],
        )
    )["bulkDispatch"]["results"]
    assert len(result) == 3
    assert result[0]["node"]["id"] == trip
    assert result[1]["errors"][0]["code"] == "NOT_FOUND"
    assert result[2]["errors"][0]["code"] == "INVALID_TRANSITION"


async def test_latest_positions_returns_latest_sample_per_vehicle(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    data = await execute(
        dispatcher,
        "{latestPositions(first:100){totalCount edges{node{vehicleId ts speed}}}}",
    )
    latest = data["latestPositions"]
    assert latest["totalCount"] == 3
    assert len({e["node"]["vehicleId"] for e in latest["edges"]}) == 3
    assert all(e["node"]["ts"] == "2026-10-30T10:00:00+00:00" for e in latest["edges"])


async def test_cursor_stable_after_insert_and_delete(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    from datetime import timedelta

    from sqlalchemy import delete

    from fleetwatch import models

    query = "query($after:String){trips(first:3,after:$after,order:{field:SCHEDULED_START}){edges{cursor node{id}}}}"
    first = (await execute(dispatcher, query))["trips"]["edges"]
    existing = sample["trips"]
    dispatcher.session.add(
        models.Trip(
            route_id=existing[0].route_id,
            driver_id=existing[0].driver_id,
            vehicle_id=existing[0].vehicle_id,
            status="planned",
            scheduled_start=existing[0].scheduled_start - timedelta(days=1),
            scheduled_end=existing[0].scheduled_end - timedelta(days=1),
        )
    )
    anchor = existing[2]
    await dispatcher.session.execute(
        delete(models.Stop).where(models.Stop.trip_id == anchor.id)
    )
    await dispatcher.session.execute(
        delete(models.Shipment).where(models.Shipment.trip_id == anchor.id)
    )
    await dispatcher.session.delete(anchor)
    await dispatcher.session.flush()
    second = (await execute(dispatcher, query, after=first[-1]["cursor"]))["trips"][
        "edges"
    ]
    assert [e["node"]["id"] for e in second] == [
        str(global_id("Trip", t.id)) for t in existing[3:6]
    ]


async def test_filters_time_membership_and_literal_contains(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    data = await execute(
        dispatcher,
        """{
      trips(filter:{status:{in:["planned"]},scheduledStart:{gte:"2026-10-31T00:00:00Z",lte:"2026-11-01T00:00:00Z"}}){totalCount}
      vehicles(filter:{plate:{contains:"%"}}){totalCount}
      regions(filter:{name:{eq:"Portugal"}}){totalCount}
    }""",
    )
    assert data == {
        "trips": {"totalCount": 3},
        "vehicles": {"totalCount": 0},
        "regions": {"totalCount": 1},
    }


async def test_filters_trips_by_reference(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    trip = sample["trips"][0]
    reference = f"TR-{trip.id:05d}"
    data = await execute(
        dispatcher,
        """query($reference:String!,$part:String!){
      exact:trips(filter:{reference:{eq:$reference}}){edges{node{id reference}}}
      partial:trips(filter:{reference:{contains:$part}}){edges{node{reference}}}
    }""",
        reference=reference,
        part=reference.lower()[1:],
    )
    assert data["exact"]["edges"] == [
        {"node": {"id": str(global_id("Trip", trip.id)), "reference": reference}}
    ]
    assert {"node": {"reference": reference}} in data["partial"]["edges"]


async def test_order_descending_and_empty_cursor_boundary(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    query = "query($after:String){trips(first:100,after:$after,order:{field:ID,direction:DESC}){totalCount edges{node{id}} pageInfo{endCursor hasNextPage hasPreviousPage}}}"
    data = (await execute(dispatcher, query))["trips"]
    assert [e["node"]["id"] for e in data["edges"]] == [
        str(global_id("Trip", t.id)) for t in reversed(sample["trips"])
    ]
    empty = (await execute(dispatcher, query, after=data["pageInfo"]["endCursor"]))[
        "trips"
    ]
    assert empty["edges"] == []
    assert empty["pageInfo"] == {
        "endCursor": None,
        "hasNextPage": False,
        "hasPreviousPage": True,
    }


async def test_latest_cursor_tracks_vehicle_during_ingestion(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    from datetime import timedelta

    from fleetwatch import models

    query = "query($after:String){latestPositions(first:1,after:$after){edges{cursor node{vehicleId}}}}"
    first = (await execute(dispatcher, query))["latestPositions"]["edges"][0]
    vehicle = sample["vehicles"][0]
    dispatcher.session.add(
        models.TelemetryPoint(
            vehicle_id=vehicle.id,
            ts=sample["start"] + timedelta(hours=4),
            latitude=39,
            longitude=-9,
            speed=70,
            fuel=2,
        )
    )
    await dispatcher.session.flush()
    following = (await execute(dispatcher, query, after=first["cursor"]))[
        "latestPositions"
    ]["edges"][0]
    assert first["node"]["vehicleId"] != following["node"]["vehicleId"]
    assert following["node"]["vehicleId"] == str(
        global_id("Vehicle", sample["vehicles"][1].id)
    )


async def test_trip_stops_use_sequence_order(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    from fleetwatch import models

    trip = sample["trips"][0]
    dispatcher.session.add(
        models.Stop(
            trip_id=trip.id,
            sequence=2,
            name="Porto delivery",
            latitude=41.15,
            longitude=-8.58,
            eta=trip.scheduled_end,
            arrived_at=None,
        )
    )
    await dispatcher.session.flush()
    data = await execute(
        dispatcher,
        "query($id:ID!){node(id:$id){... on Trip{stops(first:100){totalCount edges{node{sequence}}}}}}",
        id=str(global_id("Trip", trip.id)),
    )
    assert data["node"]["stops"] == {
        "totalCount": 2,
        "edges": [{"node": {"sequence": 1}}, {"node": {"sequence": 2}}],
    }


async def test_vehicle_telemetry_lists_latest_readings_first(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    from fleetwatch import models

    vehicle = sample["vehicles"][0]
    start = datetime(2026, 11, 1, 8, tzinfo=UTC)
    dispatcher.session.add_all(
        [
            models.TelemetryPoint(
                vehicle_id=vehicle.id,
                ts=start + timedelta(minutes=minutes),
                latitude=38.7,
                longitude=-9.1,
                speed=speed,
                fuel=0.2,
            )
            for minutes, speed in ((0, 40.0), (10, 72.5))
        ]
    )
    await dispatcher.session.flush()
    data = await execute(
        dispatcher,
        "query($id:ID!){node(id:$id){... on Vehicle{telemetry(first:10){totalCount edges{node{speed}}}}}}",
        id=str(global_id("Vehicle", vehicle.id)),
    )
    telemetry = data["node"]["telemetry"]
    assert telemetry["edges"][:2] == [
        {"node": {"speed": 72.5}},
        {"node": {"speed": 40.0}},
    ]


async def test_datetime_membership_rejects_naive_values(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    result = await schema.execute(
        '{trips(filter:{scheduledStart:{in:["2026-10-31T08:00:00"]}}){totalCount}}',
        context_value=dispatcher,
    )
    assert result.errors and "timezone" in result.errors[0].message


async def test_driver_cannot_read_foreign_vehicle_or_positions(
    sample: dict[str, Any], session: AsyncSession
) -> None:
    from fleetwatch import models

    outsider = models.Vehicle(
        depot_id=sample["depot"].id,
        type="van",
        plate="FOREIGN-01",
        capacity=1400,
        status="available",
        latitude=40,
        longitude=-8,
        odometer=10,
    )
    session.add(outsider)
    await session.flush()
    session.add(
        models.Trip(
            route_id=sample["route"].id,
            vehicle_id=outsider.id,
            driver_id=sample["drivers"][1].id,
            status="planned",
            scheduled_start=sample["start"],
            scheduled_end=sample["start"],
        )
    )
    session.add(
        models.TelemetryPoint(
            vehicle_id=outsider.id,
            ts=sample["start"],
            latitude=40,
            longitude=-8,
            speed=1,
            fuel=1,
        )
    )
    await session.flush()
    context = Context(session, Principal("driver-001", frozenset({"driver"})))
    vehicle_id = str(global_id("Vehicle", outsider.id))
    result = await execute(
        context,
        "query($id:ID!){node(id:$id){id} vehicles(filter:{id:{eq:$id}}){totalCount} latestPositions(filter:{vehicleId:{eq:$id}}){totalCount}}",
        id=vehicle_id,
    )
    assert result == {
        "node": None,
        "vehicles": {"totalCount": 0},
        "latestPositions": {"totalCount": 0},
    }


async def test_driver_cannot_read_directory_or_dashboards(
    sample: dict[str, Any], session: AsyncSession
) -> None:
    context = Context(session, Principal("driver-001", frozenset({"driver"})))
    for query in (
        "{drivers{totalCount}}",
        "{regions{totalCount}}",
        "{routes{totalCount}}",
        "{maintenanceEvents{totalCount}}",
        '{dashboard(start:"2026-10-01T00:00:00Z",end:"2026-11-01T00:00:00Z"){slaBreaches}}',
    ):
        result = await schema.execute(query, context_value=context)
        assert result.errors and result.errors[0].extensions == {"code": "FORBIDDEN"}


async def test_trip_reference_names_the_trip(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    trip = sample["trips"][0]
    data = await execute(
        dispatcher,
        "query($id:ID!){node(id:$id){... on Trip{reference}}}",
        id=str(global_id("Trip", trip.id)),
    )
    assert data["node"]["reference"] == f"TR-{trip.id:05d}"
