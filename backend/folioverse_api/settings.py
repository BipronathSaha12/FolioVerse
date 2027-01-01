import logging
import os
from pathlib import Path
from dotenv import load_dotenv
import dj_database_url

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from .env file
load_dotenv(BASE_DIR / '.env')

# Quick-start development settings - unsuitable for production
DEBUG = os.getenv('DEBUG', 'True').lower() in ('true', '1', 't')

SECRET_KEY = os.getenv('SECRET_KEY')
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'django-insecure-folioverse-dev-key-change-in-production'
    else:
        from django.core.exceptions import ImproperlyConfigured
        raise ImproperlyConfigured("SECRET_KEY environment variable is mandatory when DEBUG=False.")

allowed_hosts_env = os.getenv('ALLOWED_HOSTS', '').strip()
if allowed_hosts_env:
    ALLOWED_HOSTS = [host.strip() for host in allowed_hosts_env.split(',') if host.strip()]
else:
    ALLOWED_HOSTS = ['127.0.0.1', 'localhost', 'testserver']

RENDER_EXTERNAL_HOSTNAME = os.getenv('RENDER_EXTERNAL_HOSTNAME')
if RENDER_EXTERNAL_HOSTNAME and RENDER_EXTERNAL_HOSTNAME not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(RENDER_EXTERNAL_HOSTNAME)

# Application definition
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Third party apps
    'corsheaders',
    'rest_framework',
    'rest_framework.authtoken',
    'django_filters',

    # Local apps
    'accounts.apps.AccountsConfig',
    'books.apps.BooksConfig',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',  # Top-level for CORS handling
    'django.middleware.security.SecurityMiddleware',
    'folioverse_api.middleware.SecurityHeadersMiddleware',  # Enforce CSP, HSTS, and frame protections
    'whitenoise.middleware.WhiteNoiseMiddleware',  # Serve static files in production
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'folioverse_api.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'folioverse_api.wsgi.application'

# PostgreSQL Database Configuration (Neon or local) with Read/Write Splitting
DATABASE_URL = os.getenv('DATABASE_URL')
DATABASE_REPLICA_URL = os.getenv('DATABASE_REPLICA_URL', '').strip()

import sys
is_test_run = 'test' in sys.argv

if is_test_run and not DATABASE_URL:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': ':memory:',
        }
    }
elif DATABASE_URL:
    is_postgres = DATABASE_URL.startswith('postgres://') or DATABASE_URL.startswith('postgresql://')
    DATABASES = {
        'default': dj_database_url.config(
            default=DATABASE_URL,
            conn_max_age=600 if is_postgres else 0,
            conn_health_checks=True,
            ssl_require=is_postgres and not DEBUG,
        )
    }
    # Configure Read Replica if DATABASE_REPLICA_URL is provided
    if DATABASE_REPLICA_URL:
        is_rep_postgres = DATABASE_REPLICA_URL.startswith('postgres://') or DATABASE_REPLICA_URL.startswith('postgresql://')
        DATABASES['replica'] = dj_database_url.config(
            default=DATABASE_REPLICA_URL,
            conn_max_age=600 if is_rep_postgres else 0,
            conn_health_checks=True,
            ssl_require=is_rep_postgres and not DEBUG,
        )
else:
    DB_NAME = os.getenv('DB_NAME', 'folioverse_db')
    DB_USER = os.getenv('DB_USER', 'postgres')
    DB_PASSWORD = os.getenv('DB_PASSWORD', '')
    DB_HOST = os.getenv('DB_HOST', 'localhost')
    DB_PORT = os.getenv('DB_PORT', '5432')

    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': DB_NAME,
            'USER': DB_USER,
            'PASSWORD': DB_PASSWORD,
            'HOST': DB_HOST,
            'PORT': DB_PORT,
        }
    }

# Read/Write Database Router for horizontal read scaling
DATABASE_ROUTERS = ['folioverse_api.db_router.PrimaryReplicaRouter']

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

# Static files (CSS, JavaScript, Images)
STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Django REST Framework Configuration
REST_FRAMEWORK = {
    # Token & Session Authentication (with server-side Token TTL)
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'accounts.authentication.ExpiringTokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    # Default Permissions: Authenticated users can modify, safe methods are allowed for all
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticatedOrReadOnly',
    ],
    # Pagination: 10 items per page for production bookstore
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 10,
    # Filtering, Searching & Ordering Backends
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
        'rest_framework.filters.SearchFilter',
        'rest_framework.filters.OrderingFilter',
    ],
    # Throttling
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '30/minute',
        'user': '60/minute',
        'auth_anon': '10/minute',
        'auth_login': '5/minute',
        'auth_login_composite': '5/minute',
        'checkout_anon': '10/minute',
        'contact_burst': '5/minute',
    },
}

# Server-side Token Lifetime (days)
AUTH_TOKEN_TTL_DAYS = int(os.getenv('AUTH_TOKEN_TTL_DAYS', 7))

# -----------------------------------------------------------------------------
# Cache Configuration (Redis with LocMem fallback)
# -----------------------------------------------------------------------------
RAW_REDIS_URL = os.getenv('REDIS_URL', '').strip().strip('"').strip("'")
HAS_VALID_REDIS_SCHEME = RAW_REDIS_URL.startswith(('redis://', 'rediss://', 'unix://'))
REDIS_URL = RAW_REDIS_URL if HAS_VALID_REDIS_SCHEME else ''

