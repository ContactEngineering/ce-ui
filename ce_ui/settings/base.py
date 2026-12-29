"""
Base settings to build other settings files upon.
"""

import random
import string
from datetime import timedelta

import environ
import topobank
from celery.schedules import crontab
from django.core.exceptions import ImproperlyConfigured
from topobank.notifications import NOTIFICATIONS_APP
from watchman import constants as watchman_constants

import ce_ui


def random_string(L=16):
    return "".join(random.choice(string.ascii_lowercase) for i in range(L))


# We provide (dummy) default values for every setting so we can run manage.py
# without needing a configured stack.

env = environ.Env()

APPS_DIR = environ.Path(ce_ui.__file__) - 1

# GENERAL
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#debug
DEBUG = env.bool("DJANGO_DEBUG", False)
# Local time zone. Choices are
# http://en.wikipedia.org/wiki/List_of_tz_zones_by_name
# though not all of them may be available with every OS.
# In Windows, this must be set to your system time zone.
TIME_ZONE = "Europe/Berlin"
# https://docs.djangoproject.com/en/dev/ref/settings/#language-code
LANGUAGE_CODE = "en-us"
# https://docs.djangoproject.com/en/dev/ref/settings/#site-id
SITE_ID = 1
# https://docs.djangoproject.com/en/dev/ref/settings/#use-i18n
USE_I18N = True
# https://docs.djangoproject.com/en/dev/ref/settings/#use-tz
USE_TZ = True

# DATABASES
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#databases
postgres_db = env("POSTGRES_DB", default=None)

if postgres_db is None:
    DATABASES = {
        "default": env.db(
            "DATABASE_URL", default="postgres://postgres@localhost/topobank-test"
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": postgres_db,
            "USER": env("POSTGRES_USER"),
            "PASSWORD": env.str("POSTGRES_PASSWORD", default=""),
            "HOST": env("POSTGRES_HOST"),
            "PORT": env("POSTGRES_PORT"),
        }
    }

DATABASES["default"]["ATOMIC_REQUESTS"] = False

# CACHES
# ------------------------------------------------------------------------------
CACHES = {
    "default": {
        "BACKEND": env.str(
            "DJANGO_DEFAULT_CACHE_BACKEND", default="django_redis.cache.RedisCache"
        ),
        "LOCATION": env.str(
            "DJANGO_DEFAULT_CACHE_LOCATION", default="redis://redis:6379/0"
        ),
        "OPTIONS": {
            "CLIENT_CLASS": "django_redis.client.DefaultClient",
            # Gracefully degrade if Redis is unavailable (prevents request failures)
            "IGNORE_EXCEPTIONS": True,
            # Connection timeouts to prevent hanging requests
            "SOCKET_CONNECT_TIMEOUT": 5,
            "SOCKET_TIMEOUT": 5,
            # Connection pooling for better performance
            "CONNECTION_POOL_KWARGS": {"max_connections": 50},
        },
    }
    # 'default': {
    #     'BACKEND': 'django_redis.cache.RedisCache',
    #     'LOCATION': env('REDIS_URL'),
    #     'OPTIONS': {
    #         'CLIENT_CLASS': 'django_redis.client.DefaultClient',
    #         # Mimicing memcache behavior.
    #         # http://niwinz.github.io/django-redis/latest/#_memcached_exceptions_behavior
    #         'IGNORE_EXCEPTIONS': True,
    #     }
    # }
}

# URLS
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#root-urlconf
ROOT_URLCONF = "ce_ui.urls"
# https://docs.djangoproject.com/en/dev/ref/settings/#wsgi-application
WSGI_APPLICATION = "ce_ui.wsgi.application"
ASGI_APPLICATION = "ce_ui.asgi.application"

# APPS
# ------------------------------------------------------------------------------
DJANGO_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.sites",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.admin",
    "django.contrib.postgres",  # needed for 'search' lookup
]
THIRD_PARTY_APPS = [
    "allauth",  # authentication
    "allauth.account",
    "allauth.socialaccount",  # social authentication
    "rest_framework",  # REST API
    "django_filters",
    "storages",  # S3 storage
    NOTIFICATIONS_APP,
    "django_tagulous",  # tag-model with hierarchies
    "watchman",  # system status report
    "request_profiler",  # keep track of response times for selected routes
    "drf_spectacular",  # API documentation
    "termsandconditions",
    # Bootstrap 5 rendering for the server-side allauth authentication pages
    # (login/signup/password management). The main UI is Vue, but allauth forms
    # are rendered by Django and rely on the crispy_forms_tags template library.
    "crispy_forms",
    "crispy_bootstrap5",
]
LOCAL_APPS = [
    # Your stuff: custom apps go here
    "ce_ui.apps.CEUIAppConfig",
    "ce_ui.users.apps.UsersAppConfig",
    "ce_ui.authorization.apps.AuthorizationAppConfig",
    "topobank.files.apps.FilesAppConfig",
    "topobank.manager.apps.ManagerAppConfig",
    "topobank.analysis.apps.AnalysisAppConfig",
    "ce_ui.organizations.apps.OrganizationsAppConfig",
    "topobank.properties.apps.PropertiesAppConfig",
    # Former plugins now integrated manually
    "topobank_contact.apps.TopobankContactAppConfig",
    "topobank_statistics.apps.TopobankStatisticsAppConfig",
    "topobank_publication.apps.TopobankPublicationAppConfig",
]

