import base64
import binascii
import json
import math
from datetime import datetime
from typing import Any, TypeVar, cast

import strawberry
from graphql import GraphQLError
from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import InstrumentedAttribute
from sqlalchemy.sql import Select

from fleetwatch.context import Context
from fleetwatch.models import Base

T = TypeVar("T")


@strawberry.type
class PageInfo:
    has_next_page: bool
    has_previous_page: bool
    start_cursor: str | None
    end_cursor: str | None


@strawberry.type
class Edge[T]:
    node: T
    cursor: str


@strawberry.type
class Connection[T]:
    edges: list[Edge[T]]
    page_info: PageInfo
    total_count: int


def encode_cursor(scope: str, value: object, row_id: int) -> str:
    raw = json.dumps([1, scope, value, row_id], default=str, separators=(",", ":"))
    return base64.b64encode(raw.encode()).decode()


def decode_cursor[T](cursor: str, scope: str, value_type: type[T]) -> tuple[T, int]:
    try:
        if len(cursor) > 4096:
            raise ValueError
        version, saved_scope, value, row_id = json.loads(
            base64.b64decode(cursor, validate=True)
        )
        if (
            version != 1
            or scope != saved_scope
            or type(row_id) is not int
            or row_id < 1
        ):
            raise ValueError
        if value_type is datetime:
            parsed = datetime.fromisoformat(value)
            if parsed.tzinfo is None:
                raise ValueError
            return cast(T, parsed), row_id
        if type(value) is not value_type:
            raise ValueError
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError
        return value, row_id
    except (ValueError, TypeError, UnicodeError, binascii.Error) as error:
        raise GraphQLError("Cursor is invalid for this query") from error


def pagination_args(
    first: int | None, last: int | None, after: str | None, before: str | None
) -> tuple[int, bool]:
    if first is not None and last is not None:
        raise GraphQLError("Use either first or last")
    backwards = last is not None
    if (backwards and after is not None) or (not backwards and before is not None):
        raise GraphQLError("Use first/after or last/before")
    limit = last if backwards else first
    if limit is None:
        limit = 25
    if not 1 <= limit <= 100:
        raise GraphQLError("Page size must be between 1 and 100")
    return limit, backwards


async def paginate(
    context: Context,
    statement: Select[Base],
    column: InstrumentedAttribute[Any],
    descending: bool,
    scope: str,
    first: int | None,
    after: str | None,
    last: int | None,
    before: str | None,
    tie_column: InstrumentedAttribute[Any] | None = None,
) -> Connection[Any]:
    from fleetwatch.registry import to_node

    limit, backwards = pagination_args(first, last, after, before)
    model = statement.column_descriptions[0]["entity"]
    tie = tie_column if tie_column is not None else model.id
    key = tuple_(column, tie)
    cursor = before if backwards else after
    window = statement
    if cursor is not None:
        value, row_id = decode_cursor(cursor, scope, column.type.python_type)
        window = window.where(
            key < (value, row_id) if descending != backwards else key > (value, row_id)
        )
    reverse = descending != backwards
    window = window.order_by(
        column.desc() if reverse else column.asc(),
        tie.desc() if reverse else tie.asc(),
    ).limit(limit + 1)
    session = context.session
    total = await session.scalar(select(func.count()).select_from(statement.subquery()))
    rows = list((await session.scalars(window)).all())[:limit]
    if backwards:
        rows.reverse()
    edges = [
        Edge(
            node=to_node(row),
            cursor=encode_cursor(
                scope, getattr(row, column.key), getattr(row, tie.key)
            ),
        )
        for row in rows
    ]
    has_previous = False
    has_next = False
    if rows:
        low = (getattr(rows[0], column.key), getattr(rows[0], tie.key))
        high = (getattr(rows[-1], column.key), getattr(rows[-1], tie.key))
        has_previous = bool(
            await session.scalar(
                select(statement.where(key > low if descending else key < low).exists())
            )
        )
        has_next = bool(
            await session.scalar(
                select(
                    statement.where(key < high if descending else key > high).exists()
                )
            )
        )
    elif cursor is not None:
        value, row_id = decode_cursor(cursor, scope, column.type.python_type)
        bound = (value, row_id)
        if backwards:
            has_next = bool(
                await session.scalar(
                    select(
                        statement.where(
                            key <= bound if descending else key >= bound
                        ).exists()
                    )
                )
            )
        else:
            has_previous = bool(
                await session.scalar(
                    select(
                        statement.where(
                            key >= bound if descending else key <= bound
                        ).exists()
                    )
                )
            )
    return Connection(
        edges=edges,
        total_count=total or 0,
        page_info=PageInfo(
            has_next_page=has_next,
            has_previous_page=has_previous,
            start_cursor=edges[0].cursor if edges else None,
            end_cursor=edges[-1].cursor if edges else None,
        ),
    )