if RAW_REDIS_URL and not HAS_VALID_REDIS_SCHEME and not is_test_run:
    logging.getLogger('folioverse.security').warning(
        "REDIS_URL has an invalid scheme (expected redis://, rediss://, or unix://). "
        "Falling back to per-process LocMemCache."
    )

if REDIS_URL and not is_test_run:
    DJANGO_REDIS_IGNORE_EXCEPTIONS = True
    DJANGO_REDIS_LOG_IGNORED_EXCEPTIONS = True
    CACHES = {
        'default': {
            'BACKEND': 'django_redis.cache.RedisCache',
            'LOCATION': REDIS_URL,
            'OPTIONS': {
                'CLIENT_CLASS': 'django_redis.client.DefaultClient',
                'IGNORE_EXCEPTIONS': True,
                'CONNECTION_POOL_KWARGS': {
                    'max_connections': 100,
                    'retry_on_timeout': True,
                },
                'SOCKET_CONNECT_TIMEOUT': 5,
                'SOCKET_TIMEOUT': 5,
            },
            'KEY_PREFIX': 'folioverse',
        }
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
            'LOCATION': 'folioverse-locmem-cache',
        }
    }
    if not DEBUG and not is_test_run:
        logging.getLogger('folioverse.security').warning(
            "REDIS_URL is not configured in production (DEBUG=False). "
            "Falling back to per-process LocMemCache: multi-worker rate limiting and distributed Redis inventory locks are disabled."
        )

# -----------------------------------------------------------------------------
# Celery Asynchronous Task Configuration
# -----------------------------------------------------------------------------
CELERY_BROKER_URL = REDIS_URL if REDIS_URL else 'memory://'
CELERY_RESULT_BACKEND = REDIS_URL if REDIS_URL else 'cache+memory://'
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = TIME_ZONE
CELERY_BEAT_SCHEDULE = {
    'expire-stale-unpaid-mfs-orders': {
        'task': 'books.tasks.expire_stale_unpaid_mfs_orders',
        'schedule': 600.0,  # Every 10 minutes
    },
}

# -----------------------------------------------------------------------------
# Layer 1: Network, Transport & Edge Security
# -----------------------------------------------------------------------------
# CORS Hardening - Strict Origins Only (No Wildcard with Credentials)
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOW_CREDENTIALS = True

PRIMARY_PRODUCTION_ORIGINS = [
    'https://folio-verse-three.vercel.app',
    'https://folioverse.bipronathsaha.workers.dev',
    'https://folioverse.pages.dev',
]

cors_allowed_env = (os.getenv('CORS_ALLOWED_ORIGINS', '') or os.getenv('CORS_ALLOWED_ORIGIN', '')).strip()
if cors_allowed_env:
    env_origins = [
        origin.strip().rstrip('/')
        for origin in cors_allowed_env.split(',')
        if origin.strip().rstrip('/')
    ]
    if DEBUG:
        CORS_ALLOWED_ORIGINS = env_origins
    else:
        CORS_ALLOWED_ORIGINS = list(dict.fromkeys([*PRIMARY_PRODUCTION_ORIGINS, *env_origins]))
elif DEBUG:
    CORS_ALLOWED_ORIGINS = [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:3000',
        'http://127.0.0.1:3000',
    ]
else:
    CORS_ALLOWED_ORIGINS = list(PRIMARY_PRODUCTION_ORIGINS)

# Explicit opt-in regex origins only via environment variable (no broad *.vercel.app / *.onrender.com wildcards)
cors_regex_env = os.getenv('CORS_ALLOWED_ORIGIN_REGEXES', '').strip()
CORS_ALLOWED_ORIGIN_REGEXES = [
    r.strip() for r in cors_regex_env.split(',') if r.strip()
] if cors_regex_env else []

csrf_trusted_env = os.getenv('CSRF_TRUSTED_ORIGINS', '').strip()
if csrf_trusted_env:
    CSRF_TRUSTED_ORIGINS = [
        origin.strip().rstrip('/')
        for origin in csrf_trusted_env.split(',')
        if origin.strip().rstrip('/')
    ]
elif CORS_ALLOWED_ORIGINS:
    CSRF_TRUSTED_ORIGINS = list(CORS_ALLOWED_ORIGINS)
elif DEBUG:
    CSRF_TRUSTED_ORIGINS = [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:3000',
        'http://127.0.0.1:3000',
    ]
else:
    CSRF_TRUSTED_ORIGINS = []

# Transport, Session, and Cookie Hardening
if not DEBUG:
    SECURE_SSL_REDIRECT = os.getenv('SECURE_SSL_REDIRECT', 'True').lower() in ('true', '1', 't')
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = int(os.getenv('SECURE_HSTS_SECONDS', 31536000))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
else:
    SECURE_SSL_REDIRECT = False
    SESSION_COOKIE_SECURE = False
    CSRF_COOKIE_SECURE = False

SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = False  # Allows standard frontend frameworks to read CSRF token
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'
SESSION_COOKIE_AGE = 1800  # 30-minute session inactivity expiry
X_FRAME_OPTIONS = 'DENY'
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
