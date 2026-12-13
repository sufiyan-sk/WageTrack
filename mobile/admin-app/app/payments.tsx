import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
    Modal,
    Pressable,
    RefreshControl,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PaymentCard,
    PrimaryButton,
    SearchBar,
    SecondaryButton,
    SummaryCard,
} from "@/components";
import { formatReadableDate } from "@/components/DatePickerModal";
import {
    PAYMENT_METHOD_LABELS,
    PAYMENT_TYPE_LABELS,
    paymentsApi,
} from "@/features/payments/paymentsApi";
import type {
    PaymentMethod,
    PaymentStatus,
    PaymentTransactionItem,
    PaymentType,
} from "@/features/payments/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const TYPE_FILTERS: { label: string; value: PaymentType | "" }[] = [
    { label: "All Types", value: "" },
    { label: "Wage", value: "WAGE_PAYMENT" },
    { label: "Salary", value: "SALARY_PAYMENT" },
    { label: "Advance", value: "ADVANCE_PAYMENT" },
    { label: "Bonus", value: "BONUS_PAYMENT" },
    { label: "Reversal", value: "PAYMENT_REVERSAL" },
];

const METHOD_FILTERS: { label: string; value: PaymentMethod | "" }[] = [
    { label: "All Methods", value: "" },
    { label: "Cash", value: "CASH" },
    { label: "UPI", value: "UPI" },
    { label: "Bank", value: "BANK_TRANSFER" },
    { label: "Other", value: "OTHER" },
];

const STATUS_FILTERS: { label: string; value: PaymentStatus | "" }[] = [
    { label: "All Status", value: "" },
    { label: "Posted", value: "COMPLETED" },
    { label: "Reversed", value: "REVERSED" },
];

