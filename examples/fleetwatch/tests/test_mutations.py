from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from fleetwatch import models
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


@pytest.mark.parametrize("role", ["driver", "auditor"])
@pytest.mark.parametrize(
    "resource",
    [
        "Region",
        "Depot",
        "Vehicle",
        "Driver",
        "Route",
        "Trip",
        "Stop",
        "Shipment",
        "TelemetryPoint",
        "Incident",
        "MaintenanceEvent",
    ],
)
async def test_all_updates_and_deletes_require_dispatcher(
    session: AsyncSession, role: str, resource: str
) -> None:
    context = Context(session, Principal("driver-001", frozenset({role})))
    value = str(global_id(resource, 1))
    data = await execute(
        context,
        f"""mutation($id:ID!){{
      update{resource}(id:$id,input:{{}}){{errors{{code}}}}
      delete{resource}(id:$id){{errors{{code}}}}
    }}""",
        id=value,
    )
    assert all(result["errors"] == [{"code": "FORBIDDEN"}] for result in data.values())


async def test_region_crud_and_hierarchy_validation(dispatcher: Context) -> None:
    created = (
        await execute(
            dispatcher,
            'mutation{createRegion(input:{name:"Belgium",kind:COUNTRY}){node{id ... on Region{name}} errors{code}}}',
        )
    )["createRegion"]
    assert created["errors"] == []
    value = created["node"]["id"]
    updated = (
        await execute(
            dispatcher,
            'mutation($id:ID!){updateRegion(id:$id,input:{name:"Belgique"}){node{... on Region{name}} errors{code}}}',
            id=value,
        )
    )["updateRegion"]
    assert updated["node"]["name"] == "Belgique"
    invalid = (
        await execute(
            dispatcher,
            'mutation($id:ID!){createRegion(input:{name:"Depot",kind:DEPOT,parentId:$id}){node{id} errors{code}}}',
            id=value,
        )
    )["createRegion"]
    assert invalid["errors"] == [{"code": "VALIDATION"}]
    deleted = (
        await execute(
            dispatcher,
            "mutation($id:ID!){deleteRegion(id:$id){deletedId errors{code}}}",
            id=value,
        )
    )["deleteRegion"]
    assert deleted["deletedId"] == value
    assert deleted["errors"] == []
    assert (await execute(dispatcher, "query($id:ID!){node(id:$id){id}}", id=value))[
        "node"
    ] is None


