from django.urls import path

from apps.wages.views import (
    WageBonusCreateView,
    WageDeductionCreateView,
    WageGenerateView,
    WageLedgerListView,
    WageOutstandingListView,
    WageRecalculateView,
)

app_name = "wages"

urlpatterns = [
    path("", WageLedgerListView.as_view(), name="ledger-list"),
    path("generate/", WageGenerateView.as_view(), name="generate"),
    path("outstanding/", WageOutstandingListView.as_view(), name="outstanding"),
    path("bonuses/", WageBonusCreateView.as_view(), name="bonuses"),
    path("deductions/", WageDeductionCreateView.as_view(), name="deductions"),
    path("recalculate/", WageRecalculateView.as_view(), name="recalculate"),
]
