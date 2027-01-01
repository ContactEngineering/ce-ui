# UI design guide

How the ce-ui interface is put together, and why. This is the current state,
not a history: a change to the interface that departs from a rule here changes
the rule in the same pull request, with its reason. What the rules replaced is
in the changelog and in `git log -- docs/ui-design.md`.

The theme itself (colours, type, shape) is defined in
`frontend/scss/theme.scss` and is not repeated here.

## Surfaces

A page is the canvas (`$body-bg`) with white panels on it. A panel has a
hairline border (`$border-color`) and no shadow. Do not put a framed box
directly inside a panel to hold controls: toolbars, forms and tables sit on the
panel itself.

## Tabs

**Side tabs** (`<BTabs pills vertical fill class="side-tabs">`) split the page
of one object, a dataset, a measurement or the result of a contact calculation,
into its aspects.

- The tab body is a panel. The selected tab is part of it: it has the panel's
  background and hairline, and no line separates the two. An amber bar on its
  outer edge and semibold navy text mark it; the other tabs have no background
  and no border.
- A count belonging to a tab (measurements, attachments) is a badge at the
  right end of the tab.
- Below the tabs, in the same column, are the actions on the whole object
  (Analyze, Download, Publish, Delete) as full-width buttons, then its badges.
  They do not touch the panel; only tabs do.
- A tab that would be empty for a user who cannot edit is not shown.
- The selected tab survives a reload (`stores/tabs.ts`).
- Tabs whose bodies show the part of the object that is picked in the tabs
  above them form a second group, set off by a hairline
  (`title-item-class="side-tabs-group"` on its first tab): the two summary
  plots of a contact calculation, then the maps and distributions of the point
  picked in them. Below the tabs one line says which part that is; before one
  is picked, the bodies of the group say how to pick it.

