from django.apps import apps as global_apps
from django.db import migrations
from django.db.models import Q


def delete_notifications(apps, schema_editor):
    """
    Delete notifications whose actor, target or action object is of a model
    that no longer exists.

    Notifications sent by the AnalysisCollection model, removed in topobank's
    analysis migration 0029, made the notification list crash for the users who
    still had them: django-notifications resolved these relations when it listed
    notifications.

    Which models exist is decided by the code that is running, not by `apps`,
    the historical state: models of apps whose migrations have not been applied
    yet would look removed there.
    """
    using = schema_editor.connection.alias if schema_editor else "default"
    ContentType = apps.get_model("contenttypes", "ContentType")
    Notification = apps.get_model("notifications", "Notification")

    # topobank has replaced django-notifications by a model without generic
    # relations. On a new database, its migrations may run before this one.
    fields = {field.name for field in Notification._meta.get_fields()}
    if "actor_content_type" not in fields:
        return

    removed = []
    for content_type in ContentType.objects.using(using).all():
        try:
            global_apps.get_model(content_type.app_label, content_type.model)
        except LookupError:
            removed.append(content_type.pk)
    if removed:
        Notification.objects.using(using).filter(
            Q(actor_content_type__in=removed)
            | Q(target_content_type__in=removed)
            | Q(action_object_content_type__in=removed)
        ).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("ce_ui", "0001_profilingrecord_start_ts_date_idx"),
        ("contenttypes", "0002_remove_content_type_name"),
        ("notifications", "0010_rename_notification_recipient_unread_notificatio_recipie_8bedf2_idx"),
    ]

    operations = [
        migrations.RunPython(delete_notifications, migrations.RunPython.noop),
    ]
