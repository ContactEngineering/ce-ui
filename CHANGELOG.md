# Changelog for plugin *ce-ui*

<!--
Don't edit this file by hand. Each pull request adds its entry as a fragment in
changelog.d/, and the release turns the fragments into a new version section
here with towncrier. File names, style and the release steps are in
changelog.d/README.md.

Style, in short (keep to it so entries stay uniform):

- Newest version first. Heading `vX.Y.Z (DDMonYY)`, underlined with dashes.
- One bullet per user-visible change, at most two lines (about 200
  characters). Say what changed for the user and, if useful, why or by how
  much. Omit internals: no function, class, file or variable names, no
  environment variables, no commit or PR references.
- Start every bullet with one of: `ENH:` (new feature), `BUG:` (fix),
  `API:` (interface change), `PERF:` (speed or memory), `MAINT:`, `TST:`,
  `DOC:`, `BUILD:`, `CI:`.
- Small related fixes may share one bullet. No trailing period on bullets.
-->

<!-- towncrier release notes start -->

v1.40.0 (02Jan27)
-----------------

- ENH: The task dashboard also shows measurement processing and ZIP downloads,
  and can be filtered by queue
- ENH: A zoomable map says in its corner when it is still loading data, so that
  it is clear that what it shows is about to get sharper or to be replaced

v1.39.0 (30Dec26)
-----------------

- ENH: The staff task dashboard refreshes without closing an open dropdown or
  covering the table, and waits while the page is being used
- MAINT: The list of unread notifications comes from the REST API package
- MAINT: Notifications no longer depend directly on an unmaintained package
- MAINT: Prepares for notifications without the unmaintained package that stored
  them so far

v1.38.1 (28Dec26)
-----------------

- BUG: The profile of a user can only be opened by users who share a dataset
  with them; a published dataset opened every profile to every signed-in user

v1.38.0 (27Dec26)
-----------------

- ENH: Maps of measurements and contact mechanics results are drawn from the
  stored values instead of compressed images, and load only the parts in view
- ENH: Measurements and contact mechanics results without a zoomable map offer a
  button that creates it
- ENH: The toolbar of zoomable maps shows the position and value under the
  pointer and offers colormaps, one of them diverging and centered on zero
- ENH: Clicking a zoomable map shows the cross-sections along x and y through
  that point, lined up with the map; the color bar is a strip above the map
- ENH: Zoomable maps of values can be looked at as a surface in 3D, turned and
  tilted, with a slider for the vertical exaggeration
- ENH: The enlarged contact mechanics card has side tabs: its plots, then the
  maps and distributions of one point, which the breadcrumb can switch too
- ENH: The dataset list has a compact, a card and a grid view, a "Show" filter
  of groups that combine, and one date per dataset to sort by
- ENH: The arrows beside a measurement in the breadcrumbs say where they go, and
  a step with them keeps the view of the map
- API: Processing a measurement no longer writes JPEG deep zoom images, which
  other clients of the API may have used; the zoomable map replaces them
- MAINT: Update npm dependencies: Fontsource IBM Plex 6 (WOFF2 only),
  webpack-cli 8, webpack 5.114.4
- MAINT: Icons stand for one action each: show everything, zoom with the wheel,
  open on a page of its own, refresh and run again have icons of their own
- BUILD: OpenSeadragon is no longer a dependency; maps are drawn by zoomdata,
  which needs a browser with WebGL 2

v1.37.0 (23Dec26)
-----------------

- ENH: The dataset list can be sorted in either direction and by the date of the
  last change; the sharing filter moved into the toolbar
- ENH: Every item of the dataset list shows when it was created, last modified
  or published on a line of its own
- BUG: The file metadata tab of a measurement without size, unit or height scale
  asks for these values instead of suggesting to read the file again

v1.36.1 (23Dec26)
-----------------

- BUG: The creator of an unpublished dataset in the dataset list can be clicked
  to search for their datasets, like the authors of a published one

v1.36.0 (23Dec26)
-----------------

- ENH: The bibliography of an analysis shows full citations instead of only
  DOIs; a DOI that has not been looked up yet is still shown bare
- ENH: The home page counts only your own datasets, measurements and analyses,
  and says how many datasets and measurements are shared with you
- ENH: Clicking the name of an author in the dataset list searches for the
  datasets of that author
- ENH: The entries of the list of selected datasets link to the datasets
- ENH: Notices appear at the bottom right of the page, where they do not cover
  the buttons of the toolbars
- BUG: The dataset list and the publication wizard show the description of a
  dataset as plain text instead of its HTML code
