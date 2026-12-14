from collections.abc import Callable
from typing import Any, cast

import strawberry
from strawberry.extensions import FieldExtension

from fleetwatch.context import Info


class SerialDatabase(FieldExtension):
    async def resolve_async(
        self,
        next_: Callable[..., Any],
        source: Any,
        info: Info,
        **kwargs: Any,
    ) -> Any:
        async with info.context.lock:
            return await next_(source, info, **kwargs)


def database_field[F: Callable[..., Any]](resolver: F) -> F:
    return cast(F, strawberry.field(resolver=resolver, extensions=[SerialDatabase()]))