export default function PaymentsHubScreen() {
    const queryClient = useQueryClient();
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [showFilters, setShowFilters] = useState(false);
    const [typeFilter, setTypeFilter] = useState<PaymentType | "">("");
    const [methodFilter, setMethodFilter] = useState<PaymentMethod | "">("");
    const [statusFilter, setStatusFilter] = useState<PaymentStatus | "">("");

    const [reverseTarget, setReverseTarget] = useState<PaymentTransactionItem | null>(null);
    const [reverseReason, setReverseReason] = useState("");
    const [reverseError, setReverseError] = useState<string | null>(null);
    const [bannerMessage, setBannerMessage] = useState<string | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const paymentsQuery = useQuery({
        queryKey: [
            "payments",
            "list",
            {
                search: debouncedSearch,
                typeFilter,
                methodFilter,
                statusFilter,
            },
        ],
        queryFn: () =>
            paymentsApi.listPayments({
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
                ...(typeFilter ? { payment_type: typeFilter } : {}),
                ...(methodFilter ? { payment_method: methodFilter } : {}),
                ...(statusFilter ? { status: statusFilter } : {}),
                page_size: 40,
            }),
    });

    const reverseMutation = useMutation({
        mutationFn: async () => {
            if (!reverseTarget) throw new Error("No transaction selected.");
            if (!reverseReason.trim()) throw new Error("Please enter a reversal reason.");
            return paymentsApi.reversePayment(reverseTarget.id, reverseReason.trim());
        },
        onSuccess: async (res) => {
            const receipt = res.original_payment.receipt_number;
            setReverseTarget(null);
            setReverseReason("");
            setReverseError(null);
            setBannerMessage(`Payment ${receipt} reversed and balances restored.`);
            await Promise.all([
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

    const data = paymentsQuery.data;
    const currency = data?.currency_code ?? "INR";
    const summary = data?.summary ?? {
        wage_disbursed: "0.00",
        advance_disbursed: "0.00",
        total_disbursed: "0.00",
        reversed_total: "0.00",
    };
    const items = data?.results ?? [];
    const activeFilterCount =
        (typeFilter ? 1 : 0) + (methodFilter ? 1 : 0) + (statusFilter ? 1 : 0);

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
                    paddingBottom: spacing.bottomNavClearance,
                }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={paymentsQuery.isRefetching}
                        onRefresh={() => void paymentsQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Payments & Advances"
                    subtitle="Wage payouts, partial settlements & receipts"
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "cash-outline",
                            accessibilityLabel: "Manage advances",
                            onPress: () => router.push("/advances"),
                        },
                        {
                            icon: "add-circle-outline",
                            accessibilityLabel: "Make new payment",
                            onPress: () => router.push("/payments/make"),
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText="PAYMENT LEDGER"
                    title="Total Disbursed"
                    heroValue={formatCurrency(summary.total_disbursed, currency)}
                    subtitle={`${data?.count ?? items.length} recorded transaction(s)`}
                    metrics={[
                        {
                            label: "Wages Paid",
                            value: formatCurrency(summary.wage_disbursed, currency),
                        },
                        {
                            label: "Advances",
                            value: formatCurrency(summary.advance_disbursed, currency),
                        },
                        {
                            label: "Reversed",
                            value: formatCurrency(summary.reversed_total, currency),
                        },
                    ]}
                />

                {/* Quick Navigation Actions */}
                <View className="mt-4 flex-row gap-2.5">
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push("/payments/make")}
                        className="flex-1 items-center gap-1.5 px-2 py-3"
                        style={[
                            shadows.card,
                            {
                                borderRadius: borderRadius.lg,
                                backgroundColor: colors.primary,
                            },
                        ]}
                    >
                        <Ionicons name="send-outline" size={iconSizes.md} color="#FFFFFF" />
                        <Text style={[typography.micro, { color: "#FFFFFF" }]}>Make Payment</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push("/advances")}
                        className="flex-1 items-center gap-1.5 px-2 py-3"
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
                        <Ionicons name="cash-outline" size={iconSizes.md} color={colors.primary} />
                        <Text style={[typography.micro, { color: colors.textMain }]}>Advances</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push("/wages/outstanding")}
                        className="flex-1 items-center gap-1.5 px-2 py-3"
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
                        <Ionicons
                            name="receipt-outline"
                            size={iconSizes.md}
                            color={colors.primary}
                        />
                        <Text style={[typography.micro, { color: colors.textMain }]}>
                            Outstanding
                        </Text>
                    </TouchableOpacity>
                </View>

                {bannerMessage ? (
                    <View
                        className="mt-3 flex-row items-center justify-between gap-2 px-3.5 py-2.5"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor: colors.successSoft,
                        }}
                    >
                        <Text
                            className="flex-1"
                            style={[typography.caption, { color: colors.success }]}
                        >
                            {bannerMessage}
                        </Text>
                        <Pressable onPress={() => setBannerMessage(null)}>
                            <Ionicons name="close" size={iconSizes.sm} color={colors.success} />
                        </Pressable>
                    </View>
                ) : null}

                {/* Search + Filter Toggle */}
                <View className="mt-4 flex-row items-center gap-2">
                    <View className="flex-1">
                        <SearchBar
                            value={searchInput}
                            onChangeText={setSearchInput}
                            placeholder="Search employee, receipt #, or ref..."
                        />
                    </View>
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => setShowFilters((v) => !v)}
                        className="items-center justify-center"
                        style={{
                            width: 46,
                            height: 46,
                            borderRadius: borderRadius.lg,
                            backgroundColor:
                                showFilters || activeFilterCount > 0
                                    ? colors.primary
                                    : colors.primarySoft,
                        }}
                        accessibilityLabel="Toggle payment filters"
                    >
                        <Ionicons
                            name="options-outline"
                            size={iconSizes.md}
                            color={
                                showFilters || activeFilterCount > 0 ? "#FFFFFF" : colors.primary
                            }
                        />
                    </TouchableOpacity>
                </View>

                {showFilters ? (
                    <View
                        className="mt-3 gap-3 p-3.5"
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
                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                PAYMENT TYPE
                            </Text>
                            {activeFilterCount > 0 ? (
                                <Pressable
                                    onPress={() => {
                                        setTypeFilter("");
                                        setMethodFilter("");
                                        setStatusFilter("");
                                    }}
                                >
                                    <Text style={[typography.micro, { color: colors.primary }]}>
                                        Reset All
                                    </Text>
                                </Pressable>
                            ) : null}
                        </View>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View className="flex-row gap-2">
                                {TYPE_FILTERS.map((opt) => {
                                    const active = typeFilter === opt.value;
                                    return (
                                        <Pressable
                                            key={opt.label}
                                            onPress={() => setTypeFilter(opt.value)}
                                            className="px-3 py-1.5"
                                            style={{
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: active
                                                    ? colors.primary
                                                    : colors.surfaceMuted,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: active ? "#FFFFFF" : colors.textMain },
                                                ]}
                                            >
                                                {opt.label}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </ScrollView>

                        <Text style={[typography.micro, { color: colors.textSecondary }]}>
                            METHOD & STATUS
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View className="flex-row gap-2">
                                {METHOD_FILTERS.map((opt) => {
                                    const active = methodFilter === opt.value;
                                    return (
                                        <Pressable
                                            key={opt.label}
                                            onPress={() => setMethodFilter(opt.value)}
                                            className="px-3 py-1.5"
                                            style={{
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: active
                                                    ? colors.primaryDark
                                                    : colors.surfaceMuted,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: active ? "#FFFFFF" : colors.textMain },
                                                ]}
                                            >
                                                {opt.label}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </ScrollView>

                        <View className="flex-row flex-wrap gap-2">
                            {STATUS_FILTERS.map((opt) => {
                                const active = statusFilter === opt.value;
                                return (
                                    <Pressable
                                        key={opt.label}
                                        onPress={() => setStatusFilter(opt.value)}
                                        className="px-3 py-1.5"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: active
                                                ? colors.primarySoft
                                                : colors.surfaceMuted,
                                            borderWidth: 1,
                                            borderColor: active
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.micro,
                                                {
                                                    color: active
                                                        ? colors.primary
                                                        : colors.textSecondary,
                                                },
                                            ]}
                                        >
                                            {opt.label}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                ) : null}

                {/* Payment History List */}
                <View className="mt-5 flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Payment History
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Tap card for receipt
                    </Text>
                </View>

                <View className="mt-3 gap-3">
                    {paymentsQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : paymentsQuery.isError ? (
                        <ErrorState
                            title="Unable to load payments"
                            message={
                                paymentsQuery.error instanceof ApiClientError
                                    ? paymentsQuery.error.message
                                    : "Please check your connection."
                            }
                            onRetry={() => void paymentsQuery.refetch()}
                        />
                    ) : items.length === 0 ? (
                        <EmptyState
                            icon="card-outline"
                            title="No payments found"
                            message="Record a wage, salary, bonus, or advance payment to generate immutable receipts."
                            actionLabel="Make Payment"
                            onActionPress={() => router.push("/payments/make")}
                        />
                    ) : (
                        items.map((tx) => {
                            const canReverse =
                                tx.status === "COMPLETED" && tx.payment_type !== "PAYMENT_REVERSAL";
                            const allocLabel =
                                tx.allocations.length > 0
                                    ? `Allocated across ${tx.allocations.length} wage entr${
                                          tx.allocations.length === 1 ? "y" : "ies"
                                      }`
                                    : undefined;
                            return (
                                <PaymentCard
                                    key={tx.id}
                                    title={`${PAYMENT_TYPE_LABELS[tx.payment_type]} · ${tx.receipt_number}`}
                                    employeeName={`${tx.employee_name} (${tx.employee_code})`}
                                    dateLabel={formatReadableDate(tx.payment_date)}
                                    methodLabel={PAYMENT_METHOD_LABELS[tx.payment_method]}
                                    {...(tx.reference_number
                                        ? { referenceLabel: tx.reference_number }
                                        : {})}
                                    {...(allocLabel ? { allocationSummary: allocLabel } : {})}
                                    amountLabel={formatCurrency(tx.amount, currency)}
                                    status={tx.status === "REVERSED" ? "reversed" : "posted"}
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
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="payments"
                onSelect={(key) => navigateToPreviewTab(key)}
            />

            {/* Reverse Payment Modal */}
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
                                ? `${reverseTarget.receipt_number} · ${reverseTarget.employee_name} (${formatCurrency(reverseTarget.amount, currency)}). Completed payments are never deleted; an audit reversal entry will restore allocated wage balances.`
                                : ""}
                        </Text>

                        <FormInput
                            label="Reversal Reason *"
                            value={reverseReason}
                            onChangeText={setReverseReason}
                            placeholder="e.g. Incorrect amount entered or duplicate payout"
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
