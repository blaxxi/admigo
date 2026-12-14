import asyncio

from sqlalchemy.ext.asyncio import AsyncSession
from strawberry.fastapi import BaseContext
from strawberry.types import Info as StrawberryInfo

from fleetwatch.auth import Principal


class Context(BaseContext):
    def __init__(self, session: AsyncSession, principal: Principal) -> None:
        super().__init__()
        self.lock = asyncio.Lock()
        self.session = session
        self.principal = principal


Info = StrawberryInfo[Context, None]
