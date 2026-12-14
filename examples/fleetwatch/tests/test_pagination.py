from datetime import UTC, datetime

import pytest
from graphql import GraphQLError

from fleetwatch.pagination import decode_cursor, encode_cursor, pagination_args


def test_cursor_round_trip_carries_sort_value_and_unique_id() -> None:
    timestamp = datetime(2026, 10, 31, tzinfo=UTC)
    cursor = encode_cursor("trips:scheduled_start:asc:scope", timestamp, 17)
    assert decode_cursor(cursor, "trips:scheduled_start:asc:scope", datetime) == (
        timestamp,
        17,
    )


def test_cursor_cannot_be_reused_for_different_order_or_scope() -> None:
    cursor = encode_cursor("vehicles:id:asc:dispatcher", 5, 5)
    with pytest.raises(GraphQLError, match="Cursor"):
        decode_cursor(cursor, "vehicles:id:asc:driver-001", int)


@pytest.mark.parametrize("cursor", ["broken", "e30=", "WzFd", "////"])
def test_invalid_cursor_is_rejected(cursor: str) -> None:
    with pytest.raises(GraphQLError, match="Cursor"):
        decode_cursor(cursor, "vehicles:id:asc", int)


@pytest.mark.parametrize(
    ("first", "last", "after", "before"),
    [
        (0, None, None, None),
        (101, None, None, None),
        (1, 1, None, None),
        (None, -1, None, None),
        (1, None, None, "cursor"),
        (None, 1, "cursor", None),
    ],
)
def test_invalid_windows_rejected(
    first: int | None, last: int | None, after: str | None, before: str | None
) -> None:
    with pytest.raises(GraphQLError):
        pagination_args(first, last, after, before)
