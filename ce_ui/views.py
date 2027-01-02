import logging
from html import unescape

from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied
from django.db.models import Prefetch, Q
from django.http import Http404, JsonResponse
from django.urls import reverse
from django.views.decorators.http import require_GET
from django.views.generic import (DetailView, ListView, RedirectView,
                                  TemplateView, UpdateView)
from SurfaceTopography.IO import lookup_reader_by_format
from termsandconditions.models import TermsAndConditions
from termsandconditions.views import (AcceptTermsView, GetTermsViewMixin,
                                      TermsView)
from topobank.analysis.models import Workflow
from topobank.authorization import get_anonymous_user
from topobank.analysis.registry import get_implementation, get_workflow_names
from topobank.manager.models import Surface, Topography
from topobank.manager.utils import (get_reader_infos, subjects_from_base64,
                                    subjects_to_base64)
from topobank_publication.models import PublicationCollection
from topobank_publication.serializers import PublicationCollectionSerializer
from topobank_rest_api.analysis.serializers import WorkflowDetailSerializer
from topobank_rest_api.manager.v1.serializers import (SurfaceSerializer,
                                                      TopographySerializer)
from topobank_rest_api.manager.v2.serializers import SurfaceV2Serializer

try:
    # The thumbnails of the measurement summaries lie in their derived folders
    from topobank_rest_api.manager.derived import prefetch_derived_files
except ImportError:  # topobank-rest-api reads the deprecated `thumbnail` field
    prefetch_derived_files = None

from ce_ui import breadcrumb
from ce_ui.citations import format_citation, normalize_doi
from ce_ui.models import Citation
from ce_ui.publication_metadata import (add_signposting_header,
                                        publication_metadata)
from ce_ui.users.models import User

ORDER_BY_CHOICES = {"name": "name", "-creation_datetime": "date"}
SHARING_STATUS_FILTER_CHOICES = {
    "all": "All accessible datasets",
    "own": "Unpublished datasets created by me",
    "others": "Unpublished datasets created by others",
    "published": "Published datasets",
}
TREE_MODE_CHOICES = ["surface list", "tag tree"]

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 10

DEFAULT_SELECT_TAB_STATE = {
    "search_term": "",  # empty string means: no search
    "order_by": "-creation_datetime",
    "sharing_status": "all",
    "tree_mode": "surface list",
    "page_size": 10,
    "current_page": 1,
    # all these values are the default if no filter has been applied
    # and the page is loaded the first time
}

DEFAULT_CONTAINER_FILENAME = "digital_surface_twin.zip"

_log = logging.getLogger(__name__)


class AppView(TemplateView):
    template_name = "app.html"
    vue_component = None

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        context["vue_component"] = self.vue_component
        context["extra_tabs"] = []

        return context


class AppDetailView(DetailView):
    template_name = "app.html"
    vue_component = None
    serializer_class = None

    def get_serializer_class(self):
        return self.serializer_class

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        context["vue_component"] = self.vue_component
        context["extra_tabs"] = []
        context["serialized_object"] = self.get_serializer_class()(
            self.object, context={"request": self.request}
        ).data

        return context


class DataSetListView(AppView):
    vue_component = "DatasetList"


class DatasetDetailView(AppDetailView):
    model = Surface
    vue_component = "DatasetDetail"
    # The v2 serializer does not inline full measurement representations (the
    # page fetches those asynchronously), so rendering this page costs a
    # handful of queries instead of ~10 per measurement.
    serializer_class = SurfaceV2Serializer
    # Extends app.html and adds server-rendered metadata to its head
    template_name = "dataset_detail.html"

    def get_queryset(self):
        # Everything the v2 serializer touches, so serialization does not
        # degenerate into per-relation queries
        if prefetch_derived_files is None:
            thumbnails = ["topography_set__thumbnail"]
        else:
            thumbnails = [
                Prefetch(
                    "topography_set",
                    queryset=Topography.objects.select_related("derived"),
                ),
                prefetch_derived_files("topography_set__derived"),
            ]
        qs = Surface.objects.select_related(
            "permissions",
            "created_by",
            "updated_by",
            "owned_by",
            "attachments",
        ).prefetch_related(
            *thumbnails,
            "properties",
            "tags",
            "permissions__user_permissions__user",
        )
        if hasattr(Surface, "publication"):
            # Only present when the publication plugin is installed
            qs = qs.select_related("publication")
        return qs

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        #
        # Check permissions
        #
        if not self.object.has_permission(self.request.user, "view"):
            raise PermissionDenied()

        #
        # Breadcrumb navigation
        #
        breadcrumb.add_surface(context, self.object)

        #
        # Metadata for harvesters, see `dataset_detail.html`
        #
        context.update(publication_metadata(self.object, self.request))

        return context

    def render_to_response(self, context, **response_kwargs):
        response = super().render_to_response(context, **response_kwargs)
        # The same typed links as in the head of the page, for clients that
        # read headers only
        return add_signposting_header(
            response, context.get("publication"), self.request
        )


