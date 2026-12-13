import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Modal, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PaymentCard,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
    SummaryCard,
} from "@/components";
import { formatReadableDate } from "@/components/DatePickerModal";
import {
    ADVANCE_STATUS_META,
    PAYMENT_METHOD_LABELS,
    PAYMENT_TYPE_LABELS,
    paymentsApi,
} from "@/features/payments/paymentsApi";
import type { PaymentTransactionItem } from "@/features/payments/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

export default function EmployeePaymentSummaryScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const employeeId = typeof params.id === "string" ? params.id : "";
    const queryClient = useQueryClient();

    const [reverseTarget, setReverseTarget] = useState<PaymentTransactionItem | null>(null);
    const [reverseReason, setReverseReason] = useState("");
    const [reverseError, setReverseError] = useState<string | null>(null);
    const [bannerMsg, setBannerMsg] = useState<string | null>(null);

    const outstandingQuery = useQuery({
        queryKey: ["employee-outstanding", employeeId],
        queryFn: () => paymentsApi.getEmployeeOutstanding(employeeId),
        enabled: Boolean(employeeId),
    });

    const historyQuery = useQuery({
        queryKey: ["employee-payments", employeeId],
        queryFn: () => paymentsApi.getEmployeePayments(employeeId, { page_size: 40 }),
        enabled: Boolean(employeeId),
    });

    const reverseMutation = useMutation({
        mutationFn: async () => {
            if (!reverseTarget) throw new Error("No transaction selected.");
            if (!reverseReason.trim()) throw new Error("Please enter a reversal reason.");
            return paymentsApi.reversePayment(reverseTarget.id, reverseReason.trim());
        },
        onSuccess: async (res) => {
            setReverseTarget(null);
            setReverseReason("");
            setReverseError(null);
            setBannerMsg(
                `Payment ${res.original_payment.receipt_number} reversed and balances updated.`,
            );
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["employee-outstanding", employeeId] }),
                queryClient.invalidateQueries({ queryKey: ["employee-payments", employeeId] }),
                queryClient.invalidateQueries({ queryKey: ["payments"] }),
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
                queryClient.invalidateQueries({ queryKey: ["advances"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-wages", employeeId] }),
            ]);
        },
        onError: (err) => {
            setReverseError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not reverse payment.",
            );
        },
    });

    const overview = outstandingQuery.data;
    const currency = overview?.currency_code ?? historyQuery.data?.currency_code ?? "INR";
    const summary = overview?.summary;
    const unpaidEntries = overview?.unpaid_entries ?? [];
    const advances = overview?.advances ?? [];
    const transactions = historyQuery.data?.results ?? [];

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <ScrollView
                className="flex-1"
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: 40,
                }}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={outstandingQuery.isRefetching || historyQuery.isRefetching}
                        onRefresh={() => {
                            void outstandingQuery.refetch();
                            void historyQuery.refetch();
                        }}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Employee Payments"
                    subtitle={
                        overview
                            ? `${overview.employee.full_name} · ${overview.employee.employee_code}`
                            : "Earned vs Paid & Advances"
                    }
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "wallet-outline",
                            accessibilityLabel: "Wage profile",
                            onPress: () =>
                                router.push({
                                    pathname: "/employees/[id]/wages",
                                    params: { id: employeeId },
                                }),
                        },
                        {
                            icon: "add-circle-outline",
                            accessibilityLabel: "Make payment",
                            onPress: () =>
                                router.push({
                                    pathname: "/payments/make",
                                    params: { employeeId },
                                }),
                        },
                    ]}
                />

                {outstandingQuery.isLoading ? (
                    <LoadingState count={4} />
                ) : outstandingQuery.isError || !overview || !summary ? (
                    <ErrorState
                        title="Unable to load summary"
                        message={
                            outstandingQuery.error instanceof ApiClientError
                                ? outstandingQuery.error.message
                                : "Could not fetch employee payment summary."
                        }
                        onRetry={() => void outstandingQuery.refetch()}
                    />
                ) : (
                    <>
                        <SummaryCard
                            variant="vibrant"
                            badgeText={overview.employee.branch_name}
                            title="Outstanding Wage Balance"
                            heroValue={formatCurrency(summary.outstanding_balance, currency)}
                            subtitle={`Advances pending recovery: ${formatCurrency(summary.outstanding_advance, currency)}`}
                            metrics={[
                                {
                                    label: "Net Earned",
                                    value: formatCurrency(summary.earned_total, currency),
                                },
                                {
                                    label: "Total Paid",
                                    value: formatCurrency(summary.paid_total, currency),
                                },
                                {
                                    label: "Advance Bal.",
                                    value: formatCurrency(summary.outstanding_advance, currency),
                                },
                            ]}
                            actionLabel="Make Payment"
                            onActionPress={() =>
                                router.push({
                                    pathname: "/payments/make",
                                    params: { employeeId },
                                })
                            }
                        />

                        {bannerMsg ? (
                            <View
                                className="mt-4 flex-row items-center gap-2 px-3.5 py-2.5"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.successSoft,
                                }}
                            >
                                <Ionicons
                                    name="checkmark-circle"
                                    size={iconSizes.sm}
                                    color={colors.success}
                                />
                                <Text
                                    className="flex-1"
                                    style={[typography.caption, { color: colors.success }]}
                                >
                                    {bannerMsg}
                                </Text>
                            </View>
                        ) : null}

                        {/* Quick Action Buttons */}
                        <View className="mt-4 flex-row gap-2.5">
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Pay Wages"
                                    icon="send-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/payments/make",
                                            params: { employeeId },
                                        })
                                    }
                                />
                            </View>
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Advances"
                                    icon="cash-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/advances",
                                            params: { employeeId },
                                        })
                                    }
                                />
                            </View>
                        </View>

                        {/* Unpaid Wage Entries */}
                        <View className="mt-5 flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Unpaid Wage Entries ({unpaidEntries.length})
                            </Text>
                        </View>

                        <View className="mt-2.5 gap-2.5">
                            {unpaidEntries.length === 0 ? (
                                <View
                                    className="p-4"
                                    style={{
                                        borderRadius: borderRadius.lg,
                                        backgroundColor: colors.surface,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        All earned credit entries for this employee are settled.
                                    </Text>
                                </View>
                            ) : (
                                unpaidEntries.map((entry) => {
                                    const rem = Math.max(
                                        0,
                                        Number(entry.final_amount) - Number(entry.paid_amount),
                                    );
                                    return (
                                        <View
                                            key={entry.id}
                                            className="flex-row items-center justify-between p-3.5"
                                            style={[
                                                shadows.card,
                                                {
                                                    borderRadius: borderRadius.lg,
                                                    backgroundColor: colors.surface,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                },
                                            ]}
                                        >
                                            <View className="flex-1">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {formatReadableDate(entry.earning_date)} ·{" "}
                                                    {entry.wage_type}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.textSecondary,
                                                            marginTop: 2,
                                                        },
                                                    ]}
                                                >
                                                    Earned{" "}
                                                    {formatCurrency(entry.final_amount, currency)} ·
                                                    Paid{" "}
                                                    {formatCurrency(entry.paid_amount, currency)}
                                                </Text>
                                            </View>
                                            <View className="items-end">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        {
                                                            color: colors.primaryDark,
                                                            fontVariant: ["tabular-nums"],
                                                        },
                                                    ]}
                                                >
                                                    {formatCurrency(rem, currency)}
                                                </Text>
                                                <StatusBadge
                                                    label={entry.status}
                                                    tone={
                                                        entry.status === "PARTIALLY_PAID"
                                                            ? "warning"
                                                            : "primary"
                                                    }
                                                    size="sm"
                                                    showDot={false}
                                                />
                                            </View>
                                        </View>
                                    );
                                })
                            )}
                        </View>

                        {/* Employee Advances */}
                        {advances.length > 0 ? (
                            <View className="mt-5">
                                <View className="flex-row items-center justify-between">
                                    <Text
                                        style={[
                                            typography.sectionTitle,
                                            { color: colors.textMain },
                                        ]}
                                    >
                                        Advance Records ({advances.length})
                                    </Text>
                                    <TouchableOpacity
                                        onPress={() =>
                                            router.push({
                                                pathname: "/advances",
                                                params: { employeeId },
                                            })
                                        }
                                    >
                                        <Text style={[typography.micro, { color: colors.primary }]}>
                                            Manage
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                                <View className="mt-2.5 gap-2.5">
                                    {advances.slice(0, 5).map((adv) => {
                                        const meta = ADVANCE_STATUS_META[adv.status];
                                        return (
                                            <View
                                                key={adv.id}
                                                className="flex-row items-center justify-between p-3.5"
                                                style={{
                                                    borderRadius: borderRadius.lg,
                                                    backgroundColor: colors.surface,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                }}
                                            >
                                                <View className="flex-1">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain },
                                                        ]}
                                                    >
                                                        {formatCurrency(
                                                            adv.requested_amount,
                                                            currency,
                                                        )}
                                                    </Text>
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textSecondary },
                                                        ]}
                                                    >
                                                        {formatReadableDate(adv.request_date)} ·
                                                        Outstanding{" "}
                                                        {formatCurrency(
                                                            adv.outstanding_advance,
                                                            currency,
                                                        )}
                                                    </Text>
                                                </View>
                                                <StatusBadge label={meta.label} tone={meta.tone} />
                                            </View>
                                        );
                                    })}
                                </View>
                            </View>
                        ) : null}

                        {/* Payment History */}
                        <View className="mt-5 flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Payment History
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                {transactions.length} transactions
                            </Text>
                        </View>

                        <View className="mt-3 gap-3">
                            {historyQuery.isLoading ? (
                                <LoadingState count={3} />
                            ) : transactions.length === 0 ? (
                                <EmptyState
                                    icon="receipt-outline"
                                    title="No payments recorded"
                                    message="No payouts have been made for this employee yet."
                                />
                            ) : (
                                transactions.map((tx) => {
                                    const canReverse =
                                        tx.status === "COMPLETED" &&
                                        tx.payment_type !== "PAYMENT_REVERSAL";
                                    return (
                                        <PaymentCard
                                            key={tx.id}
                                            title={`${PAYMENT_TYPE_LABELS[tx.payment_type]} · ${tx.receipt_number}`}
                                            dateLabel={formatReadableDate(tx.payment_date)}
                                            methodLabel={PAYMENT_METHOD_LABELS[tx.payment_method]}
                                            {...(tx.reference_number
                                                ? { referenceLabel: tx.reference_number }
                                                : {})}
                                            amountLabel={formatCurrency(tx.amount, currency)}
                                            status={
                                                tx.status === "REVERSED" ? "reversed" : "posted"
                                            }
                                            onPress={() =>
                                                router.push({
                                                    pathname: "/payments/[id]",
                                                    params: { id: tx.id },
                                                })
                                            }
                                            {...(canReverse
                                                ? {
                                                      onReversePress: () => {
                                                          setReverseTarget(tx);
                                                          setReverseReason("");
                                                          setReverseError(null);
                                                      },
                                                  }
                                                : {})}
                                        />
                                    );
                                })
                            )}
                        </View>
                    </>
                )}
            </ScrollView>

            <Modal
                visible={reverseTarget !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setReverseTarget(null)}
            >
                <View
                    className="flex-1 justify-center px-5"
                    style={{ backgroundColor: "rgba(32, 32, 42, 0.48)" }}
                >
                    <View
                        className="gap-3 p-5"
                        style={{
                            borderRadius: borderRadius.xl,
                            backgroundColor: colors.surface,
                        }}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Reverse Payment
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            {reverseTarget
                                ? `${reverseTarget.receipt_number} · ${formatCurrency(reverseTarget.amount, currency)}`
                                : ""}
                        </Text>
                        <FormInput
                            label="Reversal Reason *"
                            value={reverseReason}
                            onChangeText={setReverseReason}
                            placeholder="Reason for reversing this payment"
                            multiline
                        />
                        {reverseError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {reverseError}
                            </Text>
                        ) : null}
                        <View className="mt-1 flex-row gap-2.5">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Cancel"
                                    onPress={() => setReverseTarget(null)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Confirm Reverse"
                                    loading={reverseMutation.isPending}
                                    onPress={() => reverseMutation.mutate()}
                                />
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