- BUG: A long measurement name no longer runs out of the box shown when hovering
  over the bandwidth plot; it is cut off with an ellipsis
- BUG: The list of selected datasets shows those you have access to, e.g. after
  signing out, instead of staying empty when one of them is not accessible
- BUG: Linking an identity such as Google no longer hangs and ends in a blank
  page when the mail server does not respond
- BUG: Adding an email address shows that it is in progress and cannot be
  submitted twice, and a confirmation mail that cannot be sent is reported
- CI: A release tag creates its page on GitHub from the changelog and uploads
  the package to PyPI
- CI: New commits are checked for passwords, keys and tokens

v1.35.1 (23Dec26)
-----------------

- BUG: Datasets and measurements have the same breadcrumb icons on the analysis
  pages as everywhere else
- BUG: The dataset list no longer shows a broken DOI link for a published
  dataset without a DOI

v1.35.0 (2026-12-22)
--------------------

- ENH: Account emails (confirmation, password reset) are written and styled for
  contact.engineering, with a branded HTML part alongside the plain text
- ENH: Attachments are listed like in a file manager: sort, search, rename, add
  notes, and upload or delete several files at once
- ENH: Power spectral density and RMS height cards can overlay reference data
  from the Surface-Topography Challenge study, behind an optional toggle
- ENH: The task list of an analysis shows one line per task, failed first, and
  can be filtered, searched and sorted; one button reruns all failed tasks
- ENH: New connected identities page, linked from the user menu and profile, to
  list, connect and disconnect the ways of signing in
- ENH: The dataset list says how many measurements a dataset contains in the
  sentence that names who published or created it
- ENH: The dataset description is edited without a frame around the editor
- ENH: Changes to datasets and measurements are made with Edit and Save
  everywhere; leaving with unsaved changes asks first
- ENH: Measurements have a "File metadata" tab with the instrument metadata that
  the reader extracted from the data file, searchable and downloadable as JSON
- ENH: Google sign-in connects to an existing account with the same address only
  if it was confirmed, so an unconfirmed claim cannot capture a sign-in
- ENH: The measurements of a dataset can be shown as a grid of thumbnails, next
  to the list; the page remembers the choice
- ENH: The measurements of a dataset are listed as a compact table with fields
  to edit as columns, singly or for all selected; the grid has a compact variant
- ENH: The measurement page shows its details as tabs, with tiles instead of
  dropdowns for the data channel, the kind of instrument and the filters
- ENH: Individual plot lines can have a fixed color and dash style and can hide
  their point markers, independently of the rest of the plot
- ENH: Connecting an identity provider adds the addresses it has verified, so a
  Google account brings its address and no confirmation email is needed
- ENH: Publishing a dataset or collection requires a connected ORCID iD,
  enforced for API clients too and explained up front on the publish pages
- ENH: Users are emailed when a password, email address or connected identity
  changes, saying where it came from and what to do if it was not them
- ENH: Sign in with Google or with an email address and password, in addition to
  ORCID; the sign-in page offers every provider the deployment configured
- ENH: Accounts can only be created with an ORCID iD, which cannot be
  disconnected later; other sign-up attempts land on a page explaining this
- ENH: Tabs, toolbars, buttons and long lists look and behave the same on every
  page; long lists grow with "Show more"
- ENH: Explanations show when hovering over an (i), warnings over a (!)
- ENH: Warn when an account has no confirmed email address, which leaves it
  without Google or password sign-in and no way to recover access
- ENH: The version of a dataset is chosen in the breadcrumb, which warns when an
  older one is shown
- ENH: A line scan whose plot data is missing shows "no plot data" with a Retry
  button instead of an empty plot
- ENH: The data series in the controls below a plot show a sample of their line
  dash, so they can be told apart in the plot
- ENH: The instrument tab of a measurement lets users state whether its data is
  a raw measurement or post-processed by the instrument or by hand
- ENH: Contact mechanics results are in SI units when the contact modulus E* is
  given, with a switch back to the nondimensional view
- ENH: Publishing a new version of a dataset prefills the authors from the
  previous version and offers an optional description of what changed
- ENH: The measurement card shows the data history detected from the data file
  next to the user's choice, and the processing steps the file lists
- ENH: Maps get a height pyramid (`pyramid.ozx`, a zipped OME-Zarr) for zoomable
  viewers, written when they are processed
- ENH: A recycle bin in the user menu lists deleted digital surface twins and
  measurements and restores them until they are removed for good
- ENH: A searchable dialog replaces the chips for choosing the measurements and
  data series a plot shows; one toolbar below the plot holds all its controls
