"""Tests for the breadcrumb navigation tabs.

The interesting part is `add_topography`, which links to the previous and next
measurement of the *same* dataset so that they can be stepped through from the
detail page.
"""

import pytest
from django.urls import reverse
from topobank.testing.factories import (SurfaceFactory, Topography1DFactory,
                                        UserFactory)
from topobank_publication.models import Publication

from ce_ui import breadcrumb


def titles(context):
    return [tab["title"] for tab in context["extra_tabs"]]


def test_context_without_tabs_gets_a_tab_list():
    context = {}

    breadcrumb.prepare_context(context)

    assert context["extra_tabs"] == []


def test_adding_a_tab_deactivates_the_ones_before_it():
    context = {"extra_tabs": [{"title": "Datasets", "active": True}]}

    breadcrumb.add_generic(context, {"title": "Analyze", "active": True})

    # Only the tab added last is the current one
    assert [tab["active"] for tab in context["extra_tabs"]] == [False, True]
    assert titles(context) == ["Datasets", "Analyze"]


@pytest.mark.django_db
def test_dataset_tab_points_at_the_dataset():
    surface = SurfaceFactory()
    context = {}

    breadcrumb.add_surface(context, surface)

    (tab,) = context["extra_tabs"]
    assert tab["title"] == surface.name
    assert tab["href"] == reverse("ce_ui:surface-detail", kwargs={"pk": surface.pk})
    assert tab["active"] is True
    assert tab["login_required"] is False


@pytest.mark.django_db
def test_measurement_tab_links_to_both_neighbours():
    surface = SurfaceFactory()
    first, middle, last = (Topography1DFactory(surface=surface) for _ in range(3))
    context = {}

    breadcrumb.add_topography(context, middle)

    (tab,) = context["extra_tabs"]
    assert tab["title"] == middle.name
    assert tab["href"] == reverse(
        "ce_ui:topography-detail", kwargs={"pk": middle.pk}
    )
    assert tab["href_previous"] == reverse(
        "ce_ui:topography-detail", kwargs={"pk": first.pk}
    )
    assert tab["href_next"] == reverse(
        "ce_ui:topography-detail", kwargs={"pk": last.pk}
    )


@pytest.mark.django_db
def test_first_measurement_has_no_previous_and_last_has_no_next():
    surface = SurfaceFactory()
    first, _, last = (Topography1DFactory(surface=surface) for _ in range(3))

    first_context = {}
    breadcrumb.add_topography(first_context, first)
    last_context = {}
    breadcrumb.add_topography(last_context, last)

    (first_tab,) = first_context["extra_tabs"]
    (last_tab,) = last_context["extra_tabs"]
    assert "href_previous" not in first_tab
    assert "href_next" in first_tab
    assert "href_next" not in last_tab
    assert "href_previous" in last_tab


@pytest.mark.django_db
def test_a_lone_measurement_has_no_neighbours():
    topography = Topography1DFactory(surface=SurfaceFactory())
    context = {}

    breadcrumb.add_topography(context, topography)

    (tab,) = context["extra_tabs"]
    assert "href_next" not in tab
    assert "href_previous" not in tab


@pytest.mark.django_db
def test_neighbours_never_come_from_another_dataset():
    surface = SurfaceFactory()
    other_surface = SurfaceFactory()
    first = Topography1DFactory(surface=surface)
    # Created in between, so its primary key falls between the two measurements
    # of `surface`: stepping through must skip it regardless.
    Topography1DFactory(surface=other_surface)
    second = Topography1DFactory(surface=surface)

    context = {}
    breadcrumb.add_topography(context, first)

    (tab,) = context["extra_tabs"]
    assert tab["href_next"] == reverse(
        "ce_ui:topography-detail", kwargs={"pk": second.pk}
    )


AUTHORS = [
    {
        "first_name": "Harry",
        "last_name": "Potter",
        "orcid_id": "",
        "affiliations": [{"name": "Hogwarts", "ror_id": ""}],
    },
]


@pytest.fixture
def draft(db, settings, orcid_socialapp):
    """A dataset that has been published twice."""
    settings.PUBLICATION_DOI_MANDATORY = False
    settings.MIN_SECONDS_BETWEEN_SAME_SURFACE_PUBLICATIONS = None
    user = UserFactory()
    surface = SurfaceFactory(created_by=user, name="Diamond")
    Topography1DFactory(surface=surface)
    Publication.publish(surface, "ccby-4.0", user, AUTHORS)
    Publication.publish(surface, "ccby-4.0", user, AUTHORS)
    return surface


def dataset_tab(surface):
    context = {}
    breadcrumb.add_surface(context, surface)
    (tab,) = context["extra_tabs"]
    return tab


@pytest.mark.django_db
def test_a_dataset_never_published_shows_no_version():
    tab = dataset_tab(SurfaceFactory())

    assert "version_label" not in tab


def test_the_original_of_a_published_dataset_is_the_draft(draft):
    tab = dataset_tab(draft)

    assert tab["title"] == "Diamond"
    assert tab["version_label"] == "Draft"
    assert tab["version_state"] == "draft"
    assert tab["version_number"] == ""
    assert tab["versions_url"].endswith(f"?original_surface={draft.pk}")


def test_versions_say_whether_they_are_the_latest(draft):
    first, second = (
        publication.surface
        for publication in draft.derived_publications.order_by("version")
    )

    older, latest = dataset_tab(first), dataset_tab(second)

    # The version is in the switch, not in the title
    assert older["title"] == latest["title"] == "Diamond"
    assert (older["version_label"], older["version_state"]) == ("Version 1", "older")
    assert (latest["version_label"], latest["version_state"]) == (
        "Version 2",
        "latest",
    )
    assert latest["version_number"] == 2
    # Both list the versions of the same draft
    assert older["versions_url"] == latest["versions_url"] == dataset_tab(draft)["versions_url"]
