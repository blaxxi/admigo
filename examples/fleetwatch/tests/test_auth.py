from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException

from fleetwatch.auth import Principal, decode_token


def token_for(key: rsa.RSAPrivateKey, **changes: object) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": "driver-001",
        "iss": "http://localhost:8082/realms/fleetwatch",
        "aud": "fleetwatch-api",
        "iat": now,
        "exp": now + timedelta(minutes=5),
        "realm_access": {"roles": ["driver"]},
    }
    claims.update(changes)
    return jwt.encode(claims, key, algorithm="RS256")


def test_verified_roles_and_subject() -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    principal = decode_token(token_for(key), key.public_key())
    assert principal == Principal(subject="driver-001", roles=frozenset({"driver"}))


@pytest.mark.parametrize(
    "changes",
    [
        {"iss": "https://untrusted.example"},
        {"aud": "other-api"},
        {"exp": datetime(2020, 1, 1, tzinfo=UTC)},
        {"nbf": datetime.now(UTC) + timedelta(hours=1)},
        {"sub": ""},
        {"realm_access": {"roles": ["unknown"]}},
    ],
)
def test_invalid_claims_are_rejected(changes: dict[str, object]) -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    with pytest.raises(HTTPException):
        decode_token(token_for(key, **changes), key.public_key())


def test_wrong_signature_is_rejected() -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    wrong_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    with pytest.raises(HTTPException):
        decode_token(token_for(key), wrong_key.public_key())


def test_unsigned_token_is_rejected() -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = jwt.encode({"sub": "driver-001"}, key="", algorithm="none")
    with pytest.raises(HTTPException):
        decode_token(token, key.public_key())
