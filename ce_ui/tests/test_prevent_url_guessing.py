import pytest
from django.contrib.auth.models import Permission
from django.urls import reverse
from topobank.authorization import get_anonymous_user
from topobank.testing.factories import SurfaceFactory

from ce_ui.views import _users_share_dataset


@pytest.mark.django_db
def test_sharing_profile(client, django_user_model, handle_usage_statistics):
    user1 = django_user_model.objects.create_user(username='testuser1', password="abcd$1234")
    user2 = django_user_model.objects.create_user(username='testuser2', password="abcd$5678")

    # give both user permissions to skip all terms, we want to test independently from this
    skip_perm = Permission.objects.get(codename='can_skip_terms')
    user1.user_permissions.add(skip_perm)
    user2.user_permissions.add(skip_perm)

    assert client.login(username='testuser1', password='abcd$1234')

    response = client.get(reverse('ce_ui:user-detail', kwargs={'username': 'testuser1'}))  # same user
    assert response.status_code == 200

    #
    # both users don't share anything, so they can't see each others profiles
    #
    assert not _users_share_dataset(user1, user2)

    response = client.get(reverse('ce_ui:user-detail', kwargs={'username': 'testuser2'}))  # other user!!
    assert response.status_code == 403  # Forbidden

    # share sth. and the view of profile is possible
    surface = SurfaceFactory(created_by=user1)
    surface.permissions.grant_for_user(user2, "view")

    assert _users_share_dataset(user1, user2)
    response = client.get(reverse('ce_ui:user-detail', kwargs={'username': 'testuser2'}))
    assert response.status_code == 200  # Allowed


@pytest.fixture
def three_users(django_user_model):
    users = [
        django_user_model.objects.create_user(username=name, password="abcd$1234")
        for name in ("reader", "other", "author")
    ]
    skip_perm = Permission.objects.get(codename='can_skip_terms')
    for user in users:
        user.user_permissions.add(skip_perm)
    return users


@pytest.mark.django_db
def test_a_published_dataset_is_not_shared_between_its_readers(
    client, three_users, handle_usage_statistics
):
    """It is public through the anonymous user, whom every user stands in for."""
    reader, other, author = three_users
    surface = SurfaceFactory(created_by=author)
    surface.grant_permission(get_anonymous_user(), "view")

    # Both can read it...
    assert surface.has_permission(reader, "view")
    assert surface.has_permission(other, "view")
    # ...which does not make them, or its author, collaborators
    assert not _users_share_dataset(reader, other)
    assert not _users_share_dataset(reader, author)

    client.force_login(reader)
    for username in ("other", "author"):
        response = client.get(reverse('ce_ui:user-detail', kwargs={'username': username}))
        assert response.status_code == 403


@pytest.mark.django_db
def test_a_dataset_a_third_user_shares_with_both_is_shared(three_users):
    reader, other, author = three_users
    surface = SurfaceFactory(created_by=author)
    surface.permissions.grant_for_user(reader, "view")
    assert not _users_share_dataset(reader, other)

    surface.permissions.grant_for_user(other, "view")

    assert _users_share_dataset(reader, other)
    assert _users_share_dataset(other, reader)
    assert _users_share_dataset(reader, author)


@pytest.mark.django_db
def test_nobody_shares_a_dataset_with_the_anonymous_user(three_users):
    _, _, author = three_users
    surface = SurfaceFactory(created_by=author)
    surface.grant_permission(get_anonymous_user(), "view")

    assert not _users_share_dataset(author, get_anonymous_user())
