import strawberry

from fleetwatch import inputs, models, types
from fleetwatch.aggregates import AggregateQueries
from fleetwatch.context import Info
from fleetwatch.dashboard import DashboardQueries
from fleetwatch.enums import TripStatus
from fleetwatch.extensions import database_field
from fleetwatch.mutations import (
    BulkDispatchResult,
    MutationResult,
    bulk_dispatch,
    change,
    create,
    transition,
)
from fleetwatch.pagination import Connection
from fleetwatch.queries import connection, latest_positions, node


@strawberry.type
class Query(DashboardQueries, AggregateQueries):
    @database_field
    async def node(self, info: Info, id: strawberry.ID) -> types.Node | None:
        return await node(info.context, id)

    @database_field
    async def regions(
        self,
        info: Info,
        filter: inputs.RegionFilter | None = None,
        order: inputs.RegionOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Region]:
        return await connection(
            info.context, models.Region, filter, order, first, after, last, before
        )

    @database_field
    async def depots(
        self,
        info: Info,
        filter: inputs.DepotFilter | None = None,
        order: inputs.DepotOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Depot]:
        return await connection(
            info.context, models.Depot, filter, order, first, after, last, before
        )

    @database_field
    async def vehicles(
        self,
        info: Info,
        filter: inputs.VehicleFilter | None = None,
        order: inputs.VehicleOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Vehicle]:
        return await connection(
            info.context, models.Vehicle, filter, order, first, after, last, before
        )

    @database_field
    async def drivers(
        self,
        info: Info,
        filter: inputs.DriverFilter | None = None,
        order: inputs.DriverOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Driver]:
        return await connection(
            info.context, models.Driver, filter, order, first, after, last, before
        )

    @database_field
    async def routes(
        self,
        info: Info,
        filter: inputs.RouteFilter | None = None,
        order: inputs.RouteOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Route]:
        return await connection(
            info.context, models.Route, filter, order, first, after, last, before
        )

    @database_field
    async def trips(
        self,
        info: Info,
        filter: inputs.TripFilter | None = None,
        order: inputs.TripOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Trip]:
        return await connection(
            info.context, models.Trip, filter, order, first, after, last, before
        )

    @database_field
    async def stops(
        self,
        info: Info,
        filter: inputs.StopFilter | None = None,
        order: inputs.StopOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Stop]:
        return await connection(
            info.context, models.Stop, filter, order, first, after, last, before
        )

    @database_field
    async def shipments(
        self,
        info: Info,
        filter: inputs.ShipmentFilter | None = None,
        order: inputs.ShipmentOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Shipment]:
        return await connection(
            info.context, models.Shipment, filter, order, first, after, last, before
        )

    @database_field
    async def telemetry_points(
        self,
        info: Info,
        filter: inputs.TelemetryPointFilter | None = None,
        order: inputs.TelemetryPointOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.TelemetryPoint]:
        return await connection(
            info.context,
            models.TelemetryPoint,
            filter,
            order,
            first,
            after,
            last,
            before,
        )

    @database_field
    async def incidents(
        self,
        info: Info,
        filter: inputs.IncidentFilter | None = None,
        order: inputs.IncidentOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.Incident]:
        return await connection(
            info.context, models.Incident, filter, order, first, after, last, before
        )

    @database_field
    async def maintenance_events(
        self,
        info: Info,
        filter: inputs.MaintenanceEventFilter | None = None,
        order: inputs.MaintenanceEventOrder | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.MaintenanceEvent]:
        return await connection(
            info.context,
            models.MaintenanceEvent,
            filter,
            order,
            first,
            after,
            last,
            before,
        )

    @database_field
    async def latest_positions(
        self,
        info: Info,
        filter: inputs.TelemetryPointFilter | None = None,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[types.TelemetryPoint]:
        return await latest_positions(info.context, filter, first, after, last, before)


@strawberry.type
class Mutation:
    @strawberry.mutation
    async def create_region(
        self, info: Info, input: inputs.RegionCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Region, input)

    @strawberry.mutation
    async def update_region(
        self, info: Info, id: strawberry.ID, input: inputs.RegionUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Region, id, input)

    @strawberry.mutation
    async def delete_region(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Region, id)

    @strawberry.mutation
    async def create_depot(
        self, info: Info, input: inputs.DepotCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Depot, input)

    @strawberry.mutation
    async def update_depot(
        self, info: Info, id: strawberry.ID, input: inputs.DepotUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Depot, id, input)

    @strawberry.mutation
    async def delete_depot(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Depot, id)

    @strawberry.mutation
    async def create_vehicle(
        self, info: Info, input: inputs.VehicleCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Vehicle, input)

    @strawberry.mutation
    async def update_vehicle(
        self, info: Info, id: strawberry.ID, input: inputs.VehicleUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Vehicle, id, input)

    @strawberry.mutation
    async def delete_vehicle(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Vehicle, id)

    @strawberry.mutation
    async def create_driver(
        self, info: Info, input: inputs.DriverCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Driver, input)

    @strawberry.mutation
    async def update_driver(
        self, info: Info, id: strawberry.ID, input: inputs.DriverUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Driver, id, input)

    @strawberry.mutation
    async def delete_driver(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Driver, id)

    @strawberry.mutation
    async def create_route(
        self, info: Info, input: inputs.RouteCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Route, input)

    @strawberry.mutation
    async def update_route(
        self, info: Info, id: strawberry.ID, input: inputs.RouteUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Route, id, input)

    @strawberry.mutation
    async def delete_route(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Route, id)

    @strawberry.mutation
    async def create_trip(
        self, info: Info, input: inputs.TripCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Trip, input)

    @strawberry.mutation
    async def update_trip(
        self, info: Info, id: strawberry.ID, input: inputs.TripUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Trip, id, input)

    @strawberry.mutation
    async def delete_trip(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Trip, id)

    @strawberry.mutation
    async def create_stop(
        self, info: Info, input: inputs.StopCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Stop, input)

    @strawberry.mutation
    async def update_stop(
        self, info: Info, id: strawberry.ID, input: inputs.StopUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Stop, id, input)

    @strawberry.mutation
    async def delete_stop(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Stop, id)

    @strawberry.mutation
    async def create_shipment(
        self, info: Info, input: inputs.ShipmentCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Shipment, input)

    @strawberry.mutation
    async def update_shipment(
        self, info: Info, id: strawberry.ID, input: inputs.ShipmentUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Shipment, id, input)

    @strawberry.mutation
    async def delete_shipment(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Shipment, id)

    @strawberry.mutation
    async def create_telemetry_point(
        self, info: Info, input: inputs.TelemetryPointCreateInput
    ) -> MutationResult:
        return await create(info.context, models.TelemetryPoint, input)

    @strawberry.mutation
    async def update_telemetry_point(
        self, info: Info, id: strawberry.ID, input: inputs.TelemetryPointUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.TelemetryPoint, id, input)

    @strawberry.mutation
    async def delete_telemetry_point(
        self, info: Info, id: strawberry.ID
    ) -> MutationResult:
        return await change(info.context, models.TelemetryPoint, id)

    @strawberry.mutation
    async def create_incident(
        self, info: Info, input: inputs.IncidentCreateInput
    ) -> MutationResult:
        return await create(info.context, models.Incident, input)

    @strawberry.mutation
    async def update_incident(
        self, info: Info, id: strawberry.ID, input: inputs.IncidentUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.Incident, id, input)

    @strawberry.mutation
    async def delete_incident(self, info: Info, id: strawberry.ID) -> MutationResult:
        return await change(info.context, models.Incident, id)

    @strawberry.mutation
    async def create_maintenance_event(
        self, info: Info, input: inputs.MaintenanceEventCreateInput
    ) -> MutationResult:
        return await create(info.context, models.MaintenanceEvent, input)

    @strawberry.mutation
    async def update_maintenance_event(
        self, info: Info, id: strawberry.ID, input: inputs.MaintenanceEventUpdateInput
    ) -> MutationResult:
        return await change(info.context, models.MaintenanceEvent, id, input)

    @strawberry.mutation
    async def delete_maintenance_event(
        self, info: Info, id: strawberry.ID
    ) -> MutationResult:
        return await change(info.context, models.MaintenanceEvent, id)

    @strawberry.mutation
    async def transition_trip(
        self, info: Info, id: strawberry.ID, status: TripStatus
    ) -> MutationResult:
        return await transition(info.context, id, status)

    @strawberry.mutation
    async def bulk_dispatch(
        self, info: Info, ids: list[strawberry.ID]
    ) -> BulkDispatchResult:
        return await bulk_dispatch(info.context, ids)


schema = strawberry.Schema(
    query=Query,
    mutation=Mutation,
    types=[
        types.Region,
        types.Depot,
        types.Vehicle,
        types.Driver,
        types.Route,
        types.Trip,
        types.Stop,
        types.Shipment,
        types.TelemetryPoint,
        types.Incident,
        types.MaintenanceEvent,
    ],
)
