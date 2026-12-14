from datetime import date
from enum import Enum
from typing import Any

import strawberry
from graphql import GraphQLError
from sqlalchemy import Date, DateTime, cast, func, select
from sqlalchemy.sql import ColumnElement

from fleetwatch import inputs, models
from fleetwatch.context import Context, Info
from fleetwatch.extensions import database_field
from fleetwatch.ids import global_id
from fleetwatch.queries import filter_statement, scoped
from fleetwatch.registry import REFERENCES


@strawberry.enum
class AggregateMetric(Enum):
    COUNT = "count"
    SUM = "sum"
    AVG = "avg"
    MIN = "min"
    MAX = "max"


@strawberry.enum
class TimeBucket(Enum):
    DAY = "day"
    WEEK = "week"
    MONTH = "month"


@strawberry.type
class AggregateBucket:
    key: str | None
    value: float


@strawberry.enum
class TripGroupField(Enum):
    STATUS = "status"
    ROUTE_ID = "route_id"
    VEHICLE_ID = "vehicle_id"
    DRIVER_ID = "driver_id"
    SCHEDULED_START = "scheduled_start"
    SCHEDULED_END = "scheduled_end"
    ACTUAL_START = "actual_start"
    ACTUAL_END = "actual_end"


@strawberry.enum
class VehicleGroupField(Enum):
    STATUS = "status"
    TYPE = "type"
    DEPOT_ID = "depot_id"


@strawberry.enum
class VehicleMetricField(Enum):
    CAPACITY = "capacity"
    ODOMETER = "odometer"


@strawberry.enum
class IncidentGroupField(Enum):
    SEVERITY = "severity"
    TYPE = "type"
    TRIP_ID = "trip_id"
    OCCURRED_AT = "occurred_at"


@strawberry.enum
class MaintenanceEventGroupField(Enum):
    TYPE = "type"
    VEHICLE_ID = "vehicle_id"
    SCHEDULED_AT = "scheduled_at"
    COMPLETED_AT = "completed_at"


@strawberry.enum
class MaintenanceEventMetricField(Enum):
    COST = "cost"


@strawberry.enum
class ShipmentGroupField(Enum):
    CUSTOMER = "customer"
    TRIP_ID = "trip_id"
    SLA_DEADLINE = "sla_deadline"
    DELIVERED_AT = "delivered_at"


@strawberry.enum
class ShipmentMetricField(Enum):
    WEIGHT = "weight"
    VOLUME = "volume"


def invalid(message: str) -> GraphQLError:
    return GraphQLError(message, extensions={"code": "BAD_USER_INPUT"})


def measured(
    model: type[models.Base], metric: AggregateMetric, field: Enum | None
) -> ColumnElement[Any] | None:
    if (metric is AggregateMetric.COUNT) != (field is None):
        raise invalid(
            "COUNT takes no field"
            if field is not None
            else f"{metric.name} needs a field"
        )
    if field is None:
        return None
    column: ColumnElement[Any] = getattr(model, field.value)
    return column


def computed(metric: AggregateMetric, column: ColumnElement[Any]) -> ColumnElement[Any]:
    match metric:
        case AggregateMetric.COUNT:
            return func.count(column)
        case AggregateMetric.SUM:
            return func.sum(column)
        case AggregateMetric.AVG:
            return func.avg(column)
        case AggregateMetric.MIN:
            return func.min(column)
        case AggregateMetric.MAX:
            return func.max(column)


def grouped(
    model: type[models.Base], group_by: Enum | None, bucket: TimeBucket | None
) -> ColumnElement[Any] | None:
    if group_by is None:
        if bucket is not None:
            raise invalid("A bucket needs a time groupBy")
        return None
    column: ColumnElement[Any] = getattr(model, group_by.value)
    timed = isinstance(column.type, DateTime)
    if timed != (bucket is not None):
        raise invalid(
            f"{group_by.name} needs a bucket"
            if timed
            else f"{group_by.name} cannot be bucketed"
        )
    if bucket is None:
        return column
    return cast(func.date_trunc(bucket.value, func.timezone("UTC", column)), Date)


