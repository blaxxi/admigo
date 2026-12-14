import asyncio
import os
from dataclasses import dataclass
from functools import lru_cache

import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from fastapi import HTTPException, Request
from jwt import PyJWKClient


@dataclass(frozen=True)
class Principal:
    subject: str
    roles: frozenset[str]

    @property
    def dispatcher(self) -> bool:
        return "dispatcher" in self.roles

    @property
    def unrestricted(self) -> bool:
        return bool(self.roles & {"dispatcher", "auditor"})


def issuer() -> str:
    return os.getenv("OIDC_ISSUER", "http://localhost:8082/realms/fleetwatch")


def decode_token(token: str, key: RSAPublicKey) -> Principal:
    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=os.getenv("OIDC_AUDIENCE", "fleetwatch-api"),
            issuer=issuer(),
            options={"require": ["exp", "iat", "sub", "iss", "aud"]},
        )
        subject = claims["sub"]
        realm_access = claims.get("realm_access", {})
        raw_roles = realm_access.get("roles", [])
        if not isinstance(raw_roles, list) or not all(
            isinstance(role, str) for role in raw_roles
        ):
            raise ValueError("Invalid roles")
        roles = frozenset(raw_roles) & {"dispatcher", "driver", "auditor"}
        if not isinstance(subject, str) or not subject or not roles:
            raise ValueError("Missing subject or role")
        return Principal(subject=subject, roles=roles)
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError) as error:
        raise HTTPException(status_code=401, detail="Invalid access token") from error


@lru_cache(maxsize=1)
def jwks_client() -> PyJWKClient:
    return PyJWKClient(
        os.getenv("OIDC_JWKS_URL", f"{issuer()}/protocol/openid-connect/certs"),
        cache_jwk_set=True,
        lifespan=300,
        timeout=5,
    )


async def authenticate(request: Request) -> Principal:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=401,
            detail="Bearer token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        signing_key = await asyncio.to_thread(
            jwks_client().get_signing_key_from_jwt, token
        )
        key = signing_key.key
        if not isinstance(key, RSAPublicKey):
            raise ValueError("RSA signing key required")
        return decode_token(token, key)
    except (jwt.PyJWTError, ValueError) as error:
        raise HTTPException(status_code=401, detail="Invalid access token") from error
