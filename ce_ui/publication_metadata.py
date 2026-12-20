"""
Server-rendered metadata for the landing page of a published dataset.

The dataset page is rendered by Vue, so a client that does not execute
JavaScript sees the app shell and nothing else. For a published dataset that is
a problem: its DOI resolves to that page, and it is where FAIR assessment tools,
search engines and reference managers come looking for the metadata. They do not
run JavaScript, so whatever they are supposed to find has to be in the HTML that
the server sends.

This module collects what the template needs. Only published datasets are
described: an unpublished one is not public and has nothing to advertise.
"""

import json
import logging
import re
from html.parser import HTMLParser

from django.conf import settings
from django.urls import NoReverseMatch, reverse
from django.utils.safestring import mark_safe

_log = logging.getLogger(__name__)

# Longest description we put into a meta tag. Search engines cut descriptions off
# at a few hundred characters anyway, and dataset descriptions can be long.
MAX_DESCRIPTION_LENGTH = 300


def _jsonld(publication, request):
    """Render the schema.org description of a publication as embeddable JSON.

    Returns None if the installed publication plugin cannot produce one. The
    plugin only gained this ability in the release that added `schema_org`, and
    an older one must not break the page.
    """
    try:
        from topobank_publication.schema_org import schema_org_dataset
    except ImportError:
        _log.debug(
            "Installed topobank-publication provides no schema.org description."
        )
        return None

    document = json.dumps(schema_org_dataset(publication, request))
    # The document is embedded in a <script> element, so the characters that
    # could end it early have to be escaped. This is what Django's `json_script`
    # filter does; it cannot be used here because it hardcodes the script type.
    document = (
        document.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )
    return mark_safe(document)  # noqa: S308 - escaped just above


def _reverse_absolute(request, view_name, **kwargs):
    """Absolute URL of a route, or None if the route does not exist."""
    try:
        return request.build_absolute_uri(reverse(view_name, kwargs=kwargs))
    except NoReverseMatch:
        return None


# Elements that start a new paragraph in the text of a description
_BLOCK_ELEMENTS = frozenset(
    [
        "blockquote", "br", "div", "h1", "h2", "h3", "h4", "h5", "h6", "hr",
        "li", "ol", "p", "pre", "ul",
    ]
)  # fmt: skip
# Elements whose content is not text to be read
_HIDDEN_ELEMENTS = frozenset(["script", "style"])
# A tag of an element the dataset editor writes, or that must not be shown as
# text. Descriptions that contain none of these were written as plain text, from
# before the editor stored HTML or through the API, and may use angle brackets
# literally, as in "<h>" for a mean height. A tag name ends at white space, a
# slash or the closing bracket, so "<a-b>" is not a link.
_HTML_TAG = re.compile(
    r"</?(?:%s)(?=[\s/>])[^>]*>"
    % "|".join(
        sorted(
            _BLOCK_ELEMENTS
            | _HIDDEN_ELEMENTS
            | {
                "a", "b", "code", "em", "i", "mark", "s", "span", "strong",
                "sub", "sup", "u",
            }
        )
    ),
    re.IGNORECASE,
)  # fmt: skip


class _ParagraphExtractor(HTMLParser):
    """Collects the text of an HTML fragment, paragraph by paragraph."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.paragraphs = [[]]
        self._hidden = 0

    def _break(self):
        if self.paragraphs[-1]:
            self.paragraphs.append([])

    def handle_starttag(self, tag, attrs):
        if tag in _HIDDEN_ELEMENTS:
            self._hidden += 1
        elif tag in _BLOCK_ELEMENTS:
            self._break()

    def handle_endtag(self, tag):
        if tag in _HIDDEN_ELEMENTS:
            self._hidden = max(0, self._hidden - 1)
        elif tag in _BLOCK_ELEMENTS:
            self._break()

    def handle_data(self, data):
        if self._hidden:
            return
        # A blank line separates paragraphs in a description that was written
        # as plain text
        for index, part in enumerate(re.split(r"\n\s*\n", data)):
            if index > 0:
                self._break()
            self.paragraphs[-1].append(part)


def description_paragraphs(surface):
    """
    The description of a dataset as paragraphs of plain text.

    The dataset editor stores descriptions as HTML. A page that shows the
    stored string escaped would display its markup, and one that shows it
    unescaped would trust user input; reducing it to text avoids both. What is
    returned is plain text that still has to be escaped when rendered.

    A description without any HTML tags is taken as plain text and not parsed,
    so that notation like "<h>" and literal entities survive.

    Parameters
    ----------
    surface : Surface
        The dataset.

    Returns
    -------
    list of str
        The non-empty paragraphs, each on a single line.
    """
    description = surface.description or ""
    extractor = _ParagraphExtractor()
    if _HTML_TAG.search(description):
        extractor.feed(description)
        extractor.close()
    else:
        extractor.handle_data(description)
    paragraphs = (" ".join("".join(parts).split()) for parts in extractor.paragraphs)
    return [paragraph for paragraph in paragraphs if paragraph]


def _description(surface):
    """Single-line, length-limited description of a dataset."""
    description = " ".join(description_paragraphs(surface))
    if len(description) > MAX_DESCRIPTION_LENGTH:
        description = description[: MAX_DESCRIPTION_LENGTH - 1].rstrip() + "…"
    return description


def publication_metadata(surface, request):
    """
    Collect the metadata of a published dataset for its landing page.

    Parameters
    ----------
    surface : Surface
        The dataset the page is about.
    request : HttpRequest
        Request used to turn routes into absolute URLs.

    Returns
    -------
    dict
        Template context. `publication` is None for a dataset that is not
        published, which is what the template keys off.
    """
    # The related name only exists while the publication plugin is installed,
    # and only published datasets have one.
    publication = getattr(surface, "publication", None)
    if publication is None:
        return {"publication": None}

    license_infos = settings.CC_LICENSE_INFOS[publication.license]

    return {
        "publication": publication,
        "dataset_name": surface.name,
        "dataset_description": _description(surface),
        "dataset_description_paragraphs": description_paragraphs(surface),
        "dataset_authors": publication.get_authors_string(),
        "landing_page_url": request.build_absolute_uri(
            publication.get_absolute_url()
        ),
        "container_url": _reverse_absolute(
            request,
            "publication:download-container",
            short_url=publication.short_url,
        ),
        "metadata_url": _reverse_absolute(
            request, "publication:metadata", short_url=publication.short_url
        ),
        "license_url": license_infos["legal_code_url"],
        "license_title": license_infos["title"],
        "schema_org_jsonld": _jsonld(publication, request),
    }


def add_signposting_header(response, publication, request):
    """
    Add the signposting typed links of a published dataset to its landing page.

    The short link of a publication carries these links already, but it only
    redirects here, and a client that follows the redirect reads the headers of
    the page it ends up on.

    Parameters
    ----------
    response : HttpResponse
        Response to add the `Link` header to. Returned for convenience.
    publication : Publication or None
        The publication the page is about; None for an unpublished dataset,
        which gets no header.
    request : HttpRequest
        Request used to turn routes into absolute URLs.

    Returns
    -------
    HttpResponse
        The same response.
    """
    if publication is None:
        return response

    try:
        from topobank_publication.signposting import add_signposting
    except ImportError:
        # As for the schema.org description: an older plugin must not break
        # the page.
        _log.debug("Installed topobank-publication provides no signposting.")
        return response

    return add_signposting(response, publication, request)