# https://docs.djangoproject.com/en/dev/ref/settings/#installed-apps
# Remove duplicate entries
INSTALLED_APPS = list(dict.fromkeys(DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS))

# CRISPY FORMS (Bootstrap 5 template pack for server-rendered allauth pages)
# ------------------------------------------------------------------------------
CRISPY_ALLOWED_TEMPLATE_PACKS = "bootstrap5"
CRISPY_TEMPLATE_PACK = "bootstrap5"

# MIGRATIONS
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#migration-modules
MIGRATION_MODULES = {"sites": "topobank.contrib.sites.migrations"}

# AUTO-CREATED PRIMARY KEYS
# ------------------------------------------------------------------------------
# New in Django 3.2.
# See: https://docs.djangoproject.com/en/3.2/releases/3.2/#customizing-type-of-auto-created-primary-keys
DEFAULT_AUTO_FIELD = "django.db.models.AutoField"

# AUTHENTICATION
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#authentication-backends
AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]
# https://docs.djangoproject.com/en/dev/ref/settings/#auth-user-model
AUTH_USER_MODEL = "users.User"
TOPOBANK_PERMISSION_MODEL = "authorization.PermissionSet"
TOPOBANK_ORGANIZATION_MODEL = "organizations.Organization"
TOPOBANK_ANONYMOUS_USER_GETTER = "ce_ui.users.anonymous.get_anonymous_user"
# https://docs.djangoproject.com/en/dev/ref/settings/#login-redirect-url
LOGIN_REDIRECT_URL = "home"
# https://docs.djangoproject.com/en/dev/ref/settings/#login-url
LOGIN_URL = "account_login"

# PASSWORDS
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#password-hashers
PASSWORD_HASHERS = [
    # https://docs.djangoproject.com/en/dev/topics/auth/passwords/#using-argon2-with-django
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
    "django.contrib.auth.hashers.BCryptSHA256PasswordHasher",
    "django.contrib.auth.hashers.BCryptPasswordHasher",
]
# https://docs.djangoproject.com/en/dev/ref/settings/#auth-password-validators
AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]

# MIDDLEWARE
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#middleware
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Request profiler needs to be after authentication middleware to be able to log
    # user info
    "request_profiler.middleware.ProfilingMiddleware",
    # Allauth
    "allauth.account.middleware.AccountMiddleware",
    "termsandconditions.middleware.TermsAndConditionsRedirectMiddleware",
    # we need an anonymous user with a user id for API calls
    "ce_ui.users.middleware.anonymous_user_middleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# TEMPLATES
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#templates

TEMPLATES = [
    {
        # https://docs.djangoproject.com/en/dev/ref/settings/#std:setting-TEMPLATES-BACKEND
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # https://docs.djangoproject.com/en/dev/ref/settings/#template-dirs
        # 'APP_DIRS': True,
        "DIRS": [
            str(APPS_DIR.path("templates")),
        ],
        "OPTIONS": {
            # https://docs.djangoproject.com/en/dev/ref/settings/#template-debug
            "debug": DEBUG,
            # https://docs.djangoproject.com/en/dev/ref/settings/#template-loaders
            # https://docs.djangoproject.com/en/dev/ref/templates/api/#loader-types
            "loaders": [
                "django.template.loaders.filesystem.Loader",
                "django.template.loaders.app_directories.Loader",
            ],
            # https://docs.djangoproject.com/en/dev/ref/settings/#template-context-processors
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.template.context_processors.i18n",
                "django.template.context_processors.media",
                "django.template.context_processors.static",
                "django.template.context_processors.tz",
                "django.contrib.messages.context_processors.messages",
                "ce_ui.context_processors.fixed_tabs_processor",
            ],
        },
    },
]

# FIXTURES
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#fixture-dirs
FIXTURE_DIRS = ()

# EMAIL
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#email-backend
EMAIL_BACKEND = env(
    "DJANGO_EMAIL_BACKEND", default="django.core.mail.backends.smtp.EmailBackend"
)
# https://docs.djangoproject.com/en/dev/ref/settings/#email-timeout
# Seconds. Mails are sent within the request, and without a timeout a mail server
# that does not respond holds the request until the operating system gives up.
EMAIL_TIMEOUT = env.int("DJANGO_EMAIL_TIMEOUT", default=10)

