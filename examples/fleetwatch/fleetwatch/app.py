from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI
from sqlalchemy import text
from strawberry.fastapi import GraphQLRouter

from fleetwatch.auth import Principal, authenticate
from fleetwatch.context import Context
from fleetwatch.db import engine, session_factory
from fleetwatch.schema import schema


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    yield
    await engine.dispose()


async def get_context(
    principal: Annotated[Principal, Depends(authenticate)],
) -> AsyncIterator[Context]:
    async with session_factory() as session:
        yield Context(session, principal)


app = FastAPI(title="Fleetwatch", lifespan=lifespan)
app.include_router(GraphQLRouter(schema, context_getter=get_context), prefix="/graphql")


@app.get("/health")
async def health() -> dict[str, str]:
    async with engine.connect() as connection:
        await connection.execute(text("SELECT 1"))
    return {"status": "ok"}
