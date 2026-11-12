"""Verifies the Supabase access token on every request.

The API never trusts a user id sent in a body or header. Identity comes only from a token
whose signature, issuer, audience and expiry all check out. The same token is then passed on
to the database, so row level security decides what the caller can touch.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

ASYMMETRIC_ALGORITHMS = ("ES256", "RS256")
AUDIENCE = "authenticated"

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthUser:
    id: str
    email: str | None
    assurance_level: str
    token: str


@lru_cache
def _jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=600)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def verify_token(token: str, settings: Settings) -> AuthUser:
    try:
        algorithm = jwt.get_unverified_header(token).get("alg")
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid token") from exc

    # The key type is chosen from the algorithm, and each algorithm is only accepted with its
    # own kind of key. That closes the door on "alg: none" and on signing an HS256 token with
    # a public key.
    if algorithm in ASYMMETRIC_ALGORITHMS:
        try:
            key = _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token).key
        except jwt.PyJWTError as exc:
            raise _unauthorized("Invalid token") from exc
        algorithms = list(ASYMMETRIC_ALGORITHMS)
    elif algorithm == "HS256" and settings.supabase_jwt_secret is not None:
        key = settings.supabase_jwt_secret.get_secret_value()
        algorithms = ["HS256"]
    else:
        raise _unauthorized("Invalid token")

    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=algorithms,
            audience=AUDIENCE,
            issuer=settings.issuer,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Token expired") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid token") from exc

    if claims.get("role") != "authenticated":
        raise _unauthorized("Invalid token")

    return AuthUser(
        id=claims["sub"],
        email=claims.get("email"),
        assurance_level=claims.get("aal", "aal1"),
        token=token,
    )


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Sign in required")
    return verify_token(credentials.credentials, settings)


CurrentUser = Annotated[AuthUser, Depends(current_user)]