# ADMIN
# ------------------------------------------------------------------------------
# Django Admin URL.
ADMIN_URL = "admin/"
# https://docs.djangoproject.com/en/dev/ref/settings/#admins
ADMINS = [("""Lars Pastewka""", "lars.pastewka@imtek.uni-freiburg.de")]
# https://docs.djangoproject.com/en/dev/ref/settings/#managers
MANAGERS = ADMINS

# Celery
# ------------------------------------------------------------------------------
INSTALLED_APPS += ["topobank.taskapp.celeryapp.CeleryAppConfig"]
if USE_TZ:
    # http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-timezone
    CELERY_TIMEZONE = TIME_ZONE
# http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-broker_url
CELERY_BROKER_URL = env("CELERY_BROKER_URL", default="redis://redis:6379/0")
# http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-result_backend
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", default="redis://127.0.0.1:6379/0")
# we don't use rpc:// as default here, because Python 3.7 is not officially supported by celery 4.2
# and there is a problem with Python 3.7's keyword 'async' which is used in the celery code

CELERY_RESULT_PERSISTENT = True
CELERY_RESULT_EXPIRES = 86400  # 1 day
# http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-accept_content
CELERY_ACCEPT_CONTENT = ["json"]
# http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-task_serializer
CELERY_TASK_SERIALIZER = "json"
# http://docs.celeryproject.org/en/latest/userguide/configuration.html#std:setting-result_serializer
CELERY_RESULT_SERIALIZER = "json"
# Time limits. `topobank.analysis.tasks` applies these to its tasks explicitly
# (falling back to the same defaults when the settings are absent), so a task
# that runs away is killed rather than occupying a slot forever. The soft limit
# raises `SoftTimeLimitExceeded` inside the task, which its own error handling
# turns into a recorded FAILURE with partial timings; the hard limit is the
# backstop that kills the child process if that does not work.
# https://docs.celeryq.dev/en/stable/userguide/configuration.html#task-time-limit
CELERY_TASK_TIME_LIMIT = env.int("CELERY_TASK_TIME_LIMIT", default=6 * 3600)
CELERY_TASK_SOFT_TIME_LIMIT = env.int(
    "CELERY_TASK_SOFT_TIME_LIMIT", default=CELERY_TASK_TIME_LIMIT - 300
)
# https://docs.celeryq.dev/en/latest/userguide/configuration.html#task-acks-late
CELERY_TASK_ACKS_LATE = False
# https://docs.celeryq.dev/en/latest/userguide/configuration.html#task-publish-retry
CELERY_TASK_PUBLISH_RETRY = False  # Don'r retry on connection issues
# https://docs.celeryq.dev/en/latest/userguide/configuration.html#task-track-started
CELERY_TASK_TRACK_STARTED = True

TOPOBANK_MANAGER_QUEUE = env.str("MANAGER_QUEUE_NAME", default="manager")
TOPOBANK_ANALYSIS_QUEUE = env.str("ANALYSIS_QUEUE_NAME", default="analysis")

CELERY_TASK_ROUTES = {
    "topobank.manager.tasks.import_container_from_url": {"queue": TOPOBANK_MANAGER_QUEUE},
    "topobank.analysis.tasks.perform_analysis": {"queue": TOPOBANK_ANALYSIS_QUEUE},
}

