import dataclasses
import hashlib
import json
import math
from datetime import datetime
from enum import Enum
from typing import Any

from graphql import GraphQLError
from sqlalchemy import func, or_, select
from sqlalchemy.sql import ColumnElement, Select

from fleetwatch import models
from fleetwatch.context import Context
from fleetwatch.ids import parse_id
from fleetwatch.inputs import BoundingBox
from fleetwatch.pagination import Connection, paginate
from fleetwatch.registry import REFERENCES, to_node
from fleetwatch.types import Node


def forbidden() -> GraphQLError:
    return GraphQLError("Permission denied", extensions={"code": "FORBIDDEN"})


def scoped(context: Context, model: type[models.Base]) -> Select[Any]:
    statement = select(model)
    if context.principal.unrestricted:
        return statement
    driver = select(models.Driver.id).where(
        models.Driver.subject == context.principal.subject
    )
    owned_trips = select(models.Trip.id).where(models.Trip.driver_id.in_(driver))
    if model is models.Trip:
        return statement.where(models.Trip.driver_id.in_(driver))
    if model is models.Vehicle:
        return statement.where(
            models.Vehicle.id.in_(
                select(models.Trip.vehicle_id).where(models.Trip.id.in_(owned_trips))
            )
        )
    if model in (models.Stop, models.Shipment, models.Incident):
        return statement.where(getattr(model, "trip_id").in_(owned_trips))
    raise forbidden()


def serialized(value: object) -> object:
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {
            field.name: serialized(getattr(value, field.name))
            for field in dataclasses.fields(value)
        }
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, list):
        return [serialized(item) for item in value]
    return value


def filter_statement(
    statement: Select[Any], model: type[models.Base], filters: Any
) -> Select[Any]:
    if filters is None:
        return statement
    for field in dataclasses.fields(filters):
        condition = getattr(filters, field.name)
        if condition is None:
            continue
        if field.name == "bbox":
            box: BoundingBox = condition
            if not all(
                math.isfinite(v) for v in (box.west, box.east, box.south, box.north)
            ) or not (
                -180 <= box.west <= 180
                and -180 <= box.east <= 180
                and -90 <= box.south <= box.north <= 90
            ):
                raise GraphQLError("Invalid bounding box")
            position = getattr(model, "position")
            predicate: ColumnElement[bool]
            if box.west <= box.east:
                predicate = func.ST_Intersects(
                    position,
                    func.ST_MakeEnvelope(
                        box.west, box.south, box.east, box.north, 4326
                    ),
                )
            else:
                predicate = or_(
                    func.ST_Intersects(
                        position,
                        func.ST_MakeEnvelope(box.west, box.south, 180, box.north, 4326),
                    ),
                    func.ST_Intersects(
                        position,
                        func.ST_MakeEnvelope(
                            -180, box.south, box.east, box.north, 4326
                        ),
                    ),
                )
            statement = statement.where(predicate)
            continue
        column = getattr(model, field.name)
        expected = (
            model.__name__
            if field.name == "id"
            else REFERENCES[model.__name__].get(field.name)
        )
        for operator in dataclasses.fields(condition):
            value = getattr(condition, operator.name)
            if value is None:
                continue
            checked_values = value if isinstance(value, list) else [value]
            if any(
                isinstance(item, datetime) and item.tzinfo is None
                for item in checked_values
            ):
                raise GraphQLError("Time filters require a timezone")
            if isinstance(value, list) and len(value) > 200:
                raise GraphQLError("Filter lists are limited to 200 values")
            if expected is not None:
                value = (
                    [parse_id(v, expected)[1] for v in value]
                    if isinstance(value, list)
                    else parse_id(value, expected)[1]
                )
            if operator.name == "eq":
                statement = statement.where(column == value)
            elif operator.name == "in_":
                statement = statement.where(column.in_(value))
            elif operator.name == "gte":
                statement = statement.where(column >= value)
            elif operator.name == "lte":
                statement = statement.where(column <= value)
            elif operator.name == "contains":
                statement = statement.where(column.icontains(value, autoescape=True))
    return statement


async def connection(
    context: Context,
    model: type[models.Base],
    filters: Any = None,
    order: Any = None,
    first: int | None = None,
    after: str | None = None,
    last: int | None = None,
    before: str | None = None,
) -> Connection[Any]:
    statement = filter_statement(scoped(context, model), model, filters)
    name = order.field.value if order is not None else "id"
    descending = order is not None and order.direction.value == "desc"
    scope = hashlib.sha256(
        json.dumps(
            [
                model.__name__,
                serialized(filters),
                name,
                descending,
                context.principal.subject,
                sorted(context.principal.roles),
            ],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    return await paginate(
        context,
        statement,
        getattr(model, name),
        descending,
        scope,
        first,
        after,
        last,
        before,
    )


async def node(context: Context, value: str) -> Node | None:
    from fleetwatch.registry import MODELS

    name, row_id = parse_id(value)
    model = MODELS.get(name)
    if model is None:
        raise GraphQLError("Unknown node type")
    row = await context.session.scalar(
        scoped(context, model).where(getattr(model, "id") == row_id)
    )
    return to_node(row) if row is not None else None


async def latest_positions(
    context: Context,
    filters: Any,
    first: int | None,
    after: str | None,
    last: int | None,
    before: str | None,
) -> Connection[Any]:
    point = models.TelemetryPoint
    vehicle = models.Vehicle
    latest = (
        select(point.id)
        .where(point.vehicle_id == vehicle.id)
        .order_by(point.ts.desc(), point.id.desc())
        .limit(1)
        .correlate(vehicle)
        .scalar_subquery()
    )
    vehicle_scope = scoped(context, vehicle).with_only_columns(
        latest, maintain_column_froms=True
    )
    statement = filter_statement(
        select(point).where(point.id.in_(vehicle_scope)), point, filters
    )
    scope = hashlib.sha256(
        json.dumps(
            [
                "latest",
                serialized(filters),
                context.principal.subject,
                sorted(context.principal.roles),
            ],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    return await paginate(
        context,
        statement,
        point.vehicle_id,
        False,
        scope,
        first,
        after,
        last,
        before,
        tie_column=point.vehicle_id,
    )