def key_text(model: type[models.Base], group_by: Enum, value: object) -> str | None:
    if value is None:
        return None
    if isinstance(value, date):
        return value.isoformat()
    target = REFERENCES[model.__name__].get(group_by.value)
    if target is not None and isinstance(value, int):
        return str(global_id(target, value))
    return str(value)


async def aggregate(
    context: Context,
    model: type[models.Base],
    filters: Any,
    metric: AggregateMetric,
    field: Enum | None = None,
    group_by: Enum | None = None,
    bucket: TimeBucket | None = None,
) -> list[AggregateBucket]:
    measure = measured(model, metric, field)
    key = grouped(model, group_by, bucket)
    columns = [getattr(model, "id")]
    if key is not None:
        columns.append(key.label("key"))
    if measure is not None:
        columns.append(measure.label("measure"))
    rows = (
        filter_statement(scoped(context, model), model, filters)
        .with_only_columns(*columns, maintain_column_froms=True)
        .subquery()
    )
    value = computed(metric, rows.c.id if measure is None else rows.c.measure)
    if key is None or group_by is None:
        total = await context.session.scalar(select(value).select_from(rows))
        return [] if total is None else [AggregateBucket(key=None, value=float(total))]
    result = await context.session.execute(
        select(rows.c.key, value).group_by(rows.c.key).order_by(rows.c.key)
    )
    return [
        AggregateBucket(key=key_text(model, group_by, k), value=float(v))
        for k, v in result
        if v is not None
    ]


@strawberry.type
class AggregateQueries:
    @database_field
    async def trips_aggregate(
        self,
        info: Info,
        filter: inputs.TripFilter | None = None,
        metric: AggregateMetric = AggregateMetric.COUNT,
        group_by: TripGroupField | None = None,
        bucket: TimeBucket | None = None,
    ) -> list[AggregateBucket]:
        return await aggregate(
            info.context, models.Trip, filter, metric, None, group_by, bucket
        )

    @database_field
    async def vehicles_aggregate(
        self,
        info: Info,
        filter: inputs.VehicleFilter | None = None,
        metric: AggregateMetric = AggregateMetric.COUNT,
        field: VehicleMetricField | None = None,
        group_by: VehicleGroupField | None = None,
        bucket: TimeBucket | None = None,
    ) -> list[AggregateBucket]:
        return await aggregate(
            info.context, models.Vehicle, filter, metric, field, group_by, bucket
        )

    @database_field
    async def incidents_aggregate(
        self,
        info: Info,
        filter: inputs.IncidentFilter | None = None,
        metric: AggregateMetric = AggregateMetric.COUNT,
        group_by: IncidentGroupField | None = None,
        bucket: TimeBucket | None = None,
    ) -> list[AggregateBucket]:
        return await aggregate(
            info.context, models.Incident, filter, metric, None, group_by, bucket
        )

    @database_field
    async def maintenance_events_aggregate(
        self,
        info: Info,
        filter: inputs.MaintenanceEventFilter | None = None,
        metric: AggregateMetric = AggregateMetric.COUNT,
        field: MaintenanceEventMetricField | None = None,
        group_by: MaintenanceEventGroupField | None = None,
        bucket: TimeBucket | None = None,
    ) -> list[AggregateBucket]:
        return await aggregate(
            info.context,
            models.MaintenanceEvent,
            filter,
            metric,
            field,
            group_by,
            bucket,
        )

    @database_field
    async def shipments_aggregate(
        self,
        info: Info,
        filter: inputs.ShipmentFilter | None = None,
        metric: AggregateMetric = AggregateMetric.COUNT,
        field: ShipmentMetricField | None = None,
        group_by: ShipmentGroupField | None = None,
        bucket: TimeBucket | None = None,
    ) -> list[AggregateBucket]:
        return await aggregate(
            info.context, models.Shipment, filter, metric, field, group_by, bucket
        )