# https://docs.celeryproject.org/en/stable/userguide/configuration.html#worker-cancel-long-running-tasks-on-connection-loss
CELERY_WORKER_CANCEL_LONG_RUNNING_TASKS_ON_CONNECTION_LOSS = True
# Detect a dead broker connection. `CELERY_BROKER_HEARTBEAT` only applies to
# AMQP; with Redis it does nothing, and a worker whose route to Redis silently
# disappears (as happens when a Swarm node loses its overlay state) would
# otherwise wait on the dead socket forever without logging anything.
#
# What bounds the wait is kombu (>= 5.7, required in pyproject.toml), not
# redis-py: the worker waits for its BRPOP reply in the event loop, where no
# socket timeout applies, and redis-py's health checks only run before a
# command. Every `health_check_interval` seconds kombu drops a BRPOP
# connection whose reply is overdue by `brpop_timeout + health_check_interval`
# and reconnects, logging "Redis BRPOP got no reply ...", so a black-holed
# worker notices within `brpop_timeout + 2 * health_check_interval` seconds
# (61 s here; 55-57 s measured). `socket_timeout` bounds the synchronous
# commands (publishing, acknowledging), which would otherwise block the event
# loop and with it that check; it must stay well above the worker's BRPOP
# polling timeout (1 s by default). Keepalive only keeps idle connections
# through NAT and firewalls; with the operating system's timings it detects
# nothing within hours.
#
# The worker must run with `--without-heartbeat`. Celery publishes its worker
# heartbeat with unlimited retries, so on a dead route the event loop stays
# inside that publish, silently, until the route comes back, and kombu's check
# never runs (measured: no detection within 200 s). Celery has no setting to
# bound those retries.
# https://docs.celeryq.dev/en/stable/userguide/configuration.html#broker-transport-options
CELERY_BROKER_TRANSPORT_OPTIONS = {
    "socket_connect_timeout": env.int("CELERY_BROKER_SOCKET_CONNECT_TIMEOUT", default=10),
    "socket_timeout": env.int("CELERY_BROKER_SOCKET_TIMEOUT", default=30),
    "socket_keepalive": True,
    "health_check_interval": env.int("CELERY_BROKER_HEALTH_CHECK_INTERVAL", default=30),
    "retry_on_timeout": True,
}
# https://docs.celeryproject.org/en/stable/userguide/configuration.html?highlight=heartbeat#broker-heartbeat
CELERY_BROKER_HEARTBEAT = 60
# Same for the result backend connection.
# https://docs.celeryq.dev/en/stable/userguide/configuration.html#redis-backend-settings
CELERY_REDIS_BACKEND_HEALTH_CHECK_INTERVAL = 30
CELERY_REDIS_SOCKET_CONNECT_TIMEOUT = 10
CELERY_REDIS_SOCKET_TIMEOUT = 30
CELERY_REDIS_SOCKET_KEEPALIVE = True
CELERY_REDIS_RETRY_ON_TIMEOUT = True

# django-allauth
# ------------------------------------------------------------------------------
# https://docs.allauth.org/en/latest/account/configuration.html
ACCOUNT_FORMS = {"signup": "ce_ui.users.forms.SignupFormWithName"}
# An account comes into existence through ORCID and no other way: it is what
# identifies the researcher behind it, and what publishing requires. A password
# and further identity providers are things a user attaches to an account that
# already exists, from the "Connected identities" page.
#
# Whether people can register a local account with an email address and a
# password. Off, because that would create an account without an ORCID iD.
ACCOUNT_ALLOW_SIGNUP = env.bool("ACCOUNT_ALLOW_SIGNUP", default=False)
# Providers that may bring a new account into existence, and which therefore
# cannot be disconnected from one. Set to None to let any provider sign
# somebody up.
SOCIALACCOUNT_SIGNUP_PROVIDERS = ["orcid"]
# An unverified address would let anybody register under somebody else's email
# and then collect a password reset for it, so confirmation is the default.
# Deployments that cannot send mail (development, CI) set this to "none".
ACCOUNT_EMAIL_VERIFICATION = env.str("ACCOUNT_EMAIL_VERIFICATION", default="mandatory")
# Set explicitly. Without it django-allauth builds the prefix from the `Site`
# record's name, which is whatever happens to be in the database -- "example.com"
# until somebody edits it, in every subject line we send.
ACCOUNT_EMAIL_SUBJECT_PREFIX = env.str(
    "ACCOUNT_EMAIL_SUBJECT_PREFIX", default="[contact.engineering] "
)
# Tell people when the ways of signing in to their account change: a password
# set or changed, an address added or removed, an identity provider connected
# or disconnected. A connected provider is a way *into* the account, so gaining
# one silently is exactly the event somebody should hear about. Off in
# django-allauth by default.
ACCOUNT_EMAIL_NOTIFICATIONS = env.bool("ACCOUNT_EMAIL_NOTIFICATIONS", default=True)
ACCOUNT_ADAPTER = "ce_ui.users.adapters.AccountAdapter"
# https://docs.allauth.org/en/latest/socialaccount/configuration.html
SOCIALACCOUNT_ADAPTER = "ce_ui.users.adapters.SocialAccountAdapter"
SOCIALACCOUNT_LOGIN_ON_GET = True  # True: disable intermediate page
ACCOUNT_LOGOUT_ON_GET = True  # True: disable intermediate page

#
# Define permissions when using the rest framework
#
# Make sure that no one can retrieve data from other users, e.g. in view. See GH 168.
# This may help: https://www.django-rest-framework.org/api-guide/permissions/
# This seems to fit well: https://www.django-rest-framework.org/tutorial/4-authentication-and-permissions/
#
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": (
        # Anonymous user is not authenticated but needs read-only access
        "rest_framework.permissions.IsAuthenticatedOrReadOnly",
    ),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
    'DEFAULT_FILTER_BACKENDS': ['django_filters.rest_framework.DjangoFilterBackend'],
}

SPECTACULAR_SETTINGS = {
    "TITLE": "topobank",
    "DESCRIPTION": "A surface metrology cloud database",
    "VERSION": topobank.__version__,
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "PermissionAllowEnum": "topobank.authorization.models.PERMISSION_CHOICES",
    },
}

