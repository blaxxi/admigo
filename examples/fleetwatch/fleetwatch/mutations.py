import dataclasses
import math
from datetime import UTC, date, datetime
from enum import Enum
from typing import Any, Never

import strawberry
from graphql import GraphQLError
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError

from fleetwatch import models
from fleetwatch.context import Context
from fleetwatch.enums import ErrorCode, TripStatus
from fleetwatch.ids import parse_id
from fleetwatch.queries import scoped
from fleetwatch.registry import REFERENCES, to_node
from fleetwatch.types import Node


@strawberry.type
class MutationError:
    code: ErrorCode
    message: str
    field: str | None = None


@strawberry.type
class MutationResult:
    node: Node | None = None
    errors: list[MutationError] = strawberry.field(default_factory=list)
    deleted_id: strawberry.ID | None = None


@strawberry.type
class DispatchItem:
    id: strawberry.ID
    node: Node | None
    errors: list[MutationError]


@strawberry.type
class BulkDispatchResult:
    results: list[DispatchItem]


TRANSITIONS: dict[str, frozenset[str]] = {
    "planned": frozenset({"dispatched", "cancelled"}),
    "dispatched": frozenset({"in_transit", "delayed", "cancelled"}),
    "in_transit": frozenset({"delivered", "delayed", "cancelled"}),
    "delayed": frozenset({"in_transit", "delivered", "cancelled"}),
    "delivered": frozenset(),
    "cancelled": frozenset(),
}


def failure(code: ErrorCode, message: str, field: str | None = None) -> MutationResult:
    return MutationResult(
        errors=[MutationError(code=code, message=message, field=field)]
    )


class Rejected(Exception):
    def __init__(self, result: MutationResult) -> None:
        self.result = result


def reject(code: ErrorCode, message: str, field: str | None = None) -> Never:
    raise Rejected(failure(code, message, field))


def input_values(model: type[models.Base], data: Any) -> dict[str, Any]:
    values: dict[str, Any] = {}
    for field in dataclasses.fields(data):
        value = getattr(data, field.name)
        if value is strawberry.UNSET:
            continue
        if isinstance(value, Enum):
            value = value.value
        if value is not None and field.name in REFERENCES[model.__name__]:
            value = parse_id(value, REFERENCES[model.__name__][field.name])[1]
        if isinstance(value, list):
            if len(value) > 100:
                raise ValueError("Arrays are limited to 100 items")
            value = [
                dataclasses.asdict(v)
                if dataclasses.is_dataclass(v) and not isinstance(v, type)
                else v
                for v in value
            ]
        values[field.name] = value
    return values


