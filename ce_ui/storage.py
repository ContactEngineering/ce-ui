"""Storage backends."""

import hashlib

from django.core.cache import cache
from storages.backends.s3boto3 import S3Boto3Storage


class CachedPresignedUrlStorage(S3Boto3Storage):
    """S3 storage that memoizes presigned URLs.

    Signing is cheap, but a fresh signature per response means the URL for the
    same object differs between page loads, so browsers can never serve it
    from their cache and re-download thumbnails, plot data and deep-zoom tiles
    on every visit. Handing out the same signed URL for half its lifetime lets
    repeat requests hit the browser cache instead of the object store.

    TopoBank never stores other bytes under a key it has used: replacing a
    file stores the new one under a key of its own (ContactEngineering/
    topobank#1502), so a memoized URL cannot point at stale content. The
    exception is a direct upload, whose presigned POST can replace the object
    at its key until the POST expires. Note that a signed URL stays valid for its full lifetime
    regardless of later permission changes; memoization does not change that,
    it only means the window is used rather than wasted.
    """

    def url(self, name, parameters=None, expire=None, http_method=None):
        if parameters or expire or http_method:
            # Requests with special parameters are signed fresh
            return super().url(
                name, parameters=parameters, expire=expire, http_method=http_method
            )
        if not self.querystring_auth:
            # Unsigned URLs are stable already
            return super().url(name)
        # Serve the same URL for half its lifetime, so that a URL handed out at
        # the end of the memoization window is still valid for at least the
        # other half. A URL that lives for less than two seconds is not worth
        # memoizing.
        timeout = self.querystring_expire // 2
        if timeout < 1:
            return super().url(name)
        cache_key = self._url_cache_key(name)
        url = cache.get(cache_key)
        if url is None:
            url = super().url(name)
            cache.set(cache_key, url, timeout=timeout)
        return url

    def _url_cache_key(self, name):
        """The cache key of the URL of `name` in this store.

        Everything that goes into the URL is part of the key: the store
        (endpoint, bucket, custom domain), the access key ID that signs it (not
        the secret) and the signature lifetime. Changing any of these in the
        settings while keeping the cache then cannot hand out a URL signed under
        the old ones, e.g. by a key that has since been disabled. Hashed,
        because names can be longer than, or contain characters not allowed in,
        a cache key, and so that the access key ID is not stored in the cache.
        """
        signer = (
            getattr(self, "endpoint_url", None),
            getattr(self, "bucket_name", None),
            getattr(self, "custom_domain", None),
            getattr(self, "access_key", None),
            self.querystring_expire,
            self.location,
            name,
        )
        digest = hashlib.sha256(repr(signer).encode()).hexdigest()
        return f"presigned-url:{digest}"