#
# Settings for the identity providers. Which of these are actually offered
# depends on the provider apps installed by the environment-specific settings
# and on the `SocialApp` entries in the database, see `docs/authentication.rst`.
#
SOCIALACCOUNT_PROVIDERS = {
    "orcid": {
        # Base domain of the API. Default value: 'orcid.org', for the production API
        # 'BASE_DOMAIN':'sandbox.orcid.org',  # for the sandbox API
        # Member API or Public API? Default: False (for the public API)
        # 'MEMBER_API': False,  # for the member API
    },
    "google": {
        # Everything we need from Google: a name to display and an address to
        # reach the user at.
        "SCOPE": ["profile", "email"],
        "AUTH_PARAMS": {"access_type": "online"},
        "OAUTH_PKCE_ENABLED": True,
        # Google cannot create an account, so a Google sign-in has to find one.
        # It is matched by email address, which Google has verified itself --
        # without this, somebody who signed up with ORCID and then clicked
        # "Sign in with Google" would be turned away rather than recognised.
        # Enabled per provider on purpose: it trusts the provider's word on who
        # owns an address, which is only safe for one that verifies them.
        "EMAIL_AUTHENTICATION": True,
    },
}
# Having matched an account by address, keep the Google account connected to it,
# so the next sign-in is recognised directly rather than by address again.
SOCIALACCOUNT_EMAIL_AUTHENTICATION_AUTO_CONNECT = True
SOCIALACCOUNT_QUERY_EMAIL = (
    True  # e-mail should be aquired from social account provider
)
# An address is mandatory when registering a local account, but not when
# signing in through a provider: ORCID does not necessarily release one, and
# requiring it would turn a sign-in that works today into a form to fill in.
# Both settings otherwise follow their `ACCOUNT_` counterparts.
SOCIALACCOUNT_EMAIL_REQUIRED = False
# Whatever address a provider hands over has already been confirmed by the
# provider, so there is nothing left for us to verify.
SOCIALACCOUNT_EMAIL_VERIFICATION = "none"


def ACCOUNT_USER_DISPLAY(user):
    return user.name


# Terms and conditions
# ------------------------------------------------------------------------------
TERMS_BASE_TEMPLATE = "pages/termsframe.html"
TERMS_EXCLUDE_URL_LIST = {"/accounts/logout/"}
# TERMS_EXCLUDE_URL_PREFIX_LIST = {'/users/'}
TERMS_EXCLUDE_USERS_WITH_PERM = "users.can_skip_terms"
TERMS_STORE_IP_ADDRESS = False

# S3
# ------------------------------------------------------------------------------
AWS_LOCATION = env.str("AWS_MEDIA_PREFIX", default="media")

AWS_ACCESS_KEY_ID = env.str("AWS_ACCESS_KEY_ID", default=None)
AWS_SECRET_ACCESS_KEY = env.str("AWS_SECRET_ACCESS_KEY", default=None)

AWS_STORAGE_BUCKET_NAME = env.str("AWS_STORAGE_BUCKET_NAME", default="topobank-assets")

AWS_AUTO_CREATE_BUCKET = True

AWS_S3_ENDPOINT_URL = env.str("AWS_S3_ENDPOINT_URL", default=None)
AWS_S3_USE_SSL = env.bool("AWS_S3_USE_SSL", default=True)
AWS_S3_VERIFY = env.bool("AWS_S3_VERIFY", default=True)
AWS_DEFAULT_ACL = None
# Append extra characters if new files have the same name
AWS_S3_FILE_OVERWRITE = False

# Lifetime of presigned URLs. The django-storages default of one hour means
# thumbnails and plot data on a page left open start returning 403 after an
# hour. Note that longer expiry does not make the URLs cacheable: every
# response signs URLs afresh (a fix that requires serving derived files from
# stable, publicly cacheable URLs).
AWS_QUERYSTRING_EXPIRE = env.int("AWS_QUERYSTRING_EXPIRE", default=86400)

# Stored on every uploaded object and echoed by S3 in GET responses. TopoBank
# never stores other bytes under a key it has used (a replaced file gets a key
# of its own), so browsers may cache them; 'private' keeps shared proxies out of it.
# The max-age matches the presigned-URL memoization window (half the URL
# lifetime, see ce_ui.storage.CachedPresignedUrlStorage) — beyond that the URL
# changes and the cache entry would never be hit again anyway.
AWS_S3_OBJECT_PARAMETERS = {
    "CacheControl": f"private, max-age={AWS_QUERYSTRING_EXPIRE // 2}",
}

