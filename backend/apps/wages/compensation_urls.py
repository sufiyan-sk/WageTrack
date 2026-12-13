from django.urls import path

from apps.wages.views import CompensationListCreateView

app_name = "compensation"

urlpatterns = [
    path("", CompensationListCreateView.as_view(), name="list-create"),
]
