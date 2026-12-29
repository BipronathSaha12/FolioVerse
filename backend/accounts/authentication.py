"""
Custom Authentication Backends for FolioVerse API.
Adds configurable server-side Token expiration (TTL) to DRF TokenAuthentication.
"""
from datetime import timedelta
from django.conf import settings
from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed


class ExpiringTokenAuthentication(TokenAuthentication):
    """
    TokenAuthentication subclass that enforces a server-side token lifetime (AUTH_TOKEN_TTL_DAYS).
    Expired tokens are revoked from the database and rejected with 401 Unauthorized.
    """

    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)

        ttl_days = getattr(settings, 'AUTH_TOKEN_TTL_DAYS', 7)
        if ttl_days and ttl_days > 0:
            if token.created < timezone.now() - timedelta(days=ttl_days):
                token.delete()
                raise AuthenticationFailed('Authentication token has expired. Please log in again.')

        return (user, token)