class DatasetCollectionPublishView(AppView):
    vue_component = "DatasetCollectionPublish"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        #
        # Breadcrumb navigation
        #
        breadcrumb.add_generic(
            context,
            {
                "title": "Publish collection",
                "icon": "paper-plane",
                "icon_style_prefix": "far",
                "active": True,
                "login_required": True,
            },
        )

        return context


class DatasetCollectionView(AppDetailView):
    model = PublicationCollection
    vue_component = "DatasetCollection"
    serializer_class = PublicationCollectionSerializer

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        #
        # Breadcrumb navigation
        #
        breadcrumb.add_generic(
            context,
            {
                "title": "Dataset collection",
                "icon": "cubes",
                "icon_style_prefix": "far",
                "active": True,
                "login_required": False,
            },
        )

        return context


class DatasetCollectionListView(AppView):
    vue_component = "DatasetCollectionList"


class DatasetPublishView(AppDetailView):
    model = Surface
    vue_component = "DatasetPublish"
    serializer_class = SurfaceSerializer

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        #
        # Check permissions
        #
        if not self.object.has_permission(self.request.user, "full"):
            raise PermissionDenied()

        #
        # Breadcrumb navigation
        #
        breadcrumb.add_surface(context, self.object)
        breadcrumb.add_generic(
            context,
            {
                "title": "Publish dataset",
                "icon": "paper-plane",
                "icon_style_prefix": "far",
                "href": f"{reverse('ce_ui:dataset-publish', kwargs=dict(pk=self.object.id))}",
                "active": True,
                "login_required": True,
                "tooltip": f"Publish '{self.object.label}'",
            },
        )

        return context


class TopographyDetailView(AppDetailView):
    model = Topography
    vue_component = "TopographyDetail"
    serializer_class = TopographySerializer

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        #
        # Check permissions
        #
        if not self.object.has_permission(self.request.user, "view"):
            raise PermissionDenied()

        #
        # Breadcrumb navigation
        #
        breadcrumb.add_surface(context, self.object.surface)
        breadcrumb.add_topography(context, self.object)

        return context


def extra_tabs_if_single_item_selected(context, subjects):
    """Return contribution to context for opening extra tabs if a single topography/surface is selected.

    Parameters
    ----------
    topographies: list of topographies
        Use here the result of function `utils.selected_instances`.

    surfaces: list of surfaces
        Use here the result of function `utils.selected_instances`.

    Returns
    -------
    Sequence of dicts, each dict corresponds to an extra tab.

    """
    surfaces = [x for x in subjects if isinstance(x, Surface)]
    topographies = [x for x in subjects if isinstance(x, Topography)]
    if len(topographies) == 1 and len(surfaces) == 0:
        # exactly one topography was selected -> show also tabs of topography
        topo = topographies[0]
        breadcrumb.add_generic(
            context,
            {
                "title": f"{topo.surface.label}",
                **breadcrumb.SURFACE_ICON,
                "href": f"{reverse('ce_ui:surface-detail', kwargs=dict(pk=topo.surface.pk))}",
                "active": False,
                "login_required": False,
                "tooltip": f"Digital surface twin '{topo.surface.label}'",
            },
        )
        breadcrumb.add_generic(
            context,
            {
                "title": f"{topo.name}",
                **breadcrumb.TOPOGRAPHY_ICON,
                "href": f"{reverse('ce_ui:topography-detail', kwargs=dict(pk=topo.pk))}",
                "active": False,
                "login_required": False,
                "tooltip": f"Measurement '{topo.name}'",
            },
        )
    elif len(surfaces) == 1 and all(t.surface == surfaces[0] for t in topographies):
        # exactly one surface was selected -> show also tab of surface
        surface = surfaces[0]
        breadcrumb.add_generic(
            context,
            {
                "title": f"{surface.label}",
                **breadcrumb.SURFACE_ICON,
                "href": f"{reverse('ce_ui:surface-detail', kwargs=dict(pk=surface.pk))}",
                "active": False,
                "login_required": False,
                "tooltip": f"Digital surface twin '{surface.label}'",
            },
        )


