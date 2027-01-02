"""
Sitemap of the public pages that describe the site.

The published datasets are listed in the sitemap of the publication plugin. This
one lists the front page and the pages on the supported file formats.

See https://www.sitemaps.org/protocol.html.
"""

from xml.etree.ElementTree import Element, SubElement, tostring

from django.http import HttpResponse
from django.urls import reverse
from topobank.manager.utils import get_reader_infos

SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9"


def _paths():
    """Yield the path of every page."""
    yield reverse("home")
    yield reverse("file-formats")
    for _, file_format, _ in get_reader_infos():
        yield reverse("file-format", kwargs={"file_format": file_format})


def sitemap_pages(request):
    """Serve the sitemap."""
    root = Element("urlset", {"xmlns": SITEMAP_NAMESPACE})
    for path in _paths():
        url = SubElement(root, "url")
        SubElement(url, "loc").text = request.build_absolute_uri(path)

    return HttpResponse(
        tostring(root, encoding="utf-8", xml_declaration=True),
        content_type="application/xml",
    )
