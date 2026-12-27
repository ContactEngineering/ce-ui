from django.core.exceptions import ObjectDoesNotExist
from django.db.models import Max, Q
from django.urls import reverse
from topobank.manager.models import Topography

#: The icons of datasets and measurements, the same in every breadcrumb and as
#: in the rest of the interface. Spread into the description of a tab.
SURFACE_ICON = {"icon": "layer-group", "icon_style_prefix": "fa"}
TOPOGRAPHY_ICON = {"icon": "microscope", "icon_style_prefix": "fa"}


def prepare_context(context):
    if "extra_tabs" not in context:
        context["extra_tabs"] = []
    for tab in context["extra_tabs"]:
        tab["active"] = False


def add_generic(context, d):
    prepare_context(context)
    context["extra_tabs"] += [d]


def surface_version(surface):
    """The version of a dataset that its breadcrumb shows, or None.

    A dataset that has never been published has no versions, and its
    breadcrumb shows none. Otherwise it is the draft (the editable original)
    or one of its published versions, and the breadcrumb lets the user switch
    between them (docs/ui-design.md, "Versions").
    """
    try:
        publication = surface.publication
    except ObjectDoesNotExist:
        publication = None
    original = surface if publication is None else publication.original_surface
    latest = (
        None
        if original is None
        else original.derived_publications.aggregate(latest=Max("version"))["latest"]
    )
    if publication is None and latest is None:
        return None
    if publication is None:
        label, state = "Draft", "draft"
    else:
        label = f"Version {publication.version}"
        state = "latest" if latest in (None, publication.version) else "older"
    return {
        "version_label": label,
        "version_state": state,
        "version_number": "" if publication is None else publication.version,
        # The versions are fetched when the switch is opened
        "versions_url": (
            ""
            if original is None
            else f"{reverse('publication:publication-api-list')}?original_surface={original.pk}"
        ),
    }


def add_surface(context, surface):
    add_generic(
        context,
        {
            # The version is shown by the switch next to the name
            "title": f"{surface.name}",
            **(surface_version(surface) or {}),
            **SURFACE_ICON,
            "href": f"{reverse('ce_ui:surface-detail', kwargs=dict(pk=surface.pk))}",
            "active": True,
            "login_required": False,
            "tooltip": f"Digital surface twin '{surface.label}'",
        },
    )


def measurement_neighbours(topography):
    """The measurements before and after this one in its dataset, as
    `(previous, next)` of `(pk, name)` or None: in the order of the dataset,
    which is the one its page lists them in and the user can change.

    Two lookups of one row each, however many measurements the dataset has."""
    siblings = Topography.objects.filter(surface_id=topography.surface_id)
    position, pk = topography.position, topography.pk
    previous = (
        siblings.filter(Q(position__lt=position) | Q(position=position, pk__lt=pk))
        .order_by("-position", "-pk")
        .values_list("pk", "name")
        .first()
    )
    following = (
        siblings.filter(Q(position__gt=position) | Q(position=position, pk__gt=pk))
        .order_by("position", "pk")
        .values_list("pk", "name")
        .first()
    )
    return previous, following


def add_topography(context, topography):
    previous, following = measurement_neighbours(topography)
    topography_tab = {
        "title": f"{topography.name}",
        **TOPOGRAPHY_ICON,
        "href": reverse("ce_ui:topography-detail", kwargs=dict(pk=topography.pk)),
        "active": True,
        "login_required": False,
        "tooltip": f"Measurement '{topography.name}'",
    }
    # The arrows beside the name step through the dataset; each says where to
    for key, neighbour, label in (
        ("previous", previous, "Previous measurement"),
        ("next", following, "Next measurement"),
    ):
        if neighbour is not None:
            pk, name = neighbour
            topography_tab[f"href_{key}"] = reverse(
                "ce_ui:topography-detail", kwargs=dict(pk=pk)
            )
            topography_tab[f"tooltip_{key}"] = f"{label}: {name}"
    add_generic(context, topography_tab)
