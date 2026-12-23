import datetime

import pytest
import requests
from django.urls import reverse
from django.utils import timezone
from topobank.testing.factories import (Topography1DFactory,
                                        TopographyAnalysisFactory)

from ce_ui.citations import _initials, format_citation, normalize_doi
from ce_ui.models import Citation
from ce_ui.tasks import fetch_citations

# Abridged from what doi.org returns for these DOIs
PASTEWKA_ROBBINS = {
    "type": "article-journal",
    "title": "Contact area of rough spheres: Large scale simulations and simple "
    "scaling laws",
    "container-title": "Applied Physics Letters",
    "volume": "108",
    "issue": "22",
    "article-number": "221601",
    "author": [
        {"given": "Lars", "family": "Pastewka", "sequence": "first"},
        {"given": "Mark O.", "family": "Robbins", "sequence": "additional"},
    ],
    "issued": {"date-parts": [[2016, 5, 30]]},
}
WANG_MUESER = {
    "title": "On the Usefulness of the Height-Difference-Autocorrelation Function "
    "for Contact Mechanics",
    "container-title": "Tribology International",
    "container-title-short": "Tribology International",
    "volume": "123",
    "page": "224-233",
    "author": [{"given": "Anle", "family": "Wang"}, {"given": "Martin H.", "family": "Müser"}],
    "issued": {"date-parts": [[2018, 7]]},
}


def test_normalize_doi():
    assert normalize_doi("10.1063/1.4950802") == "10.1063/1.4950802"
    assert normalize_doi(" 10.1088/2051-672X/AC860A ") == "10.1088/2051-672x/ac860a"
    # The `@doi` decorators also record plain-text references
    assert normalize_doi("Hockney, Methods Comput. Phys. 9, 135 (1970)") is None
    assert normalize_doi(None) is None


def test_format_citation_with_article_number_and_full_journal_name():
    assert format_citation(PASTEWKA_ROBBINS) == {
        "authors": "L. Pastewka and M. O. Robbins",
        "title": "Contact area of rough spheres: Large scale simulations and simple "
        "scaling laws",
        "journal": "Applied Physics Letters",
        "volume": "108",
        "page": "221601",
        "year": 2016,
    }


def test_format_citation_with_page_range():
    citation = format_citation(WANG_MUESER)
    assert citation["authors"] == "A. Wang and M. H. Müser"
    assert citation["page"] == "224"
    assert citation["year"] == 2018


def test_format_citation_prefers_abbreviated_journal_and_abridges_authors():
    citation = format_citation(
        {
            "title": "<i>Ab initio</i>  roughness &amp; contact",
            "container-title": ["Surface Topography: Metrology and Properties"],
            "container-title-short": ["Surf. Topogr.: Metrol. Prop."],
            "author": [
                {"given": "Jean-Pierre", "family": "A"},
                {"given": "B", "family": "B"},
                {"given": "C", "family": "C"},
                {"literal": "The Consortium"},
            ],
        }
    )
    assert citation["journal"] == "Surf. Topogr.: Metrol. Prop."
    assert citation["authors"] == "J.-P. A et al."
    assert citation["title"] == "Ab initio roughness & contact"
    assert citation["volume"] is None
    assert citation["page"] is None
    assert citation["year"] is None


@pytest.mark.parametrize(
    "given, initials",
    [
        ("Martin H.", "M. H."),
        ("M. H.", "M. H."),
        ("M.H.", "M. H."),
        ("M.H.J.", "M. H. J."),
        ("M", "M."),
        ("Jean-Pierre", "J.-P."),
        ("J.-P.", "J.-P."),
        ("J.-P.M.", "J.-P. M."),
    ],
)
def test_initials(given, initials):
    assert _initials(given) == initials


@pytest.mark.parametrize(
    "author, name",
    [
        (
            {"given": "J.D.", "non-dropping-particle": "van der", "family": "Waals"},
            "J. D. van der Waals",
        ),
        (
            {"given": "Alexander", "dropping-particle": "von", "family": "Humboldt"},
            "A. von Humboldt",
        ),
        ({"non-dropping-particle": "de", "family": "Gennes"}, "de Gennes"),
    ],
)
def test_particles_belong_to_the_surname(author, name):
    assert format_citation({"author": [author]})["authors"] == name


@pytest.fixture
def analysis_with_dois(db):
    def make(dois):
        return TopographyAnalysisFactory(
            subject_topography=Topography1DFactory(), dois=dois
        )

    return make


@pytest.fixture
def doi_org(monkeypatch):
    """Stand in for doi.org, recording the DOIs looked up."""
    looked_up = []
    responses = {
        "10.1063/1.4950802": PASTEWKA_ROBBINS,
        "10.1016/j.triboint.2018.02.036": WANG_MUESER,
    }

    def fetch(doi):
        looked_up.append(doi)
        if doi not in responses:
            raise requests.HTTPError("404 Client Error: Not Found")
        return responses[doi]

    monkeypatch.setattr("ce_ui.citations.fetch_csl", fetch)
    return looked_up


@pytest.mark.django_db
def test_fetch_citations_stores_what_doi_org_returns(analysis_with_dois, doi_org):
    analysis_with_dois(["10.1063/1.4950802", "Hockney, Methods Comput. Phys. 9"])
    analysis_with_dois(["10.1016/J.TRIBOINT.2018.02.036", "10.9999/missing"])
    fetch_citations()
    assert sorted(doi_org) == [
        "10.1016/j.triboint.2018.02.036",
        "10.1063/1.4950802",
        "10.9999/missing",
    ]
    assert Citation.objects.get(doi="10.1063/1.4950802").csl == PASTEWKA_ROBBINS
    missing = Citation.objects.get(doi="10.9999/missing")
    assert missing.csl is None
    assert "404" in missing.error

    # A successful lookup is not repeated, a failed one only after a while
    doi_org.clear()
    fetch_citations()
    assert doi_org == []
    Citation.objects.filter(doi="10.9999/missing").update(
        fetched_at=timezone.now() - datetime.timedelta(days=8)
    )
    fetch_citations()
    assert doi_org == ["10.9999/missing"]


@pytest.mark.django_db
def test_citations_endpoint(client):
    Citation.objects.create(doi="10.1063/1.4950802", csl=PASTEWKA_ROBBINS)
    Citation.objects.create(doi="10.9999/missing", csl=None, error="404")
    response = client.get(
        reverse("ce_ui:citations"),
        {"doi": ["10.1063/1.4950802", "10.9999/missing", "10.1/unknown", "Hockney"]},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["10.1063/1.4950802"]["authors"] == "L. Pastewka and M. O. Robbins"
    assert data["10.9999/missing"] is None
    assert data["10.1/unknown"] is None
    assert data["Hockney"] is None
