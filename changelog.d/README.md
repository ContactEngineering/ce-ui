# Changelog fragments

Every pull request adds its changelog entry here, as a file of its own, instead of
editing [CHANGELOG.md](../CHANGELOG.md). At release,
[towncrier](https://towncrier.readthedocs.io) turns the files into the new version's
section of `CHANGELOG.md` and deletes them. No two pull requests edit the same file,
so open pull requests no longer conflict over the changelog.

## Writing one

One file per change, directly in this folder:

```
changelog.d/<name>.<type>.md
```

- **`<name>`** keeps the file apart from the others; use the pull request's
  number. It is not rendered: this changelog carries no references. Any name
  without dots or spaces works. A second change of the same type in one pull
  request is `<name>.<type>.1.md`.
- **`<type>`** is the bullet's prefix, in lowercase: `enh` (new feature), `bug`
  (fix), `api` (interface change), `perf` (speed or memory), `maint`, `tst`,
  `doc`, `build`, `ci`. A release lists them in this order.
- **The text is the bullet without `- ENH: `**, which comes from the file name.
  Write it on one line or several; it is wrapped at 80 columns when rendered.

```sh
printf 'Requires Python 3.11 or newer\n' > changelog.d/42.maint.md
```

## Style

Keep to these so entries stay uniform. The fragment check enforces the ones
marked (checked).

- One bullet per user-visible change. No bullet or prefix of your own (checked).
- At most two lines once rendered (checked), about 200 characters (checked).
- Say what changed for the user and, if useful, why or by how much. Omit
  internals: no function, class, file or variable names (no backticks, checked),
  no environment variables (checked), no commit, pull request or issue
  references (checked).
- No trailing period (checked).
- Small related fixes may share one bullet.

A pull request with nothing anyone would notice (a refactoring, a test-only change,
a fix to an old entry) takes the `no-changelog` label instead.

## Previewing

```sh
uvx towncrier build --draft --version 1.39.0
python .github/check_changelog_fragments.py
```

The first prints the section the fragments would make, without changing anything.
The second checks the fragments against the style (with file arguments, just
those). It needs Python 3.11 or later, or `tomli` on Python 3.10.

## Releasing

On a release branch off `main`:

```sh
uvx towncrier build --yes --version 1.39.0 --date "$(LC_ALL=C date -u +%d%b%y)"
```

That writes the `v1.39.0 (DDMonYY)` section at the top of `CHANGELOG.md` and
`git rm`s the fragments. Commit, open the release pull request, and tag the merge
commit `1.39.0`: the package takes its version from the tag.

Pushing the tag creates the [release page](../../../releases) on GitHub, titled
`v1.39.0`, with that section as its notes (the `Release` workflow,
`.github/workflows/release.yml`, and `.github/release_notes.py`) and starts the
upload to PyPI.
The workflow fails if `CHANGELOG.md` at the tag has no section for the version,
so tag only after the release pull request is merged. Check that the page is
there.

## Checks

The `Changelog fragment` check fails a pull request into `main` that adds no
fragment or edits `CHANGELOG.md` directly. A release pull request, which edits
`CHANGELOG.md` and deletes fragments, passes. The `no-changelog` label lifts both
rules, but the fragments a pull request adds or changes are always checked.

The layout is set in `[tool.towncrier]` in `pyproject.toml`, the heading and
bullets in [template.md.j2](template.md.j2), and the style the check enforces in
`[tool.changelog-fragments]`. The check itself,
`.github/check_changelog_fragments.py`, and the workflow that runs it,
`.github/workflows/changelog.yml`, are the same in every repository that keeps
its changelog this way; change them in all of them together.