- ENH: Detrending offers scan line alignment along x or y for maps, and failed
  saves show the server's reasons
- ENH: Downloads of a series card hold the quartiles and the number of
  measurements of a dataset's median curve, as labelled columns
- ENH: Plots are drawn as vector graphics and download as SVG or PNG; the print
  layouts have the width of a journal column
- ENH: Reorder the measurements of a dataset with arrow buttons or drag and
  drop; analysis plots follow the order
- ENH: The page of a published dataset sends its signposting typed links in the
  HTTP Link header, not only the short link that redirects to it
- ENH: The page of a published dataset shows its title, authors, description,
  DOI and license before the app loads, so harvesters need no JavaScript
- ENH: The parameters of a contact mechanics analysis can only be changed after
  signing in
- BUG: Account email subjects no longer start with a placeholder site name
  ("example.com") on deployments that never edited it
- BUG: The format badges on the page of supported file formats line up
- BUG: Fixed a landing page test that failed for two hours a day because of a
  timezone mismatch in the citation date
- BUG: A measurement no longer falls back to the upload bar after its upload has
  finished, while the server has not yet confirmed the upload
- BUG: Users picked in the user search appear in the permissions panel without
  errors, and the search accepts ORCID iDs
- BUG: The notification list no longer fails for users who still had
  notifications from old analysis collections, which are removed on upgrade
- BUG: Visitors who are not signed in see the dataset list filtered to published
  datasets, with the filter locked, and cannot start creating a dataset
- BUG: The buttons in the selection, notification and user menus react to clicks
  anywhere on them, and look disabled when they are
- BUG: Downloading analysis data as TXT or CSV no longer fails silently in
  Safari
- BUG: Renewing an analysis is offered only to signed-in users; a failed renewal
  says why and no longer leaves the task shown as waiting
- BUG: Background workers notice a lost connection to the task queue and
  reconnect, instead of silently ceasing to process uploads and analyses
- BUG: Buttons at the top of a page are no longer hidden behind the navigation
  bar when it is taller than usual, e.g. when the breadcrumbs wrap
- BUG: A dataset with more than one page of published versions lists all of them
- BUG: The web interface no longer fails to load after the frontend build tool
  update
- BUG: Tag badges in the dataset detail sidebar were empty
- BUG: The "Created by you" and "shared with you" badges on dataset rows work
  again
- BUG: Thumbnails and plot data on a page left open no longer break after an
  hour; storage links now last a day
- BUG: Fixed unreliable task-finished updates and over-fetching when loading
  more thumbnails
- PERF: Plot and download the data series that come with a series card, without
  a request per series to the object store
- PERF: Analysis cards poll all pending analyses in one request instead of one
  per analysis, so large datasets no longer flood the server with traffic
- PERF: Opening a card's task list fetches the workflow description once
  instead of once per row
- PERF: The dataset detail page needs a handful of database queries instead of
  about ten per measurement and paints at once; measurement cards load later
- PERF: Publication details of a published dataset arrive with the dataset
  instead of needing a separate request before anything renders
- PERF: Each page of the dataset list loads in one request, with creators,
  publication details and thumbnails included, instead of two or three per row
- PERF: Links to thumbnails, plot data and zoomable images stay the same
  between page loads, so browsers serve them from their cache
- PERF: Analysis cards refresh at most every ten seconds while tasks run, plus
  once at the end, instead of rebuilding fully after every finished task
- PERF: The dataset list draws thumbnails from data it already has, and
  loads them lazily so off-screen rows don't compete for connections
- PERF: Plots render to canvas, which no longer freezes the page for analyses
  of large collections; plot downloads are now PNG files
- PERF: Notifications are checked every 30 seconds instead of every second,
  and not at all from background tabs
- PERF: Running tasks are polled less often, backing off from 5 to 30 seconds;
  measurement cards poll every 3 seconds instead of every second
- PERF: Database connections are reused across requests in production instead
  of reconnecting each time
- MAINT: The user, permission and organization apps were folded into this
  package; existing databases need no migration and custom models still work
- MAINT: Thumbnails and deep zoom images are listed as processing steps of
  contact.engineering, so they are still made once topobank stops by default
- MAINT: Line scan plots and zoomable images read their files from the folder of
  files derived from the measurement, where the API provides it
- MAINT: The development settings memoize presigned URLs as production does, so
  the browser caches stored files between page loads there too
- MAINT: Replaced Bokeh, which was loaded from a CDN, by D3 modules that are
  part of the bundle
- MAINT: Works with TopoBank 1.77 and topobank-rest-api 1.2
- MAINT: The permissions tab grants and revokes individual permissions instead
  of rewriting the whole list
