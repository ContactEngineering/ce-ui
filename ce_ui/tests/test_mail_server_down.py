"""
What happens when the mail server does not respond.

django-allauth mails a notification about a change to an account within the
request that made the change, after it is stored. The change must not look as if
it had failed because of that mail.
"""

import logging
import smtplib

import pytest
from allauth.account.models import EmailAddress
from allauth.core import context
from allauth.socialaccount.models import SocialAccount, SocialLogin
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail.backends.base import BaseEmailBackend
from django.test import RequestFactory
from django.urls import reverse

PASSWORD = "a-very-secret-password"


class TimeoutBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        raise TimeoutError("timed out")


class RefusingBackend(BaseEmailBackend):
    def send_messages(self, email_messages):
        raise smtplib.SMTPServerDisconnected("Connection unexpectedly closed")


@pytest.fixture(params=[TimeoutBackend, RefusingBackend])
def mail_server_down(request, settings):
    settings.EMAIL_BACKEND = f"{__name__}.{request.param.__name__}"


@pytest.fixture
def user(db):
    user = get_user_model().objects.create(username="researcher", name="A Researcher")
    user.set_password(PASSWORD)
    user.save()
    EmailAddress.objects.create(
        user=user, email="researcher@example.org", verified=True, primary=True
    )
    return user


def test_connecting_an_identity_succeeds(
    user, google_socialapp, mail_server_down, caplog
):
    request = RequestFactory().get("/")
    request.session = {}
    request.user = user
    with context.request_context(request), caplog.at_level(logging.WARNING):
        SocialLogin(
            user=user, account=SocialAccount(provider="google", uid="12345")
        ).connect(request, user)

    assert SocialAccount.objects.filter(user=user, provider="google").exists()
    records = [r for r in caplog.records if r.name == "ce_ui.users.adapters"]
    # Not an error: those are mailed to the admins, over the same server
    assert [r.levelno for r in records] == [logging.WARNING]
    assert "account_connected" in records[0].getMessage()


def test_changing_the_password_succeeds(user, client, mail_server_down):
    client.force_login(user)
    response = client.post(
        reverse("account_change_password"),
        {
            "oldpassword": PASSWORD,
            "password1": "another-secret-password",
            "password2": "another-secret-password",
        },
    )

    assert response.status_code == 302
    user.refresh_from_db()
    assert user.check_password("another-secret-password")


def test_a_mail_server_that_does_not_respond_is_given_up_on():
    assert settings.EMAIL_TIMEOUT is not None
    assert 0 < settings.EMAIL_TIMEOUT <= 30
