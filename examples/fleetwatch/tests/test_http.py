import os
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from fleetwatch.app import app, get_context
from fleetwatch.auth import authenticate
from fleetwatch.context import Context


@pytest.fixture
async def client(session: AsyncSession) -> AsyncIterator[httpx.AsyncClient]:
    async def context(request: Request) -> Context:
        return Context(session, await authenticate(request))

    app.dependency_overrides[get_context] = context
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as value:
        yield value
    app.dependency_overrides.clear()


async def access_token(username: str) -> str:
    issuer = os.getenv("TEST_OIDC_ISSUER", "http://localhost:8082/realms/fleetwatch")
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{issuer}/protocol/openid-connect/token",
            data={
                "grant_type": "password",
                "client_id": "fleetwatch-cli",
                "username": username,
                "password": "fleetwatch-demo",
            },
        )
    response.raise_for_status()
    return str(response.json()["access_token"])


@pytest.mark.parametrize("role", ["dispatcher", "driver", "auditor"])
async def test_real_keycloak_tokens(
    client: httpx.AsyncClient, sample: dict[str, Any], role: str
) -> None:
    token = await access_token(role)
    response = await client.post(
        "/graphql",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "query": "{trips{totalCount} vehicles(first:1){edges{node{id}}} __schema{queryType{name}}}"
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert "errors" not in body
    assert body["data"]["trips"]["totalCount"] == (5 if role == "driver" else 9)
    assert body["data"]["__schema"]["queryType"]["name"] == "Query"


@pytest.mark.parametrize("authorization", [None, "Bearer invalid", "Basic invalid"])
async def test_http_rejects_missing_and_bad_tokens(
    client: httpx.AsyncClient, authorization: str | None
) -> None:
    response = await client.post(
        "/graphql",
        headers={"Authorization": authorization} if authorization else {},
        json={"query": "{trips{totalCount}}"},
    )
    assert response.status_code == 401
