import logging

from django.core.management import call_command
from topobank.taskapp.celeryapp import app

_log = logging.getLogger(__name__)


@app.task
def truncate_request_profiler_logs():
    """
    Delete profiler records older than REQUEST_PROFILER_LOG_TRUNCATION_DAYS.

    Celery beat cannot invoke a management command directly, so this wraps the
    one shipped by `request_profiler`. Note that the command only reports what it
    would delete unless `--commit` is passed, hence passing it explicitly here.
    """
    _log.info("Truncating request profiler logs.")
    call_command("truncate_request_profiler_logs", "--commit")


@app.task
def fetch_citations(retry_after_days=7):
    """
    Look up the citations of the DOIs that analyses reported.

    Fetches the CSL-JSON of every DOI in `WorkflowResult.dois` that has no
    `Citation` yet, and retries the ones whose lookup failed once
    `retry_after_days` have passed. Bibliographic metadata does not change, so a
    successful lookup is not repeated. Runs daily from beat; the bibliography
    shows a bare DOI until its lookup succeeded.
    """
    import requests
    from django.utils import timezone
    from topobank.analysis.models import WorkflowResult

    from ce_ui.citations import fetch_csl, normalize_doi
    from ce_ui.models import Citation

    dois = set()
    # Few distinct lists: every result of a workflow reports the same DOIs
    for reported in (
        WorkflowResult.objects.order_by().values_list("dois", flat=True).distinct()
    ):
        if isinstance(reported, list):
            dois.update(filter(None, map(normalize_doi, reported)))

    now = timezone.now()
    retry_before = now - timezone.timedelta(days=retry_after_days)
    known = {c.doi: c for c in Citation.objects.filter(doi__in=dois)}
    for doi in sorted(dois):
        citation = known.get(doi)
        if citation is not None and (
            citation.csl is not None
            or (citation.fetched_at is not None and citation.fetched_at > retry_before)
        ):
            continue
        try:
            csl, error = fetch_csl(doi), ""
        except (requests.RequestException, ValueError) as exc:
            _log.warning(f"Could not fetch the citation of DOI {doi}: {exc}")
            csl, error = None, str(exc)
        Citation.objects.update_or_create(
            doi=doi, defaults={"csl": csl, "fetched_at": now, "error": error}
        )
