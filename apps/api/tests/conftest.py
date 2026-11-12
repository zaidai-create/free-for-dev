import json
import os
import time
from collections.abc import Iterator

import jwt
import pytest
import respx
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

SUPABASE_URL = "http://supabase.test"
ISSUER = f"{SUPABASE_URL}/auth/v1"
PUBLISHABLE_KEY = "sb_publishable_test"
USER_ID = "00000000-0000-0000-0000-0000000000a2"
KID = "test-key-1"

os.environ["SUPABASE_URL"] = SUPABASE_URL
os.environ["SUPABASE_PUBLISHABLE_KEY"] = PUBLISHABLE_KEY
os.environ["ENVIRONMENT"] = "test"
os.environ.pop("SUPABASE_JWT_SECRET", None)

from app.auth import _jwks_client  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture(scope="session")
def signing_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="session")
def jwks(signing_key: ec.EllipticCurvePrivateKey) -> dict:
    jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(signing_key.public_key()))
    return {"keys": [{**jwk, "kid": KID, "alg": "ES256", "use": "sig"}]}


@pytest.fixture
def make_token(signing_key: ec.EllipticCurvePrivateKey):
    def _make(**overrides) -> str:
        claims = {
            "sub": USER_ID,
            "aud": "authenticated",
            "iss": ISSUER,
            "role": "authenticated",
            "email": "accountant@firm.test",
            "aal": "aal1",
            "exp": int(time.time()) + 600,
        }
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not None}
        return jwt.encode(claims, signing_key, algorithm="ES256", headers={"kid": KID})

    return _make


@pytest.fixture
def supabase(jwks: dict, monkeypatch: pytest.MonkeyPatch) -> Iterator[respx.MockRouter]:
    get_settings.cache_clear()
    _jwks_client.cache_clear()
    # PyJWT fetches signing keys with urllib, which respx does not intercept.
    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", lambda self: jwks)
    with respx.mock(assert_all_called=False) as router:
        yield router


@pytest.fixture
def client(supabase: respx.MockRouter) -> TestClient:
    return TestClient(create_app())


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