async def validate(context: Context, row: models.Base) -> None:
    for column in row.__table__.columns:
        if column.key in ("id", "position"):
            continue
        value = getattr(row, column.key)
        if value is None and not column.nullable:
            raise ValueError(f"{column.key} is required")
        if isinstance(value, str) and (not value.strip() or len(value) > 4000):
            raise ValueError(f"{column.key} must contain 1 to 4000 characters")
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError(f"{column.key} must be finite")
        if isinstance(value, datetime) and value.tzinfo is None:
            raise ValueError(f"{column.key} requires a timezone")
    if isinstance(row, models.Region):
        if row.id is not None and row.parent_id == row.id:
            raise ValueError("A region cannot be its own parent")
        required = {"country": None, "region": "country", "depot": "region"}[row.kind]
        if required is None:
            if row.parent_id is not None:
                raise ValueError("Countries cannot have a parent")
        else:
            parent = await context.session.get(
                models.Region,
                row.parent_id,
                with_for_update=True,
                populate_existing=True,
            )
            if parent is None or parent.kind != required:
                raise ValueError(f"{row.kind} requires a {required} parent")
        if row.id is not None:
            child_kinds = set(
                (
                    await context.session.scalars(
                        select(models.Region.kind).where(
                            models.Region.parent_id == row.id
                        )
                    )
                ).all()
            )
            expected = {"country": "region", "region": "depot", "depot": None}[row.kind]
            if child_kinds - {expected}:
                raise ValueError("Region kind conflicts with its children")
            if (
                row.kind != "depot"
                and await context.session.scalar(
                    select(models.Depot.id)
                    .where(models.Depot.region_id == row.id)
                    .limit(1)
                )
                is not None
            ):
                raise ValueError("Region is referenced by a depot")
    if isinstance(row, models.Depot):
        region = await context.session.get(
            models.Region, row.region_id, with_for_update=True, populate_existing=True
        )
        if region is None or region.kind != "depot":
            raise ValueError("Depot requires a depot region")
    if isinstance(row, models.Driver):
        if not row.license_classes or any(
            v
            not in {
                "AM",
                "A1",
                "A2",
                "A",
                "B",
                "BE",
                "C1",
                "C1E",
                "C",
                "CE",
                "D1",
                "D1E",
                "D",
                "DE",
            }
            for v in row.license_classes
        ):
            raise ValueError("Valid driving license classes are required")
        if any(
            not p.startswith("+") or not p[1:].isdigit() or not 8 <= len(p) <= 16
            for p in row.phones
        ):
            raise ValueError("Phones must use international format")
        for cert in row.certifications:
            if not cert["name"].strip():
                raise ValueError("Certification name is required")
            date.fromisoformat(cert["expires_at"])


async def create(
    context: Context, model: type[models.Base], data: Any
) -> MutationResult:
    if not context.principal.dispatcher:
        return failure(ErrorCode.FORBIDDEN, "Dispatcher role required")
    try:
        async with context.session.begin_nested():
            row = model(**input_values(model, data))
            if isinstance(row, models.Trip) and row.status != "planned":
                reject(ErrorCode.VALIDATION, "New trips must be planned", "status")
            await validate(context, row)
            context.session.add(row)
            await context.session.flush()
            result = MutationResult(node=to_node(row))
        await context.session.commit()
        return result
    except Rejected as error:
        return error.result
    except (ValueError, GraphQLError) as error:
        return failure(ErrorCode.VALIDATION, str(error))
    except IntegrityError:
        return failure(
            ErrorCode.CONFLICT,
            "Record violates a reference, unique or value constraint",
        )


async def change(
    context: Context, model: type[models.Base], value: str, data: Any = None
) -> MutationResult:
    if not context.principal.dispatcher:
        return failure(ErrorCode.FORBIDDEN, "Dispatcher role required")
    try:
        _, row_id = parse_id(value, model.__name__)
        async with context.session.begin_nested():
            row = await context.session.get(
                model, row_id, with_for_update=True, populate_existing=True
            )
            if row is None:
                reject(ErrorCode.NOT_FOUND, "Record not found")
            values = input_values(model, data) if data is not None else {}
            if isinstance(row, models.Trip) and row.status in {
                "dispatched",
                "in_transit",
                "delayed",
            }:
                if data is None or any(
                    key in values and values[key] != getattr(row, key)
                    for key in ("driver_id", "vehicle_id", "route_id")
                ):
                    reject(
                        ErrorCode.CONFLICT,
                        "Cancel the active trip before reassigning or deleting it",
                    )
            if (
                isinstance(row, models.Vehicle)
                and values.get("status", row.status) != "on_route"
            ):
                active = await context.session.scalar(
                    select(models.Trip.id)
                    .where(
                        models.Trip.vehicle_id == row.id,
                        models.Trip.status.in_(["dispatched", "in_transit", "delayed"]),
                    )
                    .limit(1)
                )
                if active is not None:
                    reject(
                        ErrorCode.CONFLICT,
                        "An active trip requires the vehicle to remain on_route",
                    )
            if data is None:
                await context.session.delete(row)
                await context.session.flush()
                result = MutationResult(deleted_id=strawberry.ID(value))
            else:
                for key, field_value in values.items():
                    setattr(row, key, field_value)
                with context.session.no_autoflush:
                    await validate(context, row)
                await context.session.flush()
                result = MutationResult(node=to_node(row))
        await context.session.commit()
        return result
    except Rejected as error:
        return error.result
    except (ValueError, GraphQLError) as error:
        return failure(ErrorCode.VALIDATION, str(error))
    except IntegrityError:
        return failure(
            ErrorCode.CONFLICT,
            "Record violates a reference, unique or value constraint",
        )


