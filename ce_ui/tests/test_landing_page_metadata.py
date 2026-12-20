"""Tests for the server-rendered metadata on a dataset landing page.

The page is rendered by Vue, so anything a harvester is supposed to find has to
be in the HTML the server sends. A published dataset's DOI resolves here, see
https://github.com/ContactEngineering/topobank-publication/issues/21.
"""

import json
import re
from html import unescape

import pytest
from django.urls import NoReverseMatch, reverse
from django.utils import timezone
from topobank.testing.factories import (SurfaceFactory, Topography1DFactory,
                                        UserFactory)
from topobank_publication.models import Publication


def _has_schema_org_support():
    """Whether the installed publication plugin can describe a dataset.

    The schema.org description and the endpoint serving it arrived together in
    one release of topobank-publication; an older one renders the rest of the
    metadata and simply omits those parts.
    """
    try:
        import topobank_publication.schema_org  # noqa: F401

        reverse("publication:metadata", kwargs={"short_url": "abcde"})
    except (ImportError, NoReverseMatch):
        return False
    return True


requires_schema_org = pytest.mark.skipif(
    not _has_schema_org_support(),
    reason="installed topobank-publication has no schema.org description",
)

AUTHORS = [
    {
        "first_name": "Harry",
        "last_name": "Potter",
        "orcid_id": "9999-9999-9999-9999",
        "affiliations": [{"name": "Hogwarts", "ror_id": ""}],
    },
    {
        "first_name": "Hermione",
        "last_name": "Granger",
        "orcid_id": "",
        "affiliations": [{"name": "Hogwarts", "ror_id": ""}],
    },
]


@pytest.fixture
def published(db, settings, orcid_socialapp):
    """A published dataset with a DOI."""
    settings.PUBLICATION_DOI_MANDATORY = False
    user = UserFactory()
    surface = SurfaceFactory(
        created_by=user,
        name="Microcrystalline Diamond",
        description="MCD surface topography measured using TEM, AFM and Stylus.",
    )
    Topography1DFactory(surface=surface)
    publication = Publication.publish(surface, "ccby-4.0", user, AUTHORS)
    publication.doi_name = "10.12345/ce-abcde"
    publication.doi_state = Publication.DOI_STATE_FINDABLE
    publication.save()
    return publication


@pytest.fixture
def unpublished(db, orcid_socialapp):
    user = UserFactory()
    surface = SurfaceFactory(created_by=user, name="Work in progress")
    Topography1DFactory(surface=surface)
    return surface


def _get(client, surface):
    response = client.get(
        reverse("ce_ui:surface-detail", kwargs={"pk": surface.pk})
    )
    assert response.status_code == 200
    return response.content.decode()


def _meta(html, name):
    """Attribute values of the meta tags with this name, order preserved."""
    return re.findall(rf'<meta name="{name}"\s+content="([^"]*)"', html)


def _links(html, relation):
    """Targets of the link elements with this relation, order preserved."""
    return re.findall(rf'<link rel="{relation}"\s+href="([^"]*)"', html)


def _jsonld(html):
    match = re.search(
        r'<script type="application/ld\+json">(.*?)</script>', html, re.S
    )
    return json.loads(match.group(1)) if match else None


@pytest.mark.django_db
def test_title_names_the_dataset(client, published):
    html = _get(client, published.surface)

    assert "<title>" in html
    assert "Microcrystalline Diamond - contact.engineering" in html


@pytest.mark.django_db
def test_description_and_authors_are_rendered(client, published):
    html = _get(client, published.surface)

    assert _meta(html, "description") == [
        "MCD surface topography measured using TEM, AFM and Stylus."
    ]
    assert _meta(html, "author") == ["Harry Potter, Hermione Granger"]


@requires_schema_org
@pytest.mark.django_db
def test_schema_org_description_is_embedded(client, published):
    """This is what a harvester that does not run JavaScript reads."""
    described = _jsonld(_get(client, published.surface))

    assert described["@type"] == "Dataset"
    assert described["name"] == "Microcrystalline Diamond"
    assert described["identifier"] == "https://doi.org/10.12345/ce-abcde"
    assert described["distribution"][0]["@type"] == "DataDownload"


