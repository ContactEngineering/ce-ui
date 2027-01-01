"""
Readable citations for the DOIs that analyses report.

The metadata comes from doi.org's content negotiation as CSL-JSON, which every
DOI registration agency (Crossref, DataCite, ...) serves. It is fetched by a
daily beat task (`ce_ui.tasks.fetch_citations`) and stored in
`ce_ui.models.Citation`; requests only ever read the stored copy.
"""

import logging
import re
from html import unescape
from urllib.parse import quote

import requests
from django.utils.html import strip_tags

_log = logging.getLogger(__name__)

CSL_JSON = "application/vnd.citationstyles.csl+json"
DOI_RESOLVER = "https://doi.org/"
FETCH_TIMEOUT = 20  # seconds
# The `@doi` decorators also record plain-text references; only these are DOIs
_DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$")
# More authors than this are cited as the first one, "et al."
MAX_AUTHORS = 3


def normalize_doi(doi):
    """Return the DOI in lower case, or None if `doi` is not a DOI."""
    if not isinstance(doi, str):
        return None
    doi = doi.strip()
    if not _DOI_RE.match(doi):
        return None
    return doi.lower()


def fetch_csl(doi):
    """
    Fetch the CSL-JSON of a DOI from doi.org.

    Raises `requests.RequestException` (or `ValueError` for a body that is not
    JSON) if the lookup fails.
    """
    response = requests.get(
        DOI_RESOLVER + quote(doi, safe="/"),
        headers={"Accept": CSL_JSON, "User-Agent": "contact.engineering"},
        timeout=FETCH_TIMEOUT,
    )
    response.raise_for_status()
    csl = response.json()
    if not isinstance(csl, dict):
        raise ValueError("doi.org did not return a CSL-JSON object")
    return csl


def _text(value):
    """CSL fields may be strings, numbers or lists of strings."""
    if isinstance(value, list):
        value = value[0] if value else None
    if value is None:
        return None
    # Crossref titles carry JATS/HTML markup like <i>...</i> and entities
    value = unescape(strip_tags(str(value))).strip()
    return " ".join(value.split()) or None


def _initials(given):
    """'Martin H.' -> 'M. H.', 'M.H.' -> 'M. H.', 'Jean-Pierre' -> 'J.-P.'"""
    words = []
    # Initials may follow each other without a space; a hyphen keeps them together
    for word in filter(None, re.split(r"\s+|(?<=\.)(?!-)", given)):
        parts = [part for part in word.split("-") if part]
        words.append("-".join(f"{part[0]}." for part in parts))
    return " ".join(words)


def _author(author):
    if not isinstance(author, dict):
        return None
    family = _text(author.get("family"))
    if family is None:
        return _text(author.get("literal") or author.get("name"))
    # Particles such as "van der" can be separate from the family name
    particles = (
        _text(author.get(key)) for key in ("dropping-particle", "non-dropping-particle")
    )
    family = " ".join([*filter(None, particles), family])
    given = _text(author.get("given"))
    return f"{_initials(given)} {family}" if given else family


def _authors(csl):
    names = [name for name in map(_author, csl.get("author") or []) if name]
    if not names:
        return None
    if len(names) > MAX_AUTHORS:
        return f"{names[0]} et al."
    if len(names) == 1:
        return names[0]
    return ", ".join(names[:-1]) + " and " + names[-1]


def _year(csl):
    for key in ("issued", "published-print", "published-online", "created"):
        try:
            year = csl[key]["date-parts"][0][0]
        except (KeyError, IndexError, TypeError):
            continue
        if year:
            return int(year)
    return None


def _page(csl):
    page = _text(csl.get("page"))
    if page:
        # First page of a range; en dashes occur as well as hyphens
        return re.split(r"[-\u2013]", page)[0].strip() or None
    return _text(csl.get("article-number"))


def format_citation(csl):
    """
    Turn CSL-JSON into the parts of a compact physics-style citation,

        A. Author, B. Author and C. Author, Title, Journal Vol, page (year)

    with the abbreviated journal name where the metadata has one and the full
    name otherwise. Each part is None if the metadata does not have it; the
    frontend puts them together and sets the journal in italics and the volume
    in bold.
    """
    if not isinstance(csl, dict):
        return None
    return {
        "authors": _authors(csl),
        "title": _text(csl.get("title")),
        "journal": _text(csl.get("container-title-short"))
        or _text(csl.get("container-title"))
        or _text(csl.get("publisher")),
        "volume": _text(csl.get("volume")),
        "page": _page(csl),
        "year": _year(csl),
    }