def _safe_subjects_from_request(request):
    """Decode the ``subjects`` GET parameter without ever raising.

    Returns an empty list when the parameter is missing/empty or cannot be
    decoded (e.g. malformed base64 or JSON), instead of bubbling up an
    AttributeError / binascii.Error / JSONDecodeError as a 500 error.
    """
    encoded = request.GET.get("subjects")
    if not encoded:
        return []
    try:
        return subjects_from_base64(encoded, user=request.user)
    except Exception:
        _log.warning("Could not decode 'subjects' parameter %r; ignoring.", encoded)
        return []


class AnalysisDetailView(AppDetailView):
    vue_component = "AnalysisDetail"
    serializer_class = WorkflowDetailSerializer

    def get_object(self, queryset=None):
        # ``Workflow`` is a registry-backed plain Python class, not a Django
        # model, so the default ``DetailView`` ORM lookup does not apply.
        # Resolve the workflow by its name (the URL slug) from the registry.
        name = self.kwargs.get(self.slug_url_kwarg)
        if get_implementation(name=name) is None:
            raise Http404(f"No workflow named '{name}'.")
        return Workflow(name=name)

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        workflow = self.object
        # Check if user is allowed to use this function
        if workflow.name not in get_workflow_names():
            raise PermissionDenied()

        # Decide whether to open extra tabs for surface/topography details
        subjects = _safe_subjects_from_request(self.request)
        extra_tabs_if_single_item_selected(context, subjects)
        subjects = subjects_to_base64(subjects)
        breadcrumb.add_generic(
            context,
            {
                "title": "Analyze",
                "icon": "chart-area",
                "href": f"{reverse('ce_ui:results-list')}?subjects={subjects}",
                "active": False,
                "login_required": False,
                "tooltip": "Results for selected workflow",
            },
        )
        breadcrumb.add_generic(
            context,
            {
                "title": f"{workflow.display_name}",
                "icon": "chart-area",
                "href": f"{self.request.path}?subjects={subjects}",
                "active": True,
                "login_required": False,
                "tooltip": f"Results for workflow '{workflow.display_name}'",
                "show_basket": True,
            },
        )

        return context


class AnalysisListView(AppView):
    vue_component = "AnalysisList"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        subjects = _safe_subjects_from_request(self.request)
        extra_tabs_if_single_item_selected(context, subjects)

        # Decide whether to open extra tabs for surface/topography details
        # extra_tabs_if_single_item_selected(context, topographies, surfaces)
        breadcrumb.add_generic(
            context,
            {
                "title": "Analyze",
                "icon": "chart-area",
                "icon-style-prefix": "fas",
                "href": f"{reverse('ce_ui:results-list')}?subjects={self.request.GET.get('subjects')}",
                "active": True,
                "login_required": False,
                "tooltip": "Results for selected analysis functions",
                "show_basket": True,
            },
        )

        return context


class HomeView(AppView):
    vue_component = "Home"


class StaffDashboardView(AppView):
    """
    Base for the staff-only dashboards.

    Access is enforced by the `staff_member_required` decorator applied to the
    route in `urls.py`, not here; this class only supplies the breadcrumb.
    """

    breadcrumb_title = None
    breadcrumb_icon = None
    breadcrumb_tooltip = None

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        breadcrumb.add_generic(
            context,
            {
                "title": self.breadcrumb_title,
                "icon": self.breadcrumb_icon,
                "icon_style_prefix": "fas",
                "href": self.request.path,
                "active": True,
                "login_required": True,
                "tooltip": self.breadcrumb_tooltip,
            },
        )
        return context


class StaffUserDashboardView(StaffDashboardView):
    vue_component = "StaffUserDashboard"
    breadcrumb_title = "Users"
    breadcrumb_icon = "users"
    breadcrumb_tooltip = "All users registered on this instance"