@pytest.mark.django_db
def test_citation_metadata_is_rendered(client, published):
    html = _get(client, published.surface)

    assert _meta(html, "citation_title") == ["Microcrystalline Diamond"]
    assert _meta(html, "citation_author") == ["Potter, Harry", "Granger, Hermione"]
    assert _meta(html, "citation_doi") == ["10.12345/ce-abcde"]
    # The template renders the timestamp with `|date`, which converts to the
    # active timezone. Comparing against the raw UTC value made this fail for
    # the two hours a day when the two are on different dates.
    assert _meta(html, "citation_publication_date") == [
        timezone.localtime(published.datetime).strftime("%Y/%m/%d")
    ]


@pytest.mark.django_db
def test_typed_links_are_rendered(client, published):
    html = _get(client, published.surface)

    assert _links(html, "cite-as") == ["https://doi.org/10.12345/ce-abcde"]
    assert _links(html, "license") == [
        "https://creativecommons.org/licenses/by/4.0/legalcode"
    ]
    assert _links(html, "item")[0].endswith(
        reverse(
            "publication:download-container",
            kwargs={"short_url": published.short_url},
        )
    )


@requires_schema_org
@pytest.mark.django_db
def test_description_of_the_dataset_is_linked(client, published):
    html = _get(client, published.surface)

    assert _links(html, "describedby")[0].endswith(
        reverse("publication:metadata", kwargs={"short_url": published.short_url})
    )


def _visible_text(html):
    """Text of a page as a client that does not run JavaScript reads it.

    Mirrors the check F-UJI applies before it trusts a landing page: scripts,
    styles, the title and `noscript` content do not count.
    """
    html = re.sub(
        r"<(script|style|title|noscript)\b.*?</\1>", "", html, flags=re.S | re.I
    )
    # Character references are decoded before counting: `&nbsp;` is one
    # character of white space to a reader, not six visible ones
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", html)).split())


# F-UJI takes a page with no more visible text than this for an app shell,
# renders it in a headless browser instead and, if that fails, ignores it.
APP_SHELL_TEXT_LIMIT = 150


@pytest.mark.django_db
def test_summary_of_the_dataset_is_readable_without_javascript(client, published):
    text = _visible_text(_get(client, published.surface))

    assert "Microcrystalline Diamond" in text
    assert "Harry Potter, Hermione Granger" in text
    assert "MCD surface topography measured using TEM, AFM and Stylus." in text
    assert "https://doi.org/10.12345/ce-abcde" in text
    assert "Creative Commons Attribution 4.0 International Public License" in text
    assert "Loading..." not in text


@pytest.mark.django_db
def test_page_is_not_mistaken_for_an_app_shell(client, published):
    """Even a dataset with a short name and no description has enough text."""
    published.surface.name = "A"
    published.surface.description = ""
    published.surface.save()
    published.doi_name = ""
    published.save()

    text = _visible_text(_get(client, published.surface))

    assert len(text) > APP_SHELL_TEXT_LIMIT


@pytest.mark.django_db
def test_rich_text_description_is_readable(client, published):
    """The dataset editor stores HTML, which must not show up as markup."""
    published.surface.description = (
        "<p>Measured with <strong>AFM</strong> &amp; stylus.</p>"
        "<ul><li><p>First scan</p></li><li><p>Second scan</p></li></ul>"
    )
    published.surface.save()

    html = _get(client, published.surface)
    summary = html.split("<article")[1].split("</article>")[0]

    assert "Measured with AFM & stylus. First scan Second scan" in _visible_text(html)
    # No markup of the description survives, neither rendered nor spelled out
    assert "<strong>" not in summary and "&lt;" not in summary
    # One paragraph per block of the description
    assert "<p>Measured with AFM &amp; stylus.</p>" in summary
    assert "<p>First scan</p>" in summary
    assert [unescape(value) for value in _meta(html, "description")] == [
        "Measured with AFM & stylus. First scan Second scan"
    ]


