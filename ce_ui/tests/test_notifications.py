import importlib

import pytest
from django.apps import apps
from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from topobank.notifications import notify
from topobank.notifications.models import Notification
from topobank.testing.factories import UserFactory

UNREAD_LIST_URL = "/inbox/notifications/api/unread_list/"


@pytest.mark.django_db
def test_migration_keeps_notifications_of_existing_models():
    """Also where the notification model has no generic relations."""
    ContentType.objects.create(app_label="analysis", model="analysiscollection")
    user = UserFactory()
    notify(user, "dataset", "Imported", actor=user)
    migration = importlib.import_module(
        "ce_ui.migrations.0002_delete_notifications_of_removed_models"
    )

    migration.delete_notifications(apps, None)

    assert Notification.objects.filter(recipient=user).count() == 1


@pytest.mark.django_db
@pytest.mark.skipif(
    not hasattr(Notification, "actor_content_type"),
    reason="the notification model has no generic relations",
)
@pytest.mark.parametrize("relation", ["actor", "target", "action_object"])
def test_migration_deletes_notifications_of_removed_models(relation):
    removed = ContentType.objects.create(
        app_label="analysis", model="analysiscollection"
    )
    user = UserFactory()
    (kept, broken) = (
        notify(user, "dataset", description, actor=user)[0]
        for description in ("Kept", "Broken")
    )
    Notification.objects.filter(pk=broken.pk).update(
        **{f"{relation}_content_type": removed, f"{relation}_object_id": "1"}
    )
    migration = importlib.import_module(
        "ce_ui.migrations.0002_delete_notifications_of_removed_models"
    )

    migration.delete_notifications(apps, None)

    assert list(Notification.objects.values_list("pk", flat=True)) == [kept.pk]


@pytest.mark.django_db
def test_notify_users_command(client):
    user, other = UserFactory(), UserFactory()

    call_command("notify_users", "Maintenance tonight")
    call_command("notify_users", "Only for you", "--recipient", user.username)

    assert set(
        Notification.objects.values_list("recipient_id", flat=True)
    ) >= {user.pk, other.pk}
    client.force_login(user)
    unread = client.get(UNREAD_LIST_URL).json()["unread_list"]
    assert [n["description"] for n in unread] == ["Only for you", "Maintenance tonight"]
    client.force_login(other)
    unread = client.get(UNREAD_LIST_URL).json()["unread_list"]
    assert [n["description"] for n in unread] == ["Maintenance tonight"]
