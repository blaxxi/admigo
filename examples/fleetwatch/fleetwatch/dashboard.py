import hashlib
from datetime import UTC, date, datetime, timedelta
from typing import TypeVar

import strawberry
from graphql import GraphQLError
from sqlalchemy import and_, func, or_, select

from fleetwatch import models
from fleetwatch.context import Context, Info
from fleetwatch.enums import TripStatus
from fleetwatch.extensions import database_field
from fleetwatch.ids import global_id
from fleetwatch.pagination import (
    Connection,
    Edge,
    PageInfo,
    decode_cursor,
    encode_cursor,
    pagination_args,
)
from fleetwatch.queries import forbidden

T = TypeVar("T")


@strawberry.type
class DashboardSummary:
    delivered_trips: int
    on_time_percentage: float
    sla_breaches: int


@strawberry.type
class DailyTripCount:
    day: date
    status: TripStatus
    count: int


@strawberry.type
class VehicleFuel:
    vehicle_id: strawberry.ID
    litres: float


@strawberry.type
class HeatmapCount:
    hour: int
    weekday: int
    count: int


def window(context: Context, start: datetime, end: datetime) -> None:
    if not context.principal.unrestricted:
        raise forbidden()
    if (
        start.tzinfo is None
        or end.tzinfo is None
        or not timedelta(0) < end - start <= timedelta(days=366)
    ):
        raise GraphQLError("Use a timezone-aware range of at most 366 days")


def grouped_page[T](
    context: Context,
    name: str,
    start: datetime,
    end: datetime,
    rows: list[tuple[str, T]],
    first: int | None,
    after: str | None,
    last: int | None,
    before: str | None,
) -> Connection[T]:
    limit, backwards = pagination_args(first, last, after, before)
    scope = hashlib.sha256(
        f"{name}:{start}:{end}:{context.principal.subject}:{sorted(context.principal.roles)}".encode()
    ).hexdigest()
    rows.sort(key=lambda r: r[0])
    cursor = before if backwards else after
    selected = rows
    if cursor is not None:
        key, _ = decode_cursor(cursor, scope, str)
        selected = (
            [row for row in rows if row[0] < key]
            if backwards
            else [row for row in rows if row[0] > key]
        )
    selected = selected[-limit:] if backwards else selected[:limit]
    edges = [
        Edge(node=row, cursor=encode_cursor(scope, key, 1)) for key, row in selected
    ]
    return Connection(
        edges=edges,
        total_count=len(rows),
        page_info=PageInfo(
            has_previous_page=bool(selected and rows[0][0] < selected[0][0])
            or bool(not selected and cursor and not backwards and rows),
            has_next_page=bool(selected and rows[-1][0] > selected[-1][0])
            or bool(not selected and cursor and backwards and rows),
            start_cursor=edges[0].cursor if edges else None,
            end_cursor=edges[-1].cursor if edges else None,
        ),
    )


@strawberry.type
class DashboardQueries:
    @database_field
    async def dashboard(
        self, info: Info, start: datetime, end: datetime, as_of: datetime | None = None
    ) -> DashboardSummary:
        window(info.context, start, end)
        as_of = as_of or datetime.now(UTC)
        if as_of.tzinfo is None:
            raise GraphQLError("asOf requires a timezone")
        trip = models.Trip
        delivered, on_time = (
            await info.context.session.execute(
                select(
                    func.count(),
                    func.count().filter(trip.actual_end <= trip.scheduled_end),
                ).where(
                    trip.status == "delivered",
                    trip.scheduled_start >= start,
                    trip.scheduled_start < end,
                )
            )
        ).one()
        shipment = models.Shipment
        breaches = await info.context.session.scalar(
            select(func.count())
            .select_from(shipment)
            .join(trip, trip.id == shipment.trip_id)
            .where(
                trip.status != "cancelled",
                shipment.sla_deadline >= start,
                shipment.sla_deadline < end,
                or_(
                    shipment.delivered_at > shipment.sla_deadline,
                    and_(
                        shipment.delivered_at.is_(None), shipment.sla_deadline < as_of
                    ),
                ),
            )
        )
        return DashboardSummary(
            delivered_trips=delivered,
            on_time_percentage=100.0 * on_time / delivered if delivered else 0.0,
            sla_breaches=breaches or 0,
        )

    @database_field
    async def trips_by_status_per_day(
        self,
        info: Info,
        start: datetime,
        end: datetime,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[DailyTripCount]:
        window(info.context, start, end)
        trip = models.Trip
        day = func.date(func.timezone("UTC", trip.scheduled_start))
        result = await info.context.session.execute(
            select(day, trip.status, func.count())
            .where(trip.scheduled_start >= start, trip.scheduled_start < end)
            .group_by(day, trip.status)
        )
        rows = [
            (f"{d}:{s}", DailyTripCount(day=d, status=TripStatus(s), count=c))
            for d, s, c in result
        ]
        return grouped_page(
            info.context, "daily", start, end, rows, first, after, last, before
        )

    @database_field
    async def fuel_per_vehicle(
        self,
        info: Info,
        start: datetime,
        end: datetime,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[VehicleFuel]:
        window(info.context, start, end)
        point = models.TelemetryPoint
        result = await info.context.session.execute(
            select(point.vehicle_id, func.sum(point.fuel))
            .where(point.ts >= start, point.ts < end)
            .group_by(point.vehicle_id)
        )
        rows = [
            (f"{v:020}", VehicleFuel(vehicle_id=global_id("Vehicle", v), litres=litres))
            for v, litres in result
        ]
        return grouped_page(
            info.context, "fuel", start, end, rows, first, after, last, before
        )

    @database_field
    async def activity_heatmap(
        self,
        info: Info,
        start: datetime,
        end: datetime,
        first: int | None = None,
        after: str | None = None,
        last: int | None = None,
        before: str | None = None,
    ) -> Connection[HeatmapCount]:
        window(info.context, start, end)
        point = models.TelemetryPoint
        utc = func.timezone("UTC", point.ts)
        hour, weekday = func.extract("hour", utc), func.extract("isodow", utc)
        result = await info.context.session.execute(
            select(hour, weekday, func.count())
            .where(point.ts >= start, point.ts < end)
            .group_by(hour, weekday)
        )
        rows = [
            (
                f"{int(w)}:{int(h):02}",
                HeatmapCount(hour=int(h), weekday=int(w), count=c),
            )
            for h, w, c in result
        ]
        return grouped_page(
            info.context, "heatmap", start, end, rows, first, after, last, before
        )
