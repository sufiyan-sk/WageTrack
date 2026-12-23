from django.urls import path

from apps.accounts.team_views import (
    AdminMembershipDetailView,
    CompanyAdminsView,
    InviteAdminView,
    ReactivateAdminView,
    RemoveAdminView,
    ResendInvitationView,
    RevokeInvitationView,
    SuspendAdminView,
    TransferOwnershipView,
)

app_name = "company_team"

urlpatterns = [
    path("admins/", CompanyAdminsView.as_view(), name="company-admins"),
    path("admins/invite/", InviteAdminView.as_view(), name="company-admin-invite"),
    path(
        "admins/<uuid:membership_id>/",
        AdminMembershipDetailView.as_view(),
        name="company-admin-detail",
    ),
    path(
        "admins/<uuid:membership_id>/suspend/",
        SuspendAdminView.as_view(),
        name="company-admin-suspend",
    ),
    path(
        "admins/<uuid:membership_id>/reactivate/",
        ReactivateAdminView.as_view(),
        name="company-admin-reactivate",
    ),
    path(
        "admins/<uuid:membership_id>/remove/",
        RemoveAdminView.as_view(),
        name="company-admin-remove",
    ),
    path(
        "invitations/<uuid:invitation_id>/resend/",
        ResendInvitationView.as_view(),
        name="company-invitation-resend",
    ),
    path(
        "invitations/<uuid:invitation_id>/revoke/",
        RevokeInvitationView.as_view(),
        name="company-invitation-revoke",
    ),
    path("transfer-ownership/", TransferOwnershipView.as_view(), name="company-transfer-ownership"),
]
