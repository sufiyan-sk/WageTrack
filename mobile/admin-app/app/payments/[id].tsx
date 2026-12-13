import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Modal, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { formatReadableDate } from "@/components/DatePickerModal";
import {
    PAYMENT_METHOD_LABELS,
    PAYMENT_TYPE_LABELS,
    paymentsApi,
} from "@/features/payments/paymentsApi";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

export default function PaymentReceiptScreen() {
    const params = useLocalSearchParams<{ id?: string; justCreated?: string }>();
    const paymentId = typeof params.id === "string" ? params.id : "";
    const justCreated = params.justCreated === "1";
    const queryClient = useQueryClient();

    const [showReverseModal, setShowReverseModal] = useState(false);
    const [reverseReason, setReverseReason] = useState("");
    const [reverseError, setReverseError] = useState<string | null>(null);
    const [bannerMsg, setBannerMsg] = useState<string | null>(
        justCreated ? "Payment confirmed and receipt generated." : null,
    );

    const receiptQuery = useQuery({
        queryKey: ["payment-receipt", paymentId],
        queryFn: () => paymentsApi.getPayment(paymentId),
        enabled: Boolean(paymentId),
    });

    const reverseMutation = useMutation({
        mutationFn: async () => {
            if (!reverseReason.trim()) {
                throw new Error("Please enter a reversal reason.");
            }
            return paymentsApi.reversePayment(paymentId, reverseReason.trim());
        },
        onSuccess: async () => {
            setShowReverseModal(false);
            setReverseReason("");
            setReverseError(null);
            setBannerMsg("Payment reversed. All allocated wage balances were restored.");
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["payment-receipt", paymentId] }),
                queryClient.invalidateQueries({ queryKey: ["payments"] }),
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
                queryClient.invalidateQueries({ queryKey: ["advances"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-outstanding"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-wages"] }),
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

    const tx = receiptQuery.data;
    const currency = tx?.currency_code ?? "INR";
    const isReversed = tx?.status === "REVERSED";
    const isReversalEntry = tx?.payment_type === "PAYMENT_REVERSAL";
    const canReverse = Boolean(tx && !isReversed && !isReversalEntry);

    async function handleShareReceipt() {
        if (!tx) return;
        const lines = [
            `${tx.company_name ?? "WageTrack"} — Payment Receipt`,
            `Receipt #: ${tx.receipt_number}`,
            `Employee: ${tx.employee_name} (${tx.employee_code})`,
            `Type: ${PAYMENT_TYPE_LABELS[tx.payment_type]}`,
            `Method: ${PAYMENT_METHOD_LABELS[tx.payment_method]}`,
            `Amount: ${formatCurrency(tx.amount, currency)}`,
            `Date: ${formatReadableDate(tx.payment_date)}`,
            `Status: ${tx.status}`,
            tx.reference_number ? `Reference: ${tx.reference_number}` : "",
            tx.notes ? `Notes: ${tx.notes}` : "",
        ].filter(Boolean);
        await Share.share({ message: lines.join("\n") });
    }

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
                        refreshing={receiptQuery.isRefetching}
                        onRefresh={() => void receiptQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Payment Receipt"
                    subtitle={tx ? tx.receipt_number : "Transaction details"}
                    showBack
                    onBackPress={() => router.back()}
                    {...(tx
                        ? {
                              actions: [
                                  {
                                      icon: "share-social-outline",
                                      accessibilityLabel: "Share receipt",
                                      onPress: () => void handleShareReceipt(),
                                  },
                              ],
                          }
                        : {})}
                />

                {receiptQuery.isLoading ? (
                    <LoadingState count={3} />
                ) : receiptQuery.isError || !tx ? (
                    <ErrorState
                        title="Could not load receipt"
                        message={
                            receiptQuery.error instanceof ApiClientError
                                ? receiptQuery.error.message
                                : "Receipt not found."
                        }
                        onRetry={() => void receiptQuery.refetch()}
                    />
                ) : (
                    <>
                        {bannerMsg ? (
                            <View
                                className="mb-4 flex-row items-center gap-2 px-3.5 py-2.5"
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

                        {/* Receipt Card */}
                        <View
                            className="p-5"
                            style={[
                                shadows.card,
                                {
                                    borderRadius: borderRadius.xl,
                                    backgroundColor: colors.surface,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                },
                            ]}
                        >
                            <View className="items-center pb-4">
                                <View
                                    className="items-center justify-center"
                                    style={{
                                        width: 56,
                                        height: 56,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: isReversed
                                            ? colors.dangerSoft
                                            : isReversalEntry
                                              ? colors.warningSoft
                                              : colors.successSoft,
                                    }}
                                >
                                    <Ionicons
                                        name={
                                            isReversed || isReversalEntry
                                                ? "return-up-back-outline"
                                                : "checkmark-done"
                                        }
                                        size={28}
                                        color={
                                            isReversed
                                                ? colors.danger
                                                : isReversalEntry
                                                  ? colors.warning
                                                  : colors.success
                                        }
                                    />
                                </View>

                                <Text
                                    className="mt-3"
                                    style={[
                                        typography.displayHero,
                                        {
                                            color: isReversed
                                                ? colors.textSecondary
                                                : colors.textMain,
                                            textDecorationLine: isReversed
                                                ? "line-through"
                                                : "none",
                                            fontVariant: ["tabular-nums"],
                                        },
                                    ]}
                                >
                                    {formatCurrency(tx.amount, currency)}
                                </Text>

                                <View className="mt-2 flex-row items-center gap-2">
                                    <StatusBadge
                                        label={
                                            isReversalEntry
                                                ? "Reversal Entry"
                                                : isReversed
                                                  ? "Reversed"
                                                  : "Completed"
                                        }
                                        tone={
                                            isReversed
                                                ? "danger"
                                                : isReversalEntry
                                                  ? "warning"
                                                  : "success"
                                        }
                                    />
                                    <StatusBadge
                                        label={PAYMENT_TYPE_LABELS[tx.payment_type]}
                                        tone="primary"
                                        showDot={false}
                                    />
                                </View>
                            </View>

                            <View
                                className="gap-2.5 pt-4"
                                style={{
                                    borderTopWidth: 1,
                                    borderTopColor: colors.borderSubtle,
                                }}
                            >
                                <ReceiptRow label="Receipt #" value={tx.receipt_number} />
                                {tx.company_name ? (
                                    <ReceiptRow label="Company" value={tx.company_name} />
                                ) : null}
                                <ReceiptRow
                                    label="Employee"
                                    value={`${tx.employee_name} (${tx.employee_code})`}
                                />
                                <ReceiptRow label="Branch" value={tx.branch_name} />
                                <ReceiptRow
                                    label="Payment Date"
                                    value={formatReadableDate(tx.payment_date)}
                                />
                                <ReceiptRow
                                    label="Payment Method"
                                    value={PAYMENT_METHOD_LABELS[tx.payment_method]}
                                />
                                {tx.reference_number ? (
                                    <ReceiptRow label="Reference #" value={tx.reference_number} />
                                ) : null}
                                {tx.created_by_name ? (
                                    <ReceiptRow label="Recorded By" value={tx.created_by_name} />
                                ) : null}
                                {tx.notes ? <ReceiptRow label="Notes" value={tx.notes} /> : null}
                                {tx.reversal_reason ? (
                                    <ReceiptRow
                                        label="Reversal Reason"
                                        value={tx.reversal_reason}
                                        tone="danger"
                                    />
                                ) : null}
                                {tx.reversed_by_name ? (
                                    <ReceiptRow label="Reversed By" value={tx.reversed_by_name} />
                                ) : null}
                            </View>
                        </View>

                        {/* Allocations Breakdown */}
                        {tx.allocations.length > 0 ? (
                            <View
                                className="mt-4 gap-3 p-4"
                                style={[
                                    shadows.card,
                                    {
                                        borderRadius: borderRadius.xl,
                                        backgroundColor: colors.surface,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <View className="flex-row items-center justify-between">
                                    <Text
                                        style={[
                                            typography.sectionTitle,
                                            { color: colors.textMain },
                                        ]}
                                    >
                                        Wage Entry Allocations
                                    </Text>
                                    <StatusBadge
                                        label={`${tx.allocations.length} entr${tx.allocations.length === 1 ? "y" : "ies"}`}
                                        tone="primary"
                                        size="sm"
                                        showDot={false}
                                    />
                                </View>

                                {tx.allocations.map((alloc) => (
                                    <View
                                        key={alloc.id}
                                        className="flex-row items-center justify-between p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: colors.surfaceMuted,
                                        }}
                                    >
                                        <View className="flex-1">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                {formatReadableDate(alloc.earning_date)} ·{" "}
                                                {alloc.wage_type}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary, marginTop: 2 },
                                                ]}
                                            >
                                                {alloc.allocation_type} · Earned{" "}
                                                {formatCurrency(alloc.entry_final_amount, currency)}
                                                {alloc.is_reversed ? " · Reversed" : ""}
                                            </Text>
                                        </View>
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                {
                                                    color: alloc.is_reversed
                                                        ? colors.textSecondary
                                                        : colors.primaryDark,
                                                    fontVariant: ["tabular-nums"],
                                                },
                                            ]}
                                        >
                                            {formatCurrency(alloc.allocated_amount, currency)}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        ) : null}

                        {/* Action Buttons */}
                        <View className="mt-5 gap-2.5">
                            <PrimaryButton
                                label="View Employee Payment Summary"
                                icon="person-outline"
                                onPress={() =>
                                    router.push({
                                        pathname: "/employees/[id]/payments",
                                        params: { id: tx.employee_id },
                                    })
                                }
                            />

                            {tx.reversal_transaction_id ? (
                                <SecondaryButton
                                    label="View Reversal Audit Entry"
                                    icon="document-text-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/payments/[id]",
                                            params: { id: tx.reversal_transaction_id! },
                                        })
                                    }
                                />
                            ) : null}

                            {tx.reversed_transaction_id ? (
                                <SecondaryButton
                                    label="View Original Payment Receipt"
                                    icon="receipt-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/payments/[id]",
                                            params: { id: tx.reversed_transaction_id! },
                                        })
                                    }
                                />
                            ) : null}

                            {canReverse ? (
                                <SecondaryButton
                                    label="Reverse This Payment"
                                    icon="refresh-outline"
                                    onPress={() => {
                                        setReverseReason("");
                                        setReverseError(null);
                                        setShowReverseModal(true);
                                    }}
                                />
                            ) : null}
                        </View>
                    </>
                )}
            </ScrollView>

            <Modal
                visible={showReverseModal}
                transparent
                animationType="fade"
                onRequestClose={() => setShowReverseModal(false)}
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
                            Reverse Payment Receipt
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            Completed payments are immutable and cannot be deleted. Reversing posts
                            a counter transaction and restores any allocated wage entry balances.
                        </Text>

                        <FormInput
                            label="Reversal Reason *"
                            value={reverseReason}
                            onChangeText={setReverseReason}
                            placeholder="Explain why this payment is being reversed"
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
                                    onPress={() => setShowReverseModal(false)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Reverse Payment"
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

function ReceiptRow({
    label,
    value,
    tone = "default",
}: {
    label: string;
    value: string;
    tone?: "default" | "danger";
}) {
    return (
        <View className="flex-row items-start justify-between gap-4">
            <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
            <Text
                className="flex-1 text-right"
                style={[
                    typography.caption,
                    {
                        color: tone === "danger" ? colors.danger : colors.textMain,
                        fontWeight: "600",
                    },
                ]}
            >
                {value}
            </Text>
        </View>
    );
}
