"""The files contact.engineering derives from a measurement."""

import pytest
from django.conf import settings
from topobank.testing.factories import Topography1DFactory, Topography2DFactory


def test_the_steps_are_listed():
    assert settings.TOPOBANK_PROCESSING_STEPS == [
        "squeezed",
        "thumbnail",
        "ce_ui.steps.DeepZoomStep",
        "pyramid",
        "metadata",
    ]


@pytest.mark.django_db
def test_a_map_gets_its_thumbnail_deep_zoom_images_and_pyramid():
    topo = Topography2DFactory(size_x=1, size_y=1)

    names = set(topo.derived.files.values_list("filename", flat=True))
    assert {"squeezed.nc", "thumbnail.jpeg", "dzi.json"} <= names
    assert any(name.startswith("dzi_files/") for name in names)
    # The height pyramid, besides the JPEG images
    assert "pyramid.ozx" in names
    assert topo.derived_file("pyramid.ozx") is not None
    # What the measurement page reads
    assert topo.thumbnail_file() is not None
    assert topo.derived_file("squeezed.nc") is not None
    assert topo.derived_file("dzi.json") is not None
    versions = dict(topo.processing_steps.values_list("name", "version"))
    # The squeezed datafile's version follows topobank's step
    assert set(versions) == {"squeezed", "thumbnail", "deepzoom", "pyramid", "metadata"}
    assert (versions["thumbnail"], versions["deepzoom"], versions["pyramid"]) == (
        "1",
        "2",
        "1",
    )


@pytest.mark.django_db
def test_a_line_scan_has_no_deep_zoom_images_nor_pyramid():
    topo = Topography1DFactory()

    assert topo.thumbnail_file() is not None
    assert topo.derived_file("dzi.json") is None
    assert topo.derived_file("pyramid.ozx") is None
    steps = set(topo.processing_steps.values_list("name", flat=True))
    assert not steps & {"deepzoom", "pyramid"}
