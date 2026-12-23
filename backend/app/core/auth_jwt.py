"""
JWT Authentication Module

Implements Supabase JWT token validation and user authentication for the API.
This module provides secure user authentication by validating JWT tokens issued by Supabase.

Author: Juddges Backend Team
Date: 2025-10-11
"""

import asyncio
import os
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from loguru import logger
from supabase import Client, create_client
from supabase.client import ClientOptions

# Security scheme for Bearer token authentication
security = HTTPBearer()


# Global Supabase clients (separate from user-specific clients)
_admin_supabase_client: Client | None = None


def get_admin_supabase_client() -> Client:
    """
    Get Supabase admin client with service role key.

    Use this ONLY for admin operations that should bypass RLS.
    For user operations, use get_user_supabase_client() instead.

    Returns:
        Client: Supabase client with service role access

    Raises:
        ValueError: If required environment variables are not set
    """
    global _admin_supabase_client

    if _admin_supabase_client is None:
        url = os.getenv("SUPABASE_URL")
        service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

        if not url or not service_role_key:
            raise ValueError(
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables required"
            )

        # Use ClientOptions to configure timeout instead of deprecated timeout parameter
        options = ClientOptions(
            postgrest_client_timeout=30, storage_client_timeout=30, schema="public"
        )
        _admin_supabase_client = create_client(url, service_role_key, options=options)
        logger.info("Initialized Supabase admin client (service role)")

    return _admin_supabase_client


# Asymmetric algorithms Supabase uses for JWT Signing Keys. The public keys
# are published at <SUPABASE_URL>/auth/v1/.well-known/jwks.json.
_ASYMMETRIC_ALGORITHMS = frozenset({"ES256", "RS256"})
_JWKS_CACHE_SECONDS = 600
_JWKS_TIMEOUT_SECONDS = 5

_jwks_clients: dict[str, jwt.PyJWKClient] = {}


def _get_jwks_client(supabase_url: str) -> jwt.PyJWKClient:
    """Return a cached JWKS client for the project's Auth signing keys.

    PyJWKClient caches the key set and refetches it once when a token carries
    an unknown ``kid``, so a key rotation is picked up without a restart.
    """
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    client = _jwks_clients.get(jwks_url)
    if client is None:
        client = jwt.PyJWKClient(
            jwks_url,
            cache_jwk_set=True,
            lifespan=_JWKS_CACHE_SECONDS,
            timeout=_JWKS_TIMEOUT_SECONDS,
        )
        _jwks_clients[jwks_url] = client
    return client


def _invalid_token(reason: str) -> HTTPException:
    logger.warning(f"JWT signature verification failed: {reason}")
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid token signature",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _verify_access_token_signature(access_token: str, supabase_url: str) -> None:
    """Verify the access token's signature locally.

    The algorithm in the token header picks the key source, and each path only
    accepts its own algorithms, so a token cannot switch between them:

    * ES256 / RS256 (Supabase JWT Signing Keys): public key from the project's
      JWKS endpoint, matched by ``kid``.
    * HS256 (legacy shared secret): ``SUPABASE_JWT_SECRET``; skipped when the
      secret is not set.
    * Anything else (including ``none``): rejected.

    If the JWKS endpoint cannot be reached, verification is skipped with a
    warning: the token was already validated by Supabase Auth in
    get_current_user(), and failing closed here would turn a JWKS outage into
    a login outage.

    Raises:
        HTTPException: 401 if the token is malformed or its signature, expiry
            or audience is invalid.
    """
    try:
        algorithm = jwt.get_unverified_header(access_token).get("alg")
    except jwt.PyJWTError as exc:
        raise _invalid_token(str(exc)) from exc

    if algorithm == "HS256":
        # Truthiness (not ``is not None``): an empty-string secret (a realistic
        # misconfiguration) must skip verification rather than reject every
        # valid token with an empty signing key — that would 401 all
        # authenticated calls.
        secret = os.getenv("SUPABASE_JWT_SECRET")
        if not secret:
            return
        key: Any = secret
    elif algorithm in _ASYMMETRIC_ALGORITHMS:
        try:
            key = _get_jwks_client(supabase_url).get_signing_key_from_jwt(access_token)
        except jwt.PyJWKClientConnectionError as exc:
            logger.warning(f"JWKS fetch failed, skipping local JWT verification: {exc}")
            return
        except jwt.PyJWTError as exc:
            raise _invalid_token(str(exc)) from exc
    else:
        raise _invalid_token(f"unsupported algorithm {algorithm!r}")

    try:
        jwt.decode(
            access_token,
            key,
            algorithms=[algorithm],
            audience="authenticated",
            leeway=10,
        )
    except jwt.PyJWTError as exc:
        raise _invalid_token(str(exc)) from exc


