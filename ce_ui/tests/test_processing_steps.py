"""The files contact.engineering derives from a measurement."""

import pytest
from django.conf import settings
from topobank.testing.factories import Topography1DFactory, Topography2DFactory
from topobank_file_processing.steps import ThumbnailStep


def test_the_steps_are_listed():
    assert settings.TOPOBANK_PROCESSING_STEPS == [
        "squeezed",
        "thumbnail",
        "pyramid",
        "metadata",
    ]


@pytest.mark.django_db
def test_a_map_gets_its_thumbnail_and_pyramid():
    topo = Topography2DFactory(size_x=1, size_y=1)

    names = set(topo.derived.files.values_list("filename", flat=True))
    assert {"squeezed.nc", "thumbnail.jpeg", "pyramid.ozx"} <= names
    # The zoomable map is a single file, not hundreds of image tiles
    assert not any(name.startswith("dzi") for name in names)
    # What the measurement page reads
    assert topo.thumbnail_file() is not None
    assert topo.derived_file("squeezed.nc") is not None
    assert topo.derived_file("pyramid.ozx") is not None
    versions = dict(topo.processing_steps.values_list("name", "version"))
    # The versions of the squeezed datafile and of the thumbnail follow
    # topobank's steps
    assert set(versions) == {"squeezed", "thumbnail", "pyramid", "metadata"}
    assert versions["thumbnail"] == ThumbnailStep.version
    assert versions["pyramid"] == "1"


@pytest.mark.django_db
def test_a_line_scan_has_no_pyramid():
    topo = Topography1DFactory()

    assert topo.thumbnail_file() is not None
    assert topo.derived_file("pyramid.ozx") is None
    steps = set(topo.processing_steps.values_list("name", flat=True))
    assert "pyramid" not in steps
