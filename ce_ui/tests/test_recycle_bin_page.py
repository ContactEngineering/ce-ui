"""The recycle bin page (topobank#1024) is for signed-in users and mounts the
page component that lists and restores deleted items."""

import pytest
from django.urls import reverse


@pytest.mark.django_db
def test_recycle_bin_requires_login(client):
    response = client.get(reverse("ce_ui:recycle-bin"))
    assert response.status_code == 302
    assert "login" in response.url


@pytest.mark.django_db
def test_recycle_bin_mounts_its_component(client, user_alice, orcid_socialapp):
    client.force_login(user_alice)
    response = client.get(reverse("ce_ui:recycle-bin"))
    assert response.status_code == 200
    assert response.context["vue_component"] == "RecycleBin"
