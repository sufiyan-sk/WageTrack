from django.urls import path

from apps.payments.views import PaymentDetailView, PaymentListCreateView, PaymentReverseView

app_name = "payments"

urlpatterns = [
    path("", PaymentListCreateView.as_view(), name="list-create"),
    path("<uuid:payment_id>/", PaymentDetailView.as_view(), name="detail"),
    path("<uuid:payment_id>/reverse/", PaymentReverseView.as_view(), name="reverse"),
]
