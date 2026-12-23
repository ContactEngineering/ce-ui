from django.db import models


class Citation(models.Model):
    """
    Bibliographic metadata of a DOI that an analysis reported.

    Workflows report the publications behind their methods as bare DOIs
    (`WorkflowResult.dois`). A daily beat task (`ce_ui.tasks.fetch_citations`)
    looks each one up on doi.org and keeps the CSL-JSON here, so that the
    bibliography can show a readable citation without asking doi.org on every
    request. A DOI without a row, or whose lookup failed, is shown bare.
    """

    # Lower case: DOIs are case-insensitive, and the lookup normalizes too
    doi = models.CharField(max_length=255, unique=True)
    # CSL-JSON as returned by doi.org's content negotiation, null until a
    # lookup succeeded
    csl = models.JSONField(null=True, blank=True)
    # Time of the last lookup, successful or not
    fetched_at = models.DateTimeField(null=True, blank=True)
    # Why the last lookup failed, empty if it did not
    error = models.TextField(blank=True)

    def __str__(self):
        return self.doi