# STATIC
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#static-root
STATIC_ROOT = env.str(
    "DJANGO_STATIC_ROOT", default=(APPS_DIR - 2).path("staticfiles")
)  # This is not used in the development environment
# https://docs.djangoproject.com/en/dev/ref/settings/#static-url
STATIC_URL = "/static/"
# https://docs.djangoproject.com/en/dev/ref/contrib/staticfiles/#std:setting-STATICFILES_DIRS
STATICFILES_DIR = env.str("DJANGO_STATICFILES_DIR", default=None)
# The /static dir of each app is searched automatically, we here add one auxiliary directory
if STATICFILES_DIR is None:
    STATICFILES_DIRS = []
else:
    STATICFILES_DIRS = [STATICFILES_DIR]

# https://docs.djangoproject.com/en/dev/ref/contrib/staticfiles/#staticfiles-finders
STATICFILES_FINDERS = [
    "django.contrib.staticfiles.finders.FileSystemFinder",
    "django.contrib.staticfiles.finders.AppDirectoriesFinder",
]

# MEDIA
# ------------------------------------------------------------------------------
# https://docs.djangoproject.com/en/dev/ref/settings/#media-root
MEDIA_ROOT = ""
# https://docs.djangoproject.com/en/dev/ref/settings/#media-url
MEDIA_URL = "/media/"

#
# Settings for tracking package versions for analyses
#
# list of tuples of form (import_name, expression_returning_version_string)
TRACKED_DEPENDENCIES = [
    (
        "topobank",
        "topobank.__version__",
        "MIT",
        "https://github.com/ContactEngineering/topobank",
    ),
    (
        "topobank_rest_api",
        "topobank_rest_api.__version__",
        "MIT",
        "https://github.com/ContactEngineering/topobank-rest-api",
    ),
    (
        "topobank_statistics",
        "topobank_statistics.__version__",
        "MIT",
        "https://github.com/ContactEngineering/topobank_statistics",
    ),
    (
        "topobank_contact",
        "topobank_contact.__version__",
        "MIT",
        "https://github.com/ContactEngineering/topobank_contact",
    ),
    (
        "topobank_publication",
        "topobank_publication.__version__",
        "MIT",
        "https://github.com/ContactEngineering/topobank_publication",
    ),
    (
        "ce_ui",
        "ce_ui.__version__",
        "MIT",
        "https://github.com/ContactEngineering/ce-ui",
    ),
]

TRACKED_DEPENDENCIES += [
    (
        "SurfaceTopography",
        "SurfaceTopography.__version__",
        "MIT",
        "https://github.com/ContactEngineering/SurfaceTopography",
    ),
    ("NuMPI", "NuMPI.__version__", "MIT", "https://github.com/IMTEK-Simulation/NuMPI"),
    ("muGrid", "muGrid.__version__", "LGPL-3.0", "https://github.com/muSpectre/muGrid"),
    ("numpy", "numpy.__version__", "BSD 3-Clause", "https://numpy.org/"),
    ("scipy", "scipy.__version__", "BSD 3-Clause", "https://scipy.org/"),
    ("pandas", "pandas.__version__", "BSD 3-Clause", "https://pandas.pydata.org/"),
    (
        "xarray",
        "xarray.__version__",
        "BSD 3-Clause",
        "https://xarray.pydata.org/en/stable/",
    ),
    ("django", "django.__version__", "BSD 3-Clause", "https://www.djangoproject.com/"),
    (
        "allauth",
        "allauth.__version__",
        "BSD 3-Clause",
        "https://django-allauth.readthedocs.io/en/latest/",
    ),
    (
        "storages",
        "storages.__version__",
        "BSD 3-Clause",
        "https://django-storages.readthedocs.io/en/latest/",
    ),
    (
        "boto3",
        "boto3.__version__",
        "Apache 2.0",
        "https://boto3.amazonaws.com/v1/documentation/api/latest/index.html",
    ),
    (
        "rest_framework",
        "rest_framework.__version__",
        "BSD 3-Clause",
        "https://www.django-rest-framework.org/",
    ),
]

#
# Settings for notifications package
#
DJANGO_NOTIFICATIONS_CONFIG = {"USE_JSONFIELD": True}
# I would like to pass the target url to a notification

#
# Settings for django-tagulous (tagging)
#
SERIALIZATION_MODULES = {
    "xml": "django_tagulous.serializers.xml_serializer",
    "json": "django_tagulous.serializers.json",
    "python": "django_tagulous.serializers.python",
    "yaml": "django_tagulous.serializers.pyyaml",
}

# TAGULOUS_AUTOCOMPLETE_JS = (
#    "tagulous/lib/select2-4/js/select2.full.min.js",
#    "tagulous/tagulous.js",
#    "tagulous/adaptor/select2-4.js",
# )

#
# E-Mail address to contact us
#
CONTACT_EMAIL_ADDRESS = "support@contact.engineering"

#
# Publication and Datacite settings (DOI creation)
#

