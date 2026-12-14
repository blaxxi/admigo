import base64
import binascii

import strawberry
from graphql import GraphQLError


def global_id(type_name: str, value: int) -> strawberry.ID:
    return strawberry.ID(base64.b64encode(f"{type_name}:{value}".encode()).decode())


def parse_id(value: str, expected: str | None = None) -> tuple[str, int]:
    try:
        name, raw_id = base64.b64decode(value, validate=True).decode().split(":", 1)
        number = int(raw_id)
        if not name or number < 1 or (expected is not None and name != expected):
            raise ValueError
        return name, number
    except (ValueError, UnicodeError, binascii.Error) as error:
        raise GraphQLError(
            "Invalid global ID", extensions={"code": "BAD_USER_INPUT"}
        ) from error
