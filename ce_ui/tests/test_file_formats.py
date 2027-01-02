"""Tests for the pages on the supported file formats and their sitemap."""

from xml.etree import ElementTree

import pytest
from topobank.manager.utils import get_reader_infos

from ce_ui.sitemap import SITEMAP_NAMESPACE
from ce_ui.views import DOCUMENTED_FILE_FORMATS


def test_page_names_the_format_in_its_head(db, client):
    response = client.get("/file-formats/lext/")

    assert response.status_code == 200
    content = response.content.decode()
    assert (
        "<title>Open Olympus LEXT (.lext) files online - contact.engineering</title>"
        in content
    )
    assert "View and analyze Olympus LEXT files (.lext) in the browser" in content
    assert (
        '<link rel="canonical" href="http://testserver/file-formats/lext/">' in content
    )
    assert "https://github.com/ContactEngineering/SurfaceTopography" in content
    assert "/SurfaceTopography/file-formats/lext/" in content


def test_unknown_format_is_not_found(db, client):
    assert client.get("/file-formats/does-not-exist/").status_code == 404


def test_overview_links_to_every_format(db, client):
    content = client.get("/file-formats/").content.decode()

    for _, file_format, _ in get_reader_infos():
        assert f'href="/file-formats/{file_format}/"' in content


def test_sitemap_lists_pages_that_exist(db, client):
    response = client.get("/sitemap-pages.xml")
    assert response["Content-Type"] == "application/xml"

    root = ElementTree.fromstring(response.content)
    locations = [loc.text for loc in root.iter(f"{{{SITEMAP_NAMESPACE}}}loc")]

    assert "http://testserver/" in locations
    assert "http://testserver/file-formats/datx/" in locations
    assert len(locations) == len(get_reader_infos()) + 2
    for location in locations:
        assert client.get(location).status_code == 200, location


@pytest.mark.parametrize("file_format", sorted(DOCUMENTED_FILE_FORMATS))
def test_documented_formats_are_supported(file_format):
    assert file_format in [identifier for _, identifier, _ in get_reader_infos()]