# set to None to disable check
MIN_SECONDS_BETWEEN_SAME_SURFACE_PUBLICATIONS = env.int(
    "MIN_SECONDS_BETWEEN_SAME_SURFACE_PUBLICATIONS", 600
)

CC_LICENSE_INFOS = {  # each element refers to two links: (description URL, full license text URL)
    "cc0-1.0": {
        "description_url": "https://creativecommons.org/publicdomain/zero/1.0/",
        "legal_code_url": "https://creativecommons.org/publicdomain/zero/1.0/legalcode",
        "title": "CC0 1.0 Universal",
        "option_name": "CC0 1.0 (Public Domain Dedication)",
        "spdx_identifier": "CC0-1.0",
    },
    "ccby-4.0": {
        "description_url": "https://creativecommons.org/licenses/by/4.0/",
        "legal_code_url": "https://creativecommons.org/licenses/by/4.0/legalcode",
        "title": "Creative Commons Attribution 4.0 International Public License",
        "option_name": "CC BY 4.0",
        "spdx_identifier": "CC-BY-4.0",
    },
    "ccbysa-4.0": {
        "description_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "legal_code_url": "https://creativecommons.org/licenses/by-sa/4.0/legalcode",
        "title": "Creative Commons Attribution-ShareAlike 4.0 International Public License",
        "option_name": "CC BY-SA 4.0",
        "spdx_identifier": "CC-BY-SA-4.0",
    },
}
# For SPDX identifiers, see https://spdx.org/licenses/
# It may be useful to use these identifiers also everywhere in the code when identifying a license,
# but then we also need to change the existing entries in the database.

# Set the following to False, if publications shouldn't be possible at all
PUBLICATION_ENABLED = env.bool("PUBLICATION_ENABLED", default=True)

PUBLICATION_DOI_STATE_INFOS = {
    "draft": {
        "description": "only visible in Fabrica, DOI can be deleted",
    },
    "registered": {
        "description": "registered with the DOI Resolver, cannot be deleted",
    },
    "findable": {
        "description": "registered with the DOI Resolver and indexed in DataCite Search, cannot be deleted",
    },
}

# Prefix of the URL each DOI refers to, the short url of the publication is added
PUBLICATION_URL_PREFIX = env.str(
    "PUBLICATION_URL_PREFIX", "https://contact.engineering/go/"
)

# Set this to True if each publication must get a DOI on creation
PUBLICATION_DOI_MANDATORY = env.bool("PUBLICATION_DOI_MANDATORY", default=False)

# Prefix of the DOI to be generated, e.g. '10.82035'
PUBLICATION_DOI_PREFIX = env.str(
    "PUBLICATION_DOI_PREFIX", "99.999"
)  # 99.999 is invalid, should start with '10.'

# These are the credentials for DataCite
DATACITE_USERNAME = env.str("DATACITE_USERNAME", default=random_string())
DATACITE_PASSWORD = env.str("DATACITE_PASSWORD", default=random_string())

# URL of the API, there is one for test and one for production
DATACITE_API_URL = env.str("DATACITE_API_URL", default="https://api.test.datacite.org")

# The desired state of the DOI: draft, registered or findable - only draft DOIs can be deleted
PUBLICATION_DOI_STATE = env.str("PUBLICATION_DOI_STATE", default="draft")
if PUBLICATION_DOI_STATE not in PUBLICATION_DOI_STATE_INFOS.keys():
    raise ImproperlyConfigured(
        f"Undefined state given for a publication DOI: {PUBLICATION_DOI_STATE}"
    )

# Some limitations, so that bots cannot enter too much
PUBLICATION_MAX_NUM_AUTHORS = 200
PUBLICATION_MAX_NUM_AFFILIATIONS_PER_AUTHOR = 20

#
# Analysis-specific settings
#
CONTACT_MECHANICS_KWARGS_LIMITS = {
    "nsteps": dict(min=1, max=50),
    "maxiter": dict(min=100, max=1000),
    "pressures": dict(maxlen=50),
}

# Configure watchman checks
WATCHMAN_CHECKS = watchman_constants.DEFAULT_CHECKS + (
    "ce_ui.utils.celery_worker_check",
)

#
# Tabnav configuration
#
TABNAV_DISPLAY_HOME_TAB = True


# REQUEST PROFILER
# ------------------------------------------------------------------------------
# Default configuration is to ignore staff users, we override this here to log
# all requests. High-frequency polling endpoints are excluded: each profiled
# request is an INSERT into a large table, and the notification poll runs
# continuously from every open tab of every logged-in user without ever being
# the request whose timing anyone investigates.
def REQUEST_PROFILER_GLOBAL_EXCLUDE_FUNC(request):
    return not request.path.startswith("/inbox/notifications/")


# Keep records for a month
REQUEST_PROFILER_LOG_TRUNCATION_DAYS = 30

