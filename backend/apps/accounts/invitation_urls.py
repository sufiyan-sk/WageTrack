from django.urls import path

from apps.accounts.team_views import AcceptInvitationView, InvitationPreviewView

app_name = "invitations"

urlpatterns = [
    path("preview/", InvitationPreviewView.as_view(), name="invitation-preview"),
    path("accept/", AcceptInvitationView.as_view(), name="invitation-accept"),
]