**Top tabs** (plain `<BTabs>`, Bootstrap's `nav-tabs`) switch between views
inside a panel or card, such as the two summary plots on the small card of a
contact calculation. Do not nest side tabs.

Why: a selected tab that looks like a button reads as an action, and a gap
between tab and body leaves it open which tab the body belongs to.

## Titles

Every screen names a thing once.

- The breadcrumb names the page. A page does not open with a heading that
  repeats it. Where a server-rendered page would otherwise have no `<h1>`, it
  keeps one as `visually-hidden`.
- The tab names its body. A tab body does not open with a heading that repeats
  the tab's label.
- Headings inside a tab body or page name its sections, and only when there
  are at least two (`<h3 class="h6">` in a tab, `<h2 class="h5">` on a page).
- A card that is one of several of its kind carries its own title, in its
  toolbar (analysis cards).
- A modal has a title saying what it does ("Delete measurement").

Kept on purpose: the `<h1>` of the sign-in and account pages, which are
documents of their own, and the step headings of the publication wizard, where
the stepper shows progress rather than names the content.

## Information and notices

Text on a screen is either the content, or it is about the content. What is
about the content is one of four kinds, and each has one form.

| Kind | Form | Glyph |
| --- | --- | --- |
| **Explanation**: what a tab, field or value means, how something works | Hidden: `HelpTooltip`, shown on hover or focus | grey ⓘ (`fa-circle-info`) |
| **Important**: what must not be missed, though nothing is wrong — a dataset is published and cannot change, authors were carried over, leaving abandons a download | Visible: `Notice` (amber alert) where it applies | amber ! (`fa-circle-exclamation`) |
| **Error**: something failed or is missing | Visible: red (or amber) alert | ⚠ (`fa-triangle-exclamation`) |
| **Empty state**: there is nothing to show | Visible: one plain sentence in place of the content, no box, no icon | — |

- Explanations are never shown as running text, a grey alert or a form
  `description`. A field's explanation is an ⓘ after its label; an explanation
  of a whole tab body or page is an ⓘ at the left end of its toolbar, which is
  shown for it if there is nothing else in it.
- A hover note on something that warns — the red "metadata incomplete" badge —
  uses `HelpTooltip important`, the amber ! instead of the ⓘ. The text is
  still hidden; the mark tells it matters.
- What must be read to avoid a mistake is never hidden behind an icon.
- The outcome of an action is a toast at the bottom right, away from the
  toolbars. `useToast` of `composables/toast.ts` sets the corner and the
  duration.
- A value is content, even when small: "Detected from data file: raw" and
  "Removed: tilt" stay visible, with an ⓘ for what they mean.

Not covered: the Home page and the step texts of the publication wizard, which
are content; the citation of the reference data under an analysis plot, which
is a figure caption; the reason a disabled button gives to keyboard users
(`form-text`), who cannot hover it; and the pages Django renders without the
Vue bundle, which have no `HelpTooltip`.

## Toolbars

A toolbar is `components/ui/Toolbar.vue`: one row at the top of the surface it
acts on (tab body, card, page), closed by a hairline, without a frame.

- Left (`#start` slot): what the toolbar is about. Search box, filters, sort
  order, "Select all" and the selection count, the title of a card.
- Right (default slot): the actions, the main one last.
- Everything in a toolbar is small (`size="sm"`), including inputs.
- A tab body has at most one toolbar. Tabs that are edited together share one
  (`MeasurementEditBar.vue`).
- Text that reports the state of the toolbar ("Saving applies the changes
  in …", "3 selected") is small secondary text in `#start`, not an alert.
- Do not use `BButtonToolbar`, a card, or a hand-rolled flex row for this.

### Maps

A zoomable map (`ZoomableMap.vue`) is as wide as its panel and no higher than
fits the window, down to a least height below which the page scrolls. It brings its own toolbar, the same wherever the map is
shown: an ⓘ and the position and value under the pointer on the
left, the colormap, "Show the whole map" and the download on the right. Only
the scale bar, the crosshair and the note that the map is loading lie on the
map itself. The color bar is a
strip above the map, which leaves the map the width of its panel.

- The map shows what it has and gets sharper as its data arrives. While it
  waits for data for longer than a moment, "Loading…" with a small spinner
  shows in its bottom right corner, in the manner of the scale bar: what the
  map shows is about to change. Nothing is disabled meanwhile, and nothing
  shows for data that arrives at once.
- The colormap is a view setting, one for all maps and remembered by the
  browser, so that maps stay comparable.
- The menu offers a few colormaps that differ clearly. The diverging one,
  blue–white–red, is centred on zero where the values lie on both sides of
  it, so that white means zero; the color bar shows the range it then spans.
- A map whose colours have a fixed meaning, such as contact or no contact, has
  no choice of colormap.
- Clicking a map of values shows the cross-sections through that point;
  dragging always moves the map. The plots appear only then, so that the map
  keeps the room, and cover the part of the map in view.
- While a point is selected, the toolbar shows that point in place of the
  one under the pointer, with the button that removes the selection beside
  it. The download button of a map of values is a menu, with the map as PNG
  and the
  two cross-sections as SVG.
- A map of values has a "3D" toggle that shows it as a surface, turned and
  tilted. Dragging then turns it, and Shift or the right button moves it. A
  slider beside the toggle, named after the quantity of the map as the
  cross-sections are ("Displacement ×13"), sets how many times higher than
  to scale the surface is drawn; it starts where the surface is about a seventh as high as it is
  wide. "Show the whole map" keeps the direction of view; leaving 3D returns
  to the whole map seen from above. Maps whose values are not heights of a
  surface to look at (those with fixed colours) have no such toggle.
- In 3D the cross-sections keep their places but have position axes of
  their own, over the whole line: nothing of a tilted map is straight above
  or beside them. The crosshair follows the surface.
- A map that is replaced by another of the same area, as when stepping
  through the points of a contact calculation, keeps its view: the part in
  sight, the selected point, 3D with its direction of view and the setting of
  the height slider. The map before stays until the other one is there. The
  colours and the height in 3D span the values of each map anew, so the factor
  beside the slider changes with the map.
- The arrows beside a measurement in the breadcrumbs step through its dataset,
  in the dataset's order, and say where they go ("Next measurement: …"). A
  step loads another page; the map takes its view over from the page before
  all the same (`view-key`, `utils/keptView.ts`), but only on such a step
  in the same tab: a measurement opened any other way starts fitted and from
  above.
- The cross-sections line up with the map: the one along x below it, the one
  along y to its right, each sharing the position axis of the map, so that a
  feature of a profile is straight below or beside the same feature of the
  map. The map keeps its top left corner in place when it makes room for
  them. Both have the same value axis, named with its unit. Where the map is narrower than 480
  pixels they are plots of their own below it.

## Buttons

The variant says what kind of action it is, not how important the author found
it.

| Variant | Use | Examples |
| --- | --- | --- |
| `primary` | The one action that creates or commits something. At most one per toolbar or button stack. | Add measurements, Upload files, New digital surface twin, Save, Analyze, Publish |
| `outline-primary` | Starts a mode or acts on one row. | Edit, Restore, Renew failed, Set |
| `outline-secondary` | Neutral tools, toggles, navigation, downloads. | view switch, Columns, plot tools, Refresh, Download, Show more, Back |
| `outline-danger` | Destroys or discards. | Delete, Discard, Remove author, Clear selection |
| `danger` | Only the confirming button of a modal that deletes. | "Delete" in "Delete measurement" |
| `link` | Row actions inside a table, and the lesser of two options. | Rename, Edit note, Show all |

- `success`, `warning` and `info` are colours of state (badges, alerts,
  progress), not of actions. One exception: amber (`warning`) marks the dataset
  selection wherever it appears, including the button that opens it.
- Editing follows one sequence everywhere: **Edit** (`outline-primary`, pen
  icon) becomes **Discard** (`outline-danger`) and **Save** (`primary`), in
  that order. While saving, Save is disabled and shows a spinner. See
  "Editing" for when an edit is needed.
- A button with only an icon has a `title` and an `aria-label`; its icon is
  `aria-hidden`.
- A `BButtonGroup` joins alternatives of one setting (list / grid / compact)
  or icon tools that belong together (plot tools, move up / down). It is not a
  wrapper for a single button, and Discard and Save are separate buttons.
- A toggle is `outline-secondary` with `pressed`, not a change of variant.
- A button that navigates is a `BButton` with `href`; an `<a class="btn">`
  without `href` cannot be reached by keyboard.
- Modal footers keep Bootstrap's defaults (Cancel `secondary`, OK `primary`),
  with `ok-variant="danger"` and a verb as `ok-title` when the modal deletes.
- The Back / Continue buttons of the publication wizard are large; nothing
  else is.

Not covered by these rules: the formatting bar of the rich-text editor
(`TipTapEditor.vue`), the state filters of the task list, which are coloured by
the state they filter, and the buttons on the red upload-error card.

## Icons

An icon stands for one thing. Before picking a new one, look whether the action
is in this table; an action that is, takes the icon it has here.

| Icon | Means | Not |
| --- | --- | --- |
| `fa-arrows-to-circle` | Show everything: reset the view of a plot, fit a map | `fa-house` is the home page, in the breadcrumbs |
| `fa-expand` | Drag a box to zoom into | opening or enlarging something |
| `fa-up-down-left-right` | Drag to pan | |
| `fa-computer-mouse` | Zoom with the mouse wheel, on or off | a magnifier, which reads as one step of zoom |
| `fa-up-right-and-down-left-from-center` | Open on a page of its own: an analysis card, a measurement | |
| `fa-arrow-up-right-from-square` | A link that leaves the application | opening a page of the application |
| `fa-arrows-rotate` | Reload what is shown ("Refresh") | |
| `fa-rotate-right` | Do the work again: renew an analysis, read a file again | reloading; undoing |
| `fa-ellipsis-vertical` | A menu of further actions | `fa-bars` |
| `fa-trash` | Delete or remove | `fa-trash-can` |
| `fa-chevron-up`, `fa-chevron-down` | Move an entry up or down | arrows |
| `fa-caret-up`, `fa-caret-down`, `fa-sort` | The column a table is sorted by, and one it can be sorted by; also open and close a list in place | `fa-sort-up`, `fa-sort-down` |
| `fa-grip-vertical` | A handle to drag an entry by | |
| `fa-pen` | Edit | |
| `fa-download`, `fa-upload` | Download, upload | |
| `fa-layer-group`, `fa-microscope` | A dataset, a measurement | |

- Icons are written `fa-solid fa-…` (or `fa-regular`), with the current names
  of Font Awesome: not the old `fa` prefix, nor aliases such as `fa-refresh`.
- What can be counted says the count, not an ellipsis: a button that shows
  more says how many it adds ("+5").

## Editing

Every change to stored data goes through an edit: **Edit** opens it,
**Save** writes it, **Discard** throws it away. Nothing is written when a field
is left, a box is ticked or an option is picked.

- The edit belongs to a surface: a tab body (Description, Properties,
  Permissions), the table of measurements, a row (renaming an attachment), or a
  dialog (the note of an attachment, where Save and Cancel are the dialog's
  buttons). Fields that are edited together share one edit, e.g. the Data
  source, Instrument and Filters tabs of a measurement.
- Outside an edit the fields are read-only, and the controls that only serve
  editing are hidden: selection checkboxes, batch "Set", reordering handles.
- Edit is `outline-primary` with a pen; in the edit it gives way to Discard
  (`outline-danger`) and Save (`primary`), in that order (see "Buttons"). Save
  may say how many changes it writes, "Save (3)", and is disabled when there
  are none.
- In a row or a dialog, Enter saves and Escape discards.
- What changes while the edit is open is visible: a changed cell of the
  measurement table carries an amber mark until it is saved.
- Save writes everything or keeps what failed: changes that the server refused
  stay in the edit, which stays open, and a message lists them.
- A measurement that is being processed cannot be edited (processing may
  change its fields); its fields say so.
- Leaving the page while an edit with changes is open asks first
  (`composables/unsavedChanges.ts`).

Not edits, and so immediate: **actions** with a button of their own and, if
they cannot be undone, a confirmation (Upload, Delete, Publish, Analyze, Renew,
Restore, Download), and **view settings** that change only what this browser
shows (list or grid, columns, plot options, the selected tab, the dataset
selection).

Why one rule and not "immediate where it is cheap": the same field — the height
scale of a measurement, say — appeared in two places, saved at once in one and
after Save in the other. Users could not tell whether a change had been
written, and every saved field of a measurement re-processes it. With one edit
several changes cost one re-processing, can be reviewed before they are
written, and can be taken back with Discard. The cost, an extra click for a
quick fix, is accepted.

## Long lists

A list that may be longer than what is shown grows in place. There are no
numbered pages.

- The foot of the list is `components/ui/ShowMore.vue`: "Showing 25 of 312",
  then **Show 25 more** (`outline-secondary`, small). The button names how many
  it adds; the last step names what is left.
- Lists fetched from the server start with 25 entries and add 25
  (`limit`/`offset`; `utils/paginatedList.ts` for the staff dashboards).
  Searching, filtering or sorting starts the list over. A list that refreshes
  itself fetches as many rows as it shows, so it keeps its length.
- A list that refreshes itself does so quietly: no overlay, no disabled
  control, the rows replaced in place. It waits while the user is busy with the
  page (`utils/interaction.ts`: a pointer button held, anything done in the
  last few seconds, scrolling included, or text of the page selected), since
  its rows may reorder. An answer that arrives while the user is busy is
  dropped.
- Lists held in the browser (the measurement table) render 50 rows and add 50,
  and also offer **Show all**.
- There is no page-size setting.
- While more is fetched, the button shows a spinner and the list stays as it
  is; the overlay is for a list that is being replaced.
- An empty list says so in a sentence in place of the list ("No tasks match
  this search."), see "Information and notices".

### Views of a list

A list whose entries have pictures can offer more than one view, chosen with a
group of icon toggles at the right of the toolbar, before the actions
(`useViewMode` in `stores/views.ts` remembers the choice per kind of page).

- The dataset list has three: a **compact list** (a table, one line per
  dataset, at most three thumbnails and the count of the rest, tags cut off
  at half the name's column), **cards** (the
  default: everything about a dataset) and a **grid** of tiles (a mosaic of up
  to six measurements, name, byline, date).
- Every view has the same selection, the same actions (View, Analyze,
  Download, as visible buttons) and the same foot; switching keeps what is
  loaded.
- A dataset has **one date** in a list, the one the list sorts by: when it was
  published, or else the later of when it was created and last modified,
  labelled by which it is ("Published", "Modified", "Created"). The other
  dates are in the tooltip and on the dataset's page.

### Filters that combine

Groups that can be shown together are a group of toggles with icon and label
in `#start` ("Show": Mine, Shared with me, Public), not a dropdown. Any number
can be on and the list is their union; the last one stays on. Entries carry
the icon of their group. On a narrow screen the labels give way to the icons.

A toggle whose click may leave the state as it is (the last group, the view
that is shown) reports the click with `@update:pressed`, not `@click`: a
`BButton` that is only given `pressed` switches itself off when clicked.

Why this and not numbered pages: the lists here are scanned and compared, not
addressed by position; nobody needs page 7. A growing list keeps what was
already found on screen, keeps a selection visible, and lets a table be
reordered by dragging across what would have been a page break. The cost is
accepted: no jumping to the far end of a long list (search and sort instead),
and no link to a position in it.

## Versions

A published dataset has numbered versions, each a fixed copy with its own DOI,
and the **Draft**, the editable original they were published from. The version
of the dataset on screen is a chip next to its name in the breadcrumb, not a
control on the page, because it says which dataset the whole page is about:

- grey outline "Draft" for the original, teal "Version N" for the latest
  version, amber "Version N · not latest" with ! for an older one, so that a
  reader who arrived by an old DOI sees at once that there is a newer version;
- on the dataset page the chip opens a menu: Draft (only for those who may see
  it), then the versions newest first with their dates, the latest marked and
  the current one checked, and one line on what a version is;
- on the pages below the dataset (a measurement, publishing) the chip only
  shows the version, since switching there has no counterpart page;
- a dataset that has never been published shows no chip: it has only a draft.

The name is "Draft" everywhere the original is meant; "Work in progress" is not
used any more.

The same place serves any page that shows one of several parts of its object:
the page puts a chip with a menu next to its name in the breadcrumb
(`<Teleport defer to="#breadcrumb-switch">`). The contact calculation does so
for the point of its plots whose maps and distributions are on display:
"Select a point" in grey until one is picked, then its contact area in teal;
the menu lists the points by measurement, in order of load. Picking a point in
a plot and picking it in the menu are the same thing.

## Tracking decisions

This file is the record. No decision-log tooling (MADR, adr-tools) and no
component catalogue (Storybook, Histoire) is used: about ninety components and
one theme file do not carry the upkeep. Reconsider a catalogue when shared
components (`components/ui/`) are reused outside this repository or their
number makes them hard to find.