class StaffTaskDashboardView(StaffDashboardView):
    vue_component = "StaffTaskDashboard"
    breadcrumb_title = "Tasks"
    breadcrumb_icon = "gears"
    breadcrumb_tooltip = "Analysis tasks and Celery worker status"


class RecycleBinView(AppView):
    """Deleted datasets and measurements, which can be restored until they are
    removed for good (topobank#1024)."""

    vue_component = "RecycleBin"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        breadcrumb.add_generic(
            context,
            {
                "title": "Recycle bin",
                "icon": "trash-can",
                "icon_style_prefix": "fas",
                "href": self.request.path,
                "active": True,
                "login_required": True,
                "tooltip": "Deleted digital surface twins and measurements",
            },
        )
        return context


class FileFormatsView(AppView):
    """Overview of the file formats supported for topography upload.

    The list is generated dynamically from the SurfaceTopography reader
    registry, so it stays up to date as new readers are added.
    """

    template_name = "pages/file_formats.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["reader_infos"] = get_reader_infos()
        context["extra_tabs"] = [
            {
                "icon": "file",
                "title": "Supported file formats",
                "href": self.request.path,
                "active": True,
                "login_required": False,
            }
        ]
        return context


# Documentation of SurfaceTopography, the library that reads the files
FILE_FORMAT_DOCS_URL = (
    "https://contactengineering.github.io/SurfaceTopography/file-formats/"
)

# Formats whose structure is described on a page of that documentation
DOCUMENTED_FILE_FORMATS = {
    "al3d",
    "datx",
    "lext",
    "mnt",
    "opd",
    "opdx",
    "plux",
    "sur",
    "vk",
    "x3p",
}


class FileFormatView(AppView):
    """Page on a single file format.

    Somebody who looks for a way to open a file searches for its format. Each
    format has an address and a title of its own, so that a search engine can
    answer with the page on that format.
    """

    template_name = "pages/file_format.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        file_format = self.kwargs["file_format"]
        for name, identifier, description in get_reader_infos():
            if identifier == file_format:
                break
        else:
            raise Http404(f"There is no file format '{file_format}'.")

        context["format_name"] = name
        context["format_identifier"] = identifier
        context["format_description"] = description
        context["format_extensions"] = [
            f".{extension}"
            for extension in lookup_reader_by_format[identifier].file_extensions()
        ]
        context["example_file_name"] = "surface" + (
            context["format_extensions"] or [""]
        )[0]
        context["canonical_url"] = self.request.build_absolute_uri(self.request.path)
        if identifier in DOCUMENTED_FILE_FORMATS:
            context["format_docs_url"] = f"{FILE_FORMAT_DOCS_URL}{identifier}/"
        context["extra_tabs"] = [
            {
                "icon": "file",
                "title": "Supported file formats",
                "href": reverse("file-formats"),
                "active": False,
                "login_required": False,
            },
            {
                "icon": "file",
                "title": name,
                "href": self.request.path,
                "active": True,
                "login_required": False,
            },
        ]
        return context


class TermsListView(TemplateView, GetTermsViewMixin):
    template_name = "pages/termsconditions.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)

        active_terms = TermsAndConditions.get_active_terms_list()

        if not self.request.user.is_anonymous:
            context["agreed_terms"] = TermsAndConditions.objects.filter(
                userterms__date_accepted__isnull=False,
                userterms__user=self.request.user,
            ).order_by("date_created")

            context["not_agreed_terms"] = active_terms.filter(
                Q(userterms=None)
                | (
                    Q(userterms__date_accepted__isnull=True)
                    & Q(userterms__user=self.request.user)
                )
            ).order_by("date_created")

        else:
            context["active_terms"] = active_terms.order_by("date_created")

        breadcrumb.add_generic(
            context,
            {
                "login_required": False,
                "icon": "file-contract",
                "href": reverse("terms"),
                "title": "Terms and Conditions",
                "active": True,
            },
        )

        return context


#
# The following two views are overwritten from
# termsandconditions package in order to add context
# for the tabbed interface
#
def tabs_for_terms(context, terms, request_path):
    if len(terms) == 1:
        tab_title = unescape(
            f"{terms[0].name} {terms[0].version_number}"
        )  # mimics '|safe' as in original template
    else:
        tab_title = "Terms"  # should not happen in Topobank, but just to be safe

    breadcrumb.add_generic(
        context,
        {
            "icon": "file-contract",
            "title": tab_title,
            "href": request_path,
            "active": True,
            "login_required": False,
        },
    )


