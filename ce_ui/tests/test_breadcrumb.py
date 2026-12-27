"""Tests for the breadcrumb navigation tabs.

The interesting part is `add_topography`, which links to the previous and next
measurement of the *same* dataset so that they can be stepped through from the
detail page.
"""

import pytest
from django.urls import reverse
from topobank.testing.factories import (SurfaceFactory, Topography1DFactory,
                                        UserFactory)
from topobank.authorization import get_anonymous_user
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
def test_the_arrows_say_where_they_go():
    surface = SurfaceFactory()
    first, middle, last = (
        Topography1DFactory(surface=surface, name=name)
        for name in ("First", "Tom's & Ann's <scan>", "Last")
    )
    context = {}

    breadcrumb.add_topography(context, middle)

    (tab,) = context["extra_tabs"]
    assert tab["tooltip"] == "Measurement 'Tom's & Ann's <scan>'"
    assert tab["tooltip_previous"] == "Previous measurement: First"
    assert tab["tooltip_next"] == "Next measurement: Last"


@pytest.mark.django_db
def test_the_arrows_follow_the_order_of_the_dataset():
    """Which the user can change, and is then not the order of creation."""
    surface = SurfaceFactory()
    a, b, c = (Topography1DFactory(surface=surface) for _ in range(3))
    surface.set_measurement_order([c, a, b])
    # As the page reads them: with the positions they have now
    a.refresh_from_db()
    c.refresh_from_db()
    context = {}

    breadcrumb.add_topography(context, a)

    (tab,) = context["extra_tabs"]
    assert tab["href_previous"] == reverse(
        "ce_ui:topography-detail", kwargs={"pk": c.pk}
    )
    assert tab["href_next"] == reverse("ce_ui:topography-detail", kwargs={"pk": b.pk})

    context = {}
    breadcrumb.add_topography(context, c)
    (tab,) = context["extra_tabs"]
    assert "href_previous" not in tab
    assert tab["href_next"] == reverse("ce_ui:topography-detail", kwargs={"pk": a.pk})


@pytest.mark.django_db
def test_the_neighbours_are_looked_up_one_row_each(django_assert_num_queries):
    """However many measurements the dataset has."""
    surface = SurfaceFactory()
    topographies = [Topography1DFactory(surface=surface) for _ in range(5)]

    with django_assert_num_queries(2):
        previous, following = breadcrumb.measurement_neighbours(topographies[2])

    assert previous[0] == topographies[1].pk
    assert following[0] == topographies[3].pk


@pytest.mark.django_db
def test_names_reach_the_page_as_they_are(client):
    """In the script of the page, not escaped for HTML, which a tooltip would
    show as `&#x27;` and `&amp;`."""
    surface = SurfaceFactory()
    surface.grant_permission(get_anonymous_user(), "view")
    first = Topography1DFactory(surface=surface, name="Tom's & Ann's <scan>")
    second = Topography1DFactory(surface=surface, name="Second")

    response = client.get(
        reverse("ce_ui:topography-detail", kwargs={"pk": second.pk})
    )

    assert response.status_code == 200
    page = response.content.decode()
    assert "&#x27;" not in page.split("const breadcrumbs")[1].split("appProps")[0]
    assert "&amp;" not in page.split("const breadcrumbs")[1].split("appProps")[0]
    # `escapejs` writes the characters that could end the string or the script
    # as escapes, which JavaScript reads back as the name
    assert (
        "tooltip_previous: 'Previous measurement: "
        "Tom\\u0027s \\u0026 Ann\\u0027s \\u003Cscan\\u003E'" in page
    )
    assert first.name not in page.split("const breadcrumbs")[1].split("appProps")[0]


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