async def test_invalid_update_rolls_back_and_next_mutation_succeeds(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    value = str(global_id("Vehicle", sample["vehicles"][0].id))
    result = await execute(
        dispatcher,
        """mutation($id:ID!){
      bad:updateVehicle(id:$id,input:{capacity:-1}){errors{code}}
      good:updateVehicle(id:$id,input:{odometer:60000}){node{... on Vehicle{capacity odometer}} errors{code}}
    }""",
        id=value,
    )
    assert result["bad"]["errors"] == [{"code": "CONFLICT"}]
    assert result["good"]["errors"] == []
    assert result["good"]["node"] == {"capacity": 1400.0, "odometer": 60000.0}


async def test_active_assignment_cannot_be_bypassed(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    trip_id = str(global_id("Trip", sample["trips"][0].id))
    vehicle_id = str(global_id("Vehicle", sample["vehicles"][0].id))
    other_vehicle = str(global_id("Vehicle", sample["vehicles"][1].id))
    dispatched = await execute(
        dispatcher,
        "mutation($id:ID!){transitionTrip(id:$id,status:DISPATCHED){errors{code}}}",
        id=trip_id,
    )
    assert dispatched["transitionTrip"]["errors"] == []
    result = await execute(
        dispatcher,
        """mutation($id:ID!,$vehicle:ID!,$other:ID!){
      reassign:updateTrip(id:$id,input:{vehicleId:$other}){errors{code}}
      free:updateVehicle(id:$vehicle,input:{status:AVAILABLE}){errors{code}}
      remove:deleteTrip(id:$id){errors{code}}
    }""",
        id=trip_id,
        vehicle=vehicle_id,
        other=other_vehicle,
    )
    assert all(v["errors"] == [{"code": "CONFLICT"}] for v in result.values())
    row = await dispatcher.session.scalar(
        select(models.Trip).where(models.Trip.id == 1)
    )
    assert row is not None and row.vehicle_id == 1 and row.status == "dispatched"


async def test_referenced_depot_region_cannot_change_kind(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    value = str(global_id("Region", sample["depot_region"].id))
    data = await execute(
        dispatcher,
        "mutation($id:ID!){updateRegion(id:$id,input:{kind:COUNTRY,parentId:null}){errors{code}}}",
        id=value,
    )
    assert data["updateRegion"]["errors"] == [{"code": "VALIDATION"}]


async def test_invalid_foreign_id_and_required_null_are_typed_errors(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    value = str(global_id("Vehicle", sample["vehicles"][0].id))
    trip_id = str(global_id("Trip", sample["trips"][0].id))
    data = await execute(
        dispatcher,
        """mutation($id:ID!,$trip:ID!){
      badId:updateVehicle(id:$id,input:{depotId:$trip}){errors{code}}
      required:updateVehicle(id:$id,input:{plate:null}){errors{code}}
    }""",
        id=value,
        trip=trip_id,
    )
    assert all(v["errors"] == [{"code": "VALIDATION"}] for v in data.values())


async def test_region_cannot_be_its_own_parent(
    sample: dict[str, Any], dispatcher: Context
) -> None:
    value = str(global_id("Region", sample["country"].id))
    data = await execute(
        dispatcher,
        'mutation($id:ID!){updateRegion(id:$id,input:{name:"Changed",kind:REGION,parentId:$id}){errors{code}}}',
        id=value,
    )
    assert data["updateRegion"]["errors"] == [{"code": "VALIDATION"}]
    stored = await execute(
        dispatcher,
        "query($id:ID!){node(id:$id){... on Region{name kind parentId}}}",
        id=value,
    )
    assert stored["node"] == {"name": "Portugal", "kind": "COUNTRY", "parentId": None}


@pytest.mark.parametrize(
    "resource",
    [
        "Region",
        "Depot",
        "Vehicle",
        "Driver",
        "Route",
        "Trip",
        "Stop",
        "Shipment",
        "TelemetryPoint",
        "Incident",
        "MaintenanceEvent",
    ],
)
async def test_entity_create_update_delete(
    sample: dict[str, Any], dispatcher: Context, resource: str
) -> None:
    depot = str(global_id("Depot", sample["depot"].id))
    vehicle = str(global_id("Vehicle", sample["vehicles"][0].id))
    trip = str(global_id("Trip", sample["trips"][0].id))
    time = sample["start"].isoformat()
    inputs: dict[str, dict[str, object]] = {
        "Region": {"name": "Belgium", "kind": "COUNTRY"},
        "Depot": {
            "name": "Test distribution",
            "regionId": str(global_id("Region", sample["depot_region"].id)),
            "latitude": 50.8,
            "longitude": 4.3,
        },
        "Vehicle": {
            "depotId": depot,
            "type": "van",
            "plate": "BE-NEW-01",
            "capacity": 1500,
            "status": "AVAILABLE",
            "latitude": 50.8,
            "longitude": 4.3,
            "odometer": 1000,
        },
        "Driver": {
            "name": "Marie Dubois",
            "subject": "new-driver",
            "depotId": depot,
            "licenseClasses": ["B", "C"],
            "phones": ["+32470123456"],
            "certifications": [{"name": "ADR", "expiresAt": "2028-10-01"}],
        },
        "Route": {
            "name": "Brussels to Antwerp",
            "originDepotId": depot,
            "destinationDepotId": depot,
            "distanceKm": 55,
        },
        "Trip": {
            "routeId": str(global_id("Route", sample["route"].id)),
            "vehicleId": vehicle,
            "driverId": str(global_id("Driver", sample["drivers"][0].id)),
            "status": "PLANNED",
            "scheduledStart": time,
            "scheduledEnd": time,
        },
        "Stop": {
            "tripId": trip,
            "sequence": 3,
            "name": "Antwerp depot",
            "latitude": 51.2,
            "longitude": 4.4,
            "eta": time,
        },
        "Shipment": {
            "tripId": trip,
            "weight": 100,
            "volume": 2,
            "customer": "Flanders Produce",
            "slaDeadline": time,
        },
        "TelemetryPoint": {
            "vehicleId": vehicle,
            "ts": time,
            "latitude": 51.2,
            "longitude": 4.4,
            "speed": 60,
            "fuel": 1.2,
        },
        "Incident": {
            "tripId": trip,
            "type": "traffic",
            "severity": "LOW",
            "notes": "Queue at Antwerp port",
            "occurredAt": time,
        },
        "MaintenanceEvent": {
            "vehicleId": vehicle,
            "type": "inspection",
            "notes": "Brake inspection",
            "scheduledAt": time,
            "cost": 200,
        },
    }
    patches: dict[str, dict[str, object]] = {
        "Region": {"name": "Belgique"},
        "Depot": {"name": "Antwerp hub"},
        "Vehicle": {"odometer": 1200},
        "Driver": {"phones": ["+32470123457"]},
        "Route": {"distanceKm": 60},
        "Trip": {"scheduledEnd": sample["trips"][0].scheduled_end.isoformat()},
        "Stop": {"name": "Antwerp delivery"},
        "Shipment": {"weight": 130},
        "TelemetryPoint": {"speed": 65},
        "Incident": {"severity": "MEDIUM"},
        "MaintenanceEvent": {"cost": 240},
    }
    create_query = f"mutation($input:{resource}CreateInput!){{create{resource}(input:$input){{node{{id}} errors{{code message}}}}}}"
    created = (await execute(dispatcher, create_query, input=inputs[resource]))[
        f"create{resource}"
    ]
    assert created["errors"] == []
    value = created["node"]["id"]
    fields = " ".join(patches[resource])
    update_query = f"mutation($id:ID!,$input:{resource}UpdateInput!){{update{resource}(id:$id,input:$input){{node{{id ... on {resource}{{{fields}}}}} errors{{code message}}}}}}"
    updated = (
        await execute(dispatcher, update_query, id=value, input=patches[resource])
    )[f"update{resource}"]
    assert updated["errors"] == []
    assert updated["node"] == {"id": value, **patches[resource]}
    deleted = (
        await execute(
            dispatcher,
            f"mutation($id:ID!){{delete{resource}(id:$id){{deletedId errors{{code}}}}}}",
            id=value,
        )
    )[f"delete{resource}"]
    assert deleted == {"deletedId": value, "errors": []}


@pytest.mark.parametrize("role", ["driver", "auditor"])
async def test_create_and_bulk_require_dispatcher(
    sample: dict[str, Any], session: AsyncSession, role: str
) -> None:
    context = Context(session, Principal("driver-001", frozenset({role})))
    trip = str(global_id("Trip", sample["trips"][0].id))
    data = await execute(
        context,
        'mutation($id:ID!){createRegion(input:{name:"Belgium",kind:COUNTRY}){errors{code}} bulkDispatch(ids:[$id]){results{errors{code}}}}',
        id=trip,
    )
    assert data["createRegion"]["errors"] == [{"code": "FORBIDDEN"}]
    assert data["bulkDispatch"]["results"][0]["errors"] == [{"code": "FORBIDDEN"}]
