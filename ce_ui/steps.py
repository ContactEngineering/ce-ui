"""Processing steps of contact.engineering.

topobank writes the derived files of a measurement in steps, listed in
``TOPOBANK_PROCESSING_STEPS``. It ships the ones every frontend may want
(squeezed datafile, thumbnail, height pyramid); a deployment adds its own by
import path. This module holds ours.
"""

from topobank_file_processing.rendering import visualization_topography, write_deepzoom


class DeepZoomStep:
    """JPEG deep zoom images of a map, which the measurement page shows with
    OpenSeadragon: the descriptor `dzi.json` and the tiles in `dzi_files/`.

    The step is called `deepzoom` and has version 2, as topobank's own step
    was, which wrote the same images: measurements processed with that step
    are up to date. The NetCDF tiles its first version wrote are still owned,
    so that renewing the images removes them.
    """

    name = "deepzoom"
    version = "2"
    required = True

    def applies_to(self, adapter):
        return adapter.has_deepzoom

    def owns(self, filename):
        return filename.split("/", 1)[0] in (
            "dzi.json",
            "dzi_files",
            "dzi-nc.json",
            "dzi-nc_files",
        )

    def write(self, data, adapter, params, options, save):
        write_deepzoom(
            visualization_topography(
                data, params.detrend_mode, params.visualization_detrend_mode
            ),
            save,
            # The heights for a zoomable viewer are topobank's step `pyramid`
            generate_pyramid=False,
        )