def get_user_supabase_client(access_token: str, refresh_token: str = "") -> Client:
    """
    Create a Supabase client with user's JWT token.

    This client respects Row Level Security (RLS) policies and operates
    with the permissions of the authenticated user.

    The JWT signature is verified locally before the client is constructed
    (see _verify_access_token_signature): asymmetric tokens (ES256/RS256)
    against the project's JWKS, legacy HS256 tokens against
    SUPABASE_JWT_SECRET when it is set. The token is also validated by
    Supabase Auth upstream via get_current_user().

    Args:
        access_token: User's JWT access token from Supabase
        refresh_token: Optional refresh token (defaults to empty string)

    Returns:
        Client: Supabase client configured for the user

    Raises:
        ValueError: If required environment variables are not set
        HTTPException: 401 if the token is malformed or its signature is invalid
    """
    url = os.getenv("SUPABASE_URL")
    anon_key = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")

    if not url or not anon_key:
        raise ValueError(
            "SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables required"
        )

    _verify_access_token_signature(access_token, url)

    # Create client with anon key and user's access token
    # This ensures RLS policies are enforced
    # Use ClientOptions to configure timeout instead of deprecated timeout parameter
    options = ClientOptions(
        postgrest_client_timeout=30, storage_client_timeout=30, schema="public"
    )
    client = create_client(url, anon_key, options=options)

    # Set the user's session — pass through refresh_token when available
    client.auth.set_session(access_token, refresh_token)

    return client


