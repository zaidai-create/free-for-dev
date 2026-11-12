import base64
import hashlib
import hmac
import json
import time

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import Response

from tests.conftest import KID, SUPABASE_URL, USER_ID, auth

REST = f"{SUPABASE_URL}/rest/v1"


def _mock_me(supabase):
    supabase.get(f"{REST}/profiles").mock(
        return_value=Response(
            200,
            json=[
                {
                    "id": USER_ID,
                    "email": "accountant@firm.test",
                    "full_name": "Bilal Ahmed",
                    "firm_role": "staff",
                    "is_active": True,
                }
            ],
        )
    )
    supabase.get(f"{REST}/client_members").mock(return_value=Response(200, json=[]))


def test_health_needs_no_token(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_no_token_is_rejected(client):
    response = client.get("/v1/me")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_valid_token_is_accepted(client, supabase, make_token):
    _mock_me(supabase)
    response = client.get("/v1/me", headers=auth(make_token()))
    assert response.status_code == 200
    assert response.json()["profile"]["full_name"] == "Bilal Ahmed"
    assert response.json()["assurance_level"] == "aal1"


def test_expired_token_is_rejected(client, make_token):
    response = client.get("/v1/me", headers=auth(make_token(exp=int(time.time()) - 60)))
    assert response.status_code == 401
    assert response.json()["detail"] == "Token expired"


def test_wrong_audience_is_rejected(client, make_token):
    assert client.get("/v1/me", headers=auth(make_token(aud="anon"))).status_code == 401


def test_wrong_issuer_is_rejected(client, make_token):
    token = make_token(iss="https://evil.example/auth/v1")
    assert client.get("/v1/me", headers=auth(token)).status_code == 401


def test_service_role_token_is_not_a_user(client, make_token):
    assert client.get("/v1/me", headers=auth(make_token(role="service_role"))).status_code == 401


def test_token_without_subject_is_rejected(client, make_token):
    assert client.get("/v1/me", headers=auth(make_token(sub=None))).status_code == 401


def test_token_signed_by_another_key_is_rejected(client, make_token):
    other = ec.generate_private_key(ec.SECP256R1())
    claims = jwt.decode(make_token(), options={"verify_signature": False})
    forged = jwt.encode(claims, other, algorithm="ES256", headers={"kid": KID})
    assert client.get("/v1/me", headers=auth(forged)).status_code == 401


def test_unsigned_token_is_rejected(client, make_token):
    claims = jwt.decode(make_token(), options={"verify_signature": False})
    unsigned = jwt.encode(claims, key=None, algorithm="none")
    assert client.get("/v1/me", headers=auth(unsigned)).status_code == 401


def test_hs256_token_signed_with_the_public_key_is_rejected(client, make_token, signing_key):
    # Classic algorithm-confusion attack: use the published public key as an HMAC secret.
    public_pem = signing_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    claims = jwt.decode(make_token(), options={"verify_signature": False})

    def b64(data: bytes) -> bytes:
        return base64.urlsafe_b64encode(data).rstrip(b"=")

    header = b64(json.dumps({"alg": "HS256", "typ": "JWT", "kid": KID}).encode())
    signing_input = header + b"." + b64(json.dumps(claims).encode())
    signature = b64(hmac.new(public_pem, signing_input, hashlib.sha256).digest())
    forged = (signing_input + b"." + signature).decode()
    assert client.get("/v1/me", headers=auth(forged)).status_code == 401


def test_inactive_account_is_refused(client, supabase, make_token):
    supabase.get(f"{REST}/profiles").mock(
        return_value=Response(
            200,
            json=[
                {
                    "id": USER_ID,
                    "email": "x@firm.test",
                    "full_name": "X",
                    "firm_role": "staff",
                    "is_active": False,
                }
            ],
        )
    )
    assert client.get("/v1/me", headers=auth(make_token())).status_code == 403