async def transition(
    context: Context, value: str, status: TripStatus
) -> MutationResult:
    if not (
        context.principal.dispatcher
        or "driver" in context.principal.roles
        and not context.principal.unrestricted
    ):
        return failure(ErrorCode.FORBIDDEN, "Dispatcher or driver role required")
    try:
        _, row_id = parse_id(value, "Trip")
        async with context.session.begin_nested():
            trip = await context.session.scalar(
                scoped(context, models.Trip)
                .where(models.Trip.id == row_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
            if trip is None:
                reject(ErrorCode.NOT_FOUND, "Trip not found")
            if status.value not in TRANSITIONS[trip.status]:
                reject(
                    ErrorCode.INVALID_TRANSITION,
                    f"Cannot change {trip.status} to {status.value}",
                    "status",
                )
            vehicle = await context.session.get(
                models.Vehicle,
                trip.vehicle_id,
                with_for_update=True,
                populate_existing=True,
            )
            if vehicle is None:
                reject(ErrorCode.CONFLICT, "Vehicle is missing")
            if status is TripStatus.DISPATCHED:
                await context.session.get(
                    models.Driver, trip.driver_id, with_for_update=True
                )
                active = await context.session.scalar(
                    select(models.Trip.id)
                    .where(
                        models.Trip.id != trip.id,
                        models.Trip.status.in_(["dispatched", "in_transit", "delayed"]),
                        or_(
                            models.Trip.driver_id == trip.driver_id,
                            models.Trip.vehicle_id == trip.vehicle_id,
                        ),
                    )
                    .limit(1)
                )
                if vehicle.status != "available" or active is not None:
                    reject(ErrorCode.CONFLICT, "Vehicle or driver is unavailable")
                vehicle.status = "on_route"
            now = datetime.now(UTC)
            if (
                status in (TripStatus.IN_TRANSIT, TripStatus.DELIVERED)
                and trip.actual_start is None
            ):
                trip.actual_start = now
            if status is TripStatus.DELIVERED:
                trip.actual_end = now
                await context.session.execute(
                    update(models.Shipment)
                    .where(models.Shipment.trip_id == trip.id)
                    .values(delivered_at=now)
                )
            if (
                status in (TripStatus.DELIVERED, TripStatus.CANCELLED)
                and trip.status != "planned"
            ):
                vehicle.status = "available"
            trip.status = status.value
            await context.session.flush()
            result = MutationResult(node=to_node(trip))
        await context.session.commit()
        return result
    except Rejected as error:
        return error.result
    except GraphQLError as error:
        return failure(ErrorCode.VALIDATION, error.message)
    except IntegrityError:
        return failure(ErrorCode.CONFLICT, "Trip violates a data constraint")


async def bulk_dispatch(
    context: Context, ids: list[strawberry.ID]
) -> BulkDispatchResult:
    if len(ids) > 100:
        raise GraphQLError("Bulk dispatch is limited to 100 trips")
    results: list[DispatchItem] = []
    for value in ids:
        result = (
            await transition(context, value, TripStatus.DISPATCHED)
            if context.principal.dispatcher
            else failure(ErrorCode.FORBIDDEN, "Dispatcher role required")
        )
        results.append(DispatchItem(id=value, node=result.node, errors=result.errors))
    return BulkDispatchResult(results=results)
