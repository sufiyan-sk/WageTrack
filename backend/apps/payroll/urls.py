from django.urls import path

from apps.payroll.views import (
    EmployeeAdvancesView,
    EmployeeFinancialSummaryView,
    FinancialTransactionDetailView,
    FinancialTransactionListCreateView,
    FinancialTransactionReverseView,
    PayrollFinalizeView,
    PayrollListView,
    PayrollPreviewView,
    SalaryPaymentListCreateView,
    SalaryPaymentReverseView,
    SalarySummaryView,
)

app_name = "financial"

urlpatterns = [
    path(
        "transactions/",
        FinancialTransactionListCreateView.as_view(),
        name="transaction-list-create",
    ),
    path(
        "transactions/<uuid:transaction_id>/",
        FinancialTransactionDetailView.as_view(),
        name="transaction-detail",
    ),
    path(
        "transactions/<uuid:transaction_id>/reverse/",
        FinancialTransactionReverseView.as_view(),
        name="transaction-reverse",
    ),
    path(
        "employees/<uuid:employee_id>/summary/",
        EmployeeFinancialSummaryView.as_view(),
        name="employee-summary",
    ),
    path(
        "employees/<uuid:employee_id>/advances/",
        EmployeeAdvancesView.as_view(),
        name="employee-advances",
    ),
    path("salary-summary/", SalarySummaryView.as_view(), name="salary-summary"),
    path("payroll/", PayrollListView.as_view(), name="payroll-list"),
    path("payroll/preview/", PayrollPreviewView.as_view(), name="payroll-preview"),
    path(
        "payroll/<uuid:payroll_id>/finalize/",
        PayrollFinalizeView.as_view(),
        name="payroll-finalize",
    ),
    path("payments/", SalaryPaymentListCreateView.as_view(), name="payment-list-create"),
    path(
        "payments/<uuid:payment_id>/reverse/",
        SalaryPaymentReverseView.as_view(),
        name="payment-reverse",
    ),
]