class TabbedTermsMixin:
    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        tabs_for_terms(context, self.get_terms(self.kwargs), self.request.path)
        return context


class TermsDetailView(TabbedTermsMixin, TermsView):
    pass


class TermsAcceptView(TabbedTermsMixin, AcceptTermsView):
    pass


def _users_share_dataset(user_a, user_b):
    """Return True if a dataset is shared between the two users.

    That is a dataset on which each of them has a permission of their own:
    one of them created it and shared it with the other, or a third user shared
    it with both. A published dataset is not shared between the users who can
    read it, which is everybody: it is public through a permission of the
    anonymous user, and that is not a permission of their own. Nor does anybody
    share a dataset with the anonymous user.

    Asks the permissions directly instead of `Surface.objects.for_user`, which
    answers what a user may view and so includes every published dataset.
    """
    anonymous_user = get_anonymous_user()
    if anonymous_user is not None and anonymous_user in (user_a, user_b):
        return False
    return (
        Surface.objects.filter(permissions__user_permissions__user=user_a)
        .filter(permissions__user_permissions__user=user_b)
        .exists()
    )


class UserDetailView(LoginRequiredMixin, DetailView):
    model = User
    # These next two lines tell the view to index lookups by username
    slug_field = "username"
    slug_url_kwarg = "username"

    def dispatch(self, request, *args, **kwargs):
        # Users may view their own profile, and the profile of anyone they
        # collaborate with (i.e. share at least one dataset with). Otherwise
        # deny access so profiles cannot be enumerated by guessing usernames.
        if request.user.is_authenticated:
            target_user = self.get_object()
            if request.user != target_user and not _users_share_dataset(
                request.user, target_user
            ):
                raise PermissionDenied(
                    "You may only view the profile of users you share a dataset with."
                )
        return super().dispatch(request, *args, **kwargs)

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        breadcrumb.add_generic(
            context,
            {
                "title": "User profile",
                "icon": "user",
                "href": self.request.path,
                "active": True,
                "login_required": False,
            },
        )
        return context


class UserRedirectView(LoginRequiredMixin, RedirectView):
    permanent = False

    def get_redirect_url(self):
        return reverse(
            "ce_ui:user-detail", kwargs={"username": self.request.user.username}
        )


class UserUpdateView(LoginRequiredMixin, UpdateView):
    fields = ["name"]

    # we already imported User in the view code above, remember?
    model = User

    # send the user back to their own page after a successful update

    def get_success_url(self):
        return reverse(
            "ce_ui:user-detail", kwargs={"username": self.request.user.username}
        )

    def get_object(self, queryset=None):
        # Only get the User record for the user making the request
        return User.objects.get(username=self.request.user.username)

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        breadcrumb.add_generic(
            context,
            {
                "title": "User Profile",
                "icon": "user",
                "href": reverse(
                    "ce_ui:user-detail",
                    kwargs=dict(username=self.request.user.username),
                ),
                "active": False,
            },
        )
        breadcrumb.add_generic(
            context,
            {
                "title": "Update user",
                "icon": "edit",
                "href": self.request.path,
                "active": True,
            },
        )
        return context


class UserListView(LoginRequiredMixin, ListView):
    model = User
    # These next two lines tell the view to index lookups by username
    slug_field = "username"
    slug_url_kwarg = "username"


# A bibliography lists a handful of DOIs; this bounds the query
MAX_CITATIONS_PER_REQUEST = 100


@require_GET
def citations(request):
    """
    Return the citations of the DOIs given as `?doi=...&doi=...`.

    The response maps each DOI, as given, to the parts of its citation (see
    `ce_ui.citations.format_citation`), or to null if it has not been looked up
    (yet) or the lookup failed. Only reads what `ce_ui.tasks.fetch_citations`
    stored; it never asks doi.org itself. Public, like the bibliography.
    """
    dois = request.GET.getlist("doi")[:MAX_CITATIONS_PER_REQUEST]
    normalized = {doi: normalize_doi(doi) for doi in dois}
    stored = dict(
        Citation.objects.filter(
            doi__in=[d for d in normalized.values() if d], csl__isnull=False
        ).values_list("doi", "csl")
    )
    return JsonResponse(
        {
            doi: format_citation(stored[key]) if key in stored else None
            for doi, key in normalized.items()
        }
    )