class AuthenticatedUser:
    """
    Represents an authenticated user with their JWT claims.

    Attributes:
        id: User's unique ID from Supabase
        email: User's email address
        role: User's role (authenticated, service_role, etc.)
        aud: Token audience
        exp: Token expiration timestamp
        iat: Token issued at timestamp
        sub: Token subject (usually same as id)
        raw_token: Original JWT token string
        raw_claims: All JWT claims
    """

    def __init__(self, user_data: dict[str, Any], access_token: str):
        """
        Initialize authenticated user from Supabase user data.

        Args:
            user_data: User data from Supabase auth.get_user()
            access_token: The JWT access token
        """
        self.id: str = user_data.get("id")
        self.email: str = user_data.get("email")
        self.role: str = user_data.get("role", "authenticated")
        self.aud: str = user_data.get("aud", "")
        self.exp: int = user_data.get("exp", 0)
        self.iat: int = user_data.get("iat", 0)
        self.sub: str = user_data.get("sub", self.id)
        self.raw_token: str = access_token
        self.raw_claims: dict[str, Any] = user_data

        # User metadata (if available)
        self.user_metadata = user_data.get("user_metadata", {})
        self.app_metadata = user_data.get("app_metadata", {})

    def __repr__(self) -> str:
        return f"AuthenticatedUser(id={self.id}, email={self.email}, role={self.role})"

    def has_role(self, role: str) -> bool:
        """Check if user has a specific role."""
        return self.role == role

    def is_admin(self) -> bool:
        """Check if user is an admin."""
        return self.role == "service_role" or self.app_metadata.get("is_admin", False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> AuthenticatedUser:
    """
    Dependency to get the current authenticated user from JWT token.

    This function validates the JWT token from the Authorization header
    and returns an AuthenticatedUser object with user information.

    Usage:
        ```python
        @router.get("/protected")
        async def protected_endpoint(user: AuthenticatedUser = Depends(get_current_user)):
            return {"user_id": user.id, "email": user.email}
        ```

    Args:
        credentials: HTTP Bearer token credentials from Authorization header

    Returns:
        AuthenticatedUser: Authenticated user with JWT claims

    Raises:
        HTTPException: 401 if token is invalid, expired, or missing
    """
    access_token = credentials.credentials

    if not access_token:
        logger.warning("Authentication failed: No access token provided")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No access token provided",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        # Validate token using Supabase admin client
        admin_client = get_admin_supabase_client()

        # Verify the JWT token with Supabase
        # This validates signature, expiration, and authenticity
        user_response = await asyncio.to_thread(
            admin_client.auth.get_user, access_token
        )

        if not user_response or not user_response.user:
            logger.warning("Authentication failed: Invalid token")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token",
                headers={"WWW-Authenticate": "Bearer"},
            )

        user_data = user_response.user

        # Create authenticated user object
        auth_user = AuthenticatedUser(
            user_data=user_data.model_dump()
            if hasattr(user_data, "model_dump")
            else user_data.__dict__,
            access_token=access_token,
        )

        logger.debug(f"User authenticated: {auth_user.id} ({auth_user.email})")

        return auth_user

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Authentication error: {e!s}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Failed to authenticate",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        HTTPBearer(auto_error=False)
    ),
) -> AuthenticatedUser | None:
    """
    Dependency to optionally get the current authenticated user.

    Similar to get_current_user() but doesn't raise an error if no token is provided.
    Useful for endpoints that work both with and without authentication.

    Usage:
        ```python
        @router.get("/optional")
        async def optional_endpoint(user: Optional[AuthenticatedUser] = Depends(get_optional_user)):
            if user:
                return {"message": f"Hello {user.email}"}
            return {"message": "Hello guest"}
        ```

    Args:
        credentials: Optional HTTP Bearer token credentials

    Returns:
        Optional[AuthenticatedUser]: Authenticated user or None if no token provided
    """
    if not credentials:
        return None

    try:
        return await get_current_user(credentials)
    except HTTPException:
        return None


async def require_admin(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    """
    Dependency to require admin role.

    Usage:
        ```python
        @router.delete("/admin/users/{user_id}")
        async def delete_user(
            user_id: str,
            admin: AuthenticatedUser = Depends(require_admin)
        ):
            # Only admins can access this endpoint
            ...
        ```

    Args:
        user: Authenticated user from get_current_user

    Returns:
        AuthenticatedUser: Admin user

    Raises:
        HTTPException: 403 if user is not an admin
    """
    if not user.is_admin():
        logger.warning(f"Admin access denied for user {user.id} ({user.email})")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required"
        )

    return user


# Convenience function for getting user's Supabase client in endpoints
def get_user_db_client(user: AuthenticatedUser) -> Client:
    """
    Get a Supabase client configured for the authenticated user.

    This client will respect RLS policies and operate with user's permissions.

    Usage:
        ```python
        @router.get("/my-data")
        async def get_my_data(user: AuthenticatedUser = Depends(get_current_user)):
            client = get_user_db_client(user)
            result = client.table("my_table").select("*").execute()
            return result.data
        ```

    Args:
        user: Authenticated user from get_current_user

    Returns:
        Client: Supabase client configured for the user
    """
    return get_user_supabase_client(user.raw_token)


if not os.getenv("SUPABASE_JWT_SECRET"):
    logger.debug(
        "SUPABASE_JWT_SECRET is not set — legacy HS256 tokens are not verified "
        "locally; ES256/RS256 tokens are verified against the project's JWKS."
    )
logger.info("JWT authentication module initialized")