# Nothing in request_profiler enforces the retention above on its own, so
# schedule the truncation ourselves. Registered through the extension hook that
# topobank.taskapp.celeryapp reads, which merges into its own beat schedule.
# Pinned to an off-peak time rather than a plain 24h interval, which would drift
# to whenever beat happened to start: the delete still rewrites a day's worth of
# rows per run, so it should not land during peak traffic.
TOPOBANK_CELERY_BEAT_SCHEDULE_EXTRA = {
    "truncate-request-profiler-logs": {
        "task": "ce_ui.tasks.truncate_request_profiler_logs",
        "schedule": crontab(hour=3, minute=30),
        "options": {"queue": TOPOBANK_MANAGER_QUEUE},
    },
    # Citations of the DOIs that analyses report (see ce_ui.citations)
    "fetch-citations": {
        "task": "ce_ui.tasks.fetch_citations",
        "schedule": crontab(hour=4, minute=0),
        "options": {"queue": TOPOBANK_MANAGER_QUEUE},
    },
}

# Upload method
UPLOAD_METHOD = env("TOPOBANK_UPLOAD_METHOD", default="POST")

# STORAGE
# ------------------------------------------------------------------------------
# Storage is configured in the specialization for testing, local and production
# deployment. The only setting here is to specify whether existing files will be
# deleted when manifests are created. This is sometimes needed in tests when files
# on the storage system are persistent, but should not be enabled in production to
# prevent data loss.
DELETE_EXISTING_FILES = env.bool("TOPOBANK_DELETE_EXISTING_FILES", default=False)

# TOPOBANK SPECIFIC
# ------------------------------------------------------------------------------
TOPOBANK_THUMBNAIL_FORMAT = "jpeg"  # File format for thumbnails
# The files derived from each measurement's data file: the squeezed datafile
# (analyses, downloads, the line scan plot), the thumbnail, the height pyramid of
# maps (`pyramid.ozx`, a zipped OME-Zarr that the zoomable map on the
# measurement page, `ZoomableMap.vue`, reads by range requests), and the
# metadata in the header of the data file (`metadata.json`, the measurement
# page's "File metadata")
TOPOBANK_PROCESSING_STEPS = [
    "squeezed",
    "thumbnail",
    "pyramid",
    "metadata",
]
TOPOBANK_DELETE_DELAY = timedelta(days=7)  # Hold deleted datasets this long

# Memory budget for a single analysis, in bytes. An analysis predicted to need
# more than this is failed before it starts, with an explanatory message, rather
# than being killed by the OOM killer half way through - see
# `topobank.analysis.sizing`, which learns the per-workflow memory coefficient
# from the peak usage recorded by previous runs. Set to 0 to disable the guard,
# which is the default: without a value tuned to the workers actually deployed,
# refusing work is worse than the status quo.
TOPOBANK_ANALYSIS_MEMORY_BUDGET = env.int("TOPOBANK_ANALYSIS_MEMORY_BUDGET", default=0)
# Percentile of observed bytes-per-point used for the prediction, the factor
# applied on top of it, and how many observations a workflow needs before its
# coefficient is trusted at all. The defaults live in `analysis.sizing`.
TOPOBANK_ANALYSIS_MEMORY_PERCENTILE = env.float(
    "TOPOBANK_ANALYSIS_MEMORY_PERCENTILE", default=0.95
)
TOPOBANK_ANALYSIS_MEMORY_SAFETY_FACTOR = env.float(
    "TOPOBANK_ANALYSIS_MEMORY_SAFETY_FACTOR", default=1.2
)
TOPOBANK_ANALYSIS_MEMORY_MIN_SAMPLES = env.int(
    "TOPOBANK_ANALYSIS_MEMORY_MIN_SAMPLES", default=5
)
# How far back the coefficients are learned from. This window is what lets a
# coefficient fall again after a workflow is optimised: over an unbounded history
# a high percentile barely moves, so the guard would keep predicting
# pre-optimisation memory and start refusing analyses that now fit.
TOPOBANK_ANALYSIS_MEMORY_WINDOW_DAYS = env.int(
    "TOPOBANK_ANALYSIS_MEMORY_WINDOW_DAYS", default=90
)


# ALLAUTH SETTINGS
# ------------------------------------------------------------------------------
# The address is mandatory: it is how a local account is recovered, and it is
# what identifies the same person when they later connect ORCID or Google.
ACCOUNT_SIGNUP_FIELDS = ['email*', 'username*', 'password1*', 'password2*']
ACCOUNT_USER_MODEL_USERNAME_FIELD = "username"
ACCOUNT_USERNAME_MIN_LENGTH = 3
# Sign in with either the username or the address that was registered with it.
ACCOUNT_LOGIN_METHODS = {"username", "email"}
ACCOUNT_UNIQUE_EMAIL = True