- MAINT: The request profiler no longer records the notification check
- DOC: New guide to how users sign in and how to obtain credentials for each
  identity provider, including the Google consent screen setup
- BUILD: Frontend dependencies updated to their latest releases, among them Vue
  3.5, bootstrap-vue-next 1.4, Tiptap 3.35 and datatables.net-vue3 4
- BUILD: Requires Python 3.11 or newer, as topobank does
- BUILD: The frontend builds again: it uses Sass 1, since Bootstrap 5 does not
  compile with Sass 2

v1.34.0 (03Aug26)
-----------------

- ENH: The dataset list shows one row per dataset, naming its version and
  offering older ones, instead of one row per published version
- ENH: The Filters tab names the slope and curvature radius that detrending
  removed
- ENH: The "undefined data" badge of a measurement says how much of it is
  undefined
- ENH: The publish wizard says on its first step when a dataset cannot be
  published and which measurements are not ready
- ENH: Published dataset pages carry metadata for search engines and citation
  harvesters in the served HTML: title, description, structured data, links
- ENH: Search engines are pointed at a sitemap of published datasets, the only
  way they can discover them
- BUG: The plotting library loaded at runtime always matches the version the
  app was built against
- BUG: Task durations read "42 sec" or "1 h 4 min" instead of a raw
  timestamp with microseconds
- ENH: Reloading a dataset, measurement or contact mechanics page returns to
  the tab that was open
- ENH: Power spectral density plots show the real-space size scale on a second
  axis above the plot
- BUG: The task dashboard shows the username when a user has no name set
- BUG: The page size and sort controls of the dataset list are shown again;
  fixed a markup error in the properties table
- MAINT: Removed unused frontend dependencies
- MAINT: Background task time limits are explicit and configurable
- MAINT: Added settings for the memory guard of analyses

v1.33.0 (02Aug26)
-----------------

- ENH: Visual facelift: new analysis and dataset card style, tabs instead of
  pills, uniform toolbars, less chrome
- ENH: Contextual help throughout the site
- ENH: User and task dashboards
- ENH: Token-based search
- ENH: ZIP downloads are prepared in the background
- ENH: Citation recommendation for published datasets
- ENH: The overview of supported file formats is back
- ENH: The user side panel shows the versions of all installed components
- ENH: A spinner is shown while the site is loading
- BUG: Hardened the security settings and fixed issues found in a code audit
- BUG: Requests carry the security token correctly again; fixed deleting a
  measurement
- BUG: Fixed the user search dialog
- BUG: No spinner is shown when all tasks have failed
- BUG: Fixed error reporting and the version information in the side panel
- MAINT: The Django project configuration, including the management entry
  point, settings and URL configuration, moved here from topobank
- MAINT: Plugins are enabled explicitly in the settings; removed the old plugin
  discovery and plugin permissions
- MAINT: The REST API and the user and organization management moved to
  separate packages; removed the per-object permission library
- MAINT: Reorganized the frontend code and moved logic into tested modules
- MAINT: The request profiler log is truncated periodically
- MAINT: Refreshed the plots used for visualization
- MAINT: Physical sizes are shown without exponential notation
- MAINT: Analysis functions are now called workflows
- MAINT: The changelog is no longer served by the app; the component versions
  in the side panel link to the repositories that publish the changelogs
- BUILD: Changed build system to hatchling
- BUILD: The plotting library is loaded from a prebuilt bundle instead of being
  bundled again
- BUILD: Updated frontend dependencies (Bokeh 3.9, Pinia 4, OpenSeadragon 6,
  DataTables 3, bootstrap-vue-next 0.45)
- BUILD: The app's static files are included in the wheel again; an ignore
  pattern had excluded them

v1.32.0 (16Dec25)
-----------------

- ENH: Dataset collection view and publish workflow
- ENH: Rich text editor for dataset descriptions
- BUG: The description, instrument and filters tabs of the measurement view are
  back
- BUG: Fixed thumbnail alignment and size in the dataset list on Firefox

v1.31.2 (19Aug25)
-----------------

- BUG: Fixed an error in the dataset description editor when no error was set

v1.31.1 (28Jul25)
-----------------

- ENH: Button to create a zoomable image if it is missing

v1.31.0 (28Jul25)
-----------------

- ENH: Badges show the number of measurements, properties and attachments
- ENH: Homepage for the Surface-Topography Challenge

v1.30.6 (23Apr25)
-----------------

- ENH: Publication errors are reported

v1.30.5 (23Apr25)
-----------------

- BUG: Fixed reviewing accepted terms and conditions