@pytest.mark.django_db
def test_plain_text_description_keeps_its_paragraphs(client, published):
    published.surface.description = "First paragraph,\nstill the first.\n\nSecond."
    published.surface.save()

    html = _get(client, published.surface)

    assert "<p>First paragraph, still the first.</p>" in html
    assert "<p>Second.</p>" in html


@pytest.mark.django_db
def test_plain_text_description_keeps_angle_brackets(client, published):
    """A description without HTML tags is plain text, not markup to drop."""
    # "<a-b>" and "<b:c>" start like tags of the editor, but are not
    published.surface.description = (
        "Mean height <h> = 3 nm & rms < 1 nm, see <a-b> and <b:c>."
    )
    published.surface.save()

    html = _get(client, published.surface)

    expected = "Mean height <h> = 3 nm & rms < 1 nm, see <a-b> and <b:c>."
    assert (
        "<p>Mean height &lt;h&gt; = 3 nm &amp; rms &lt; 1 nm, "
        "see &lt;a-b&gt; and &lt;b:c&gt;.</p>"
    ) in html
    assert [unescape(value) for value in _meta(html, "description")] == [expected]


@pytest.mark.django_db
def test_summary_does_not_render_markup_of_the_description(client, published):
    published.surface.description = (
        "Trouble: <b>bold</b> <script>alert(1)</script> 1 < 2 &lt;i&gt;"
    )
    published.surface.save()

    html = _get(client, published.surface)
    summary = html.split("<article")[1].split("</article>")[0]

    # Markup is dropped, scripts with their content, and what remains is text
    assert "<b>" not in summary and "<script" not in summary
    assert "alert(1)" not in summary
    assert "<p>Trouble: bold 1 &lt; 2 &lt;i&gt;</p>" in summary


@requires_schema_org
@pytest.mark.django_db
def test_typed_links_are_sent_as_a_header_too(client, published):
    """The short link only redirects here; its headers are lost on the way."""
    response = client.get(
        reverse("ce_ui:surface-detail", kwargs={"pk": published.surface.pk})
    )

    link = response["Link"]
    assert '<https://doi.org/10.12345/ce-abcde>; rel="cite-as"' in link
    assert 'rel="describedby"; type="application/ld+json"' in link
    assert 'rel="item"; type="application/zip"' in link


@pytest.mark.django_db
def test_unpublished_dataset_sends_no_typed_links(client, unpublished):
    unpublished.grant_permission(unpublished.created_by, "view")
    client.force_login(unpublished.created_by)

    response = client.get(
        reverse("ce_ui:surface-detail", kwargs={"pk": unpublished.pk})
    )

    assert "Link" not in response
    assert "Loading..." in response.content.decode()


@pytest.mark.django_db
def test_only_authors_with_an_orcid_are_linked(client, published):
    html = _get(client, published.surface)

    assert _links(html, "author") == ["https://orcid.org/9999-9999-9999-9999"]


@pytest.mark.django_db
def test_unpublished_dataset_keeps_the_generic_head(client, unpublished):
    """An unpublished dataset is not public and has nothing to advertise."""
    unpublished.grant_permission(unpublished.created_by, "view")
    client.force_login(unpublished.created_by)

    html = _get(client, unpublished)

    assert "contact.engineering - A surface topography cloud database" in html
    assert _jsonld(html) is None
    assert _meta(html, "citation_title") == []
    assert _links(html, "cite-as") == []


@requires_schema_org
@pytest.mark.django_db
def test_script_terminator_in_metadata_cannot_break_out(client, published):
    """A description is user input and ends up inside a <script> element."""
    published.surface.description = "Trouble: </script><script>alert(1)</script>"
    published.surface.save()

    html = _get(client, published.surface)

    assert "<script>alert(1)</script>" not in html
    assert _jsonld(html)["description"].startswith("Trouble:")