v1.30.4 (04Apr25)
-----------------

- BUG: Added a missing page template
- MAINT: The account pages are now set up by this package

v1.30.3 (02Apr25)
-----------------

- BUG: Fixed uploading attachments
- BUG: Fixed user statistics
- BUG: Fixed missing names in the selection view

v1.30.2 (18Mar25)
-----------------

- MAINT: Show "Public datasets" when not logged in
- MAINT: Fixed example links

v1.30.1 (18Mar25)
-----------------

- BUG: Fixed uploading measurements

v1.30.0 (17Mar25)
-----------------

- ENH: New dataset list
- ENH: Search while typing
- ENH: New publication workflow
- ENH: Selections are collected in a basket in the top navigation bar and kept
  across pages
- BUG: Fixed the interface for deleting properties
- MAINT: Each page is now a single-page application

v1.11.2 (04Mar25)
-----------------

- BUG: The publish button is hidden from users without the right to publish
- BUG: Show the bare task duration
- BUG: Select a data channel if reading a file fails for a specific channel
- BUG: Show properties to the right of the thumbnail, not below it

v1.11.1 (04Mar25)
-----------------

- MAINT: Messages and errors are shown as toasts
- MAINT: Prettified the dataset details card

v1.11.0 (03Mar25)
-----------------

- ENH: Quickly switch to the next measurement
- BUG: Fixed downloading measurements
- BUG: Error pages no longer reveal the name of an inaccessible dataset, and
  show a proper message instead

v1.10.1 (11Feb25)
-----------------

- BUG: Fixed the DOI badge
- MAINT: Renamed the "Properties" tab of the measurement card to "Details" to
  avoid confusion with dataset properties

v1.10.0 (11Feb25)
-----------------

- MAINT: Updated for interface changes in topobank v1.55.0
- BUG: Updated icons to Font Awesome 6
- BUG: Fixed the DOI link
- BUG: A missing object raises a permission error

v1.9.4 (05Dec24)
----------------

- BUG: Fixed downloading zoomable images

v1.9.3 (27Nov24)
----------------

- BUG: Fixed the user permission editor and loading user information in it
- BUG: Fixed links in notifications
- BUG: A proper error is reported when zoomable image files are missing

v1.9.2 (25Nov24)
----------------

- BUG: Toast messages are shown in the analysis app

v1.9.1 (13Nov24)
----------------

- BUG: Fixed reporting of task progress
- BUG: Fixed the analysis result page, which broke after an internal rename
- MAINT: Errors are reported as toasts

v1.9.0 (13Nov24)
----------------

- ENH: Attachments for datasets and measurements
- ENH: Rewritten notification and user panels
- MAINT: Removed the outdated help page
- MAINT: The top navigation bar is a single application
- MAINT: Updated for the latest topobank

v1.8.4 (14May24)
----------------

- BUG: Plots display even when a data series does not say which columns hold
  its x and y values

v1.8.3 (13May24)
----------------

- BUG: Fixed unit conversion in the contact mechanics distribution plots

v1.8.2 (13May24)
----------------

- BUG: Analyses that report no task progress no longer cause an error
- BUG: Changes in analysis status are picked up

v1.8.1 (13May24)
----------------

- BUG: Screenshots are now JPG files, not PNG
- MAINT: Cosmetic changes to the home page text

v1.8.0 (12May24)
----------------

- MAINT: Simplified the analysis cards by giving them a common base and
  modernizing the frontend code throughout

v1.7.2 (22Mar24)
----------------

- BUG: Fixed version discovery

v1.7.1 (21Mar24)
----------------

- MAINT: The property editor prevents duplicate property names
- BUILD: Changed build system to flit

v1.7.0 (12Mar24)
----------------

- ENH: Properties as key-value pairs with categorical or numerical values,
  including units
- BUG: Fixed breadcrumb navigation when not logged in
- BUG: Fixed the redirect after deleting a dataset

v1.6.1 (30Jan24)
----------------

- MAINT: Cosmetic fixes to the user interface

v1.6.0 (22Jan24)
----------------

- ENH: Select the sort order of search results
- ENH: Show the creation date

v1.5.1 (21Jan24)
----------------

- ENH: An alert is shown when an upload fails
- BUG: Fixed search
- BUG: Fixed the display of alerts
- MAINT: Nicer placeholders while a dataset loads

v1.5.0 (20Jan24)
----------------

- MAINT: The user interface was split out of the main TopoBank package
- MAINT: Fixed the Bootstrap style of the close button in dialogs
- MAINT: Reorganized the control buttons on the left
- MAINT: The Python code follows the PEP 8 style
