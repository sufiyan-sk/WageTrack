import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Modal, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    DatePickerField,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
    SummaryCard,
    WageCard,
} from "@/components";
import { getTodayIsoDate } from "@/components/DatePickerModal";
import { WAGE_TYPE_META, type WageLedgerEntryItem } from "@/features/wages/types";
import { formatCurrency, wagesApi } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

function formatEntryRateDetail(entry: WageLedgerEntryItem, currency: string): string {
    const base = `${entry.quantity} × ${formatCurrency(entry.rate, currency)}`;
    const adjNum = Number(entry.adjustments);
    if (adjNum !== 0) {
        return `${base} · Gross ${formatCurrency(entry.gross_amount, currency)} · Adj ${formatCurrency(entry.adjustments, currency)}`;
    }
    return base;
}

export default function EmployeeWageProfileScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const employeeId = typeof params.id === "string" ? params.id : "";
    const queryClient = useQueryClient();

    const [adjModalKind, setAdjModalKind] = useState<null | "BONUS" | "DEDUCTION">(null);
    const [adjDate, setAdjDate] = useState(getTodayIsoDate());
    const [adjAmount, setAdjAmount] = useState("");
    const [adjDescription, setAdjDescription] = useState("");
    const [adjError, setAdjError] = useState<string | null>(null);
    const [bannerMsg, setBannerMsg] = useState<string | null>(null);

    const wageQuery = useQuery({
        queryKey: ["employee-wages", employeeId],
        queryFn: () => wagesApi.getEmployeeWages(employeeId, { page_size: 50 }),
        enabled: Boolean(employeeId),
    });

    const compQuery = useQuery({
        queryKey: ["employee-compensation", employeeId],
        queryFn: () => wagesApi.getEmployeeCompensation(employeeId),
        enabled: Boolean(employeeId),
    });

    const adjustmentMutation = useMutation({
        mutationFn: async () => {
            const num = Number(adjAmount);
            if (!adjAmount.trim() || Number.isNaN(num) || num <= 0) {
                throw new Error("Enter a valid positive amount.");
            }
            if (!adjDescription.trim()) {
                throw new Error("Description is required.");
            }
            const payload = {
                employee_id: employeeId,
                earning_date: adjDate,
                amount: num.toFixed(2),
                description: adjDescription.trim(),
            };
            return adjModalKind === "BONUS"
                ? wagesApi.addBonus(payload)
                : wagesApi.addDeduction(payload);
        },
        onSuccess: async (_, __) => {
            const label = adjModalKind === "BONUS" ? "Bonus" : "Deduction";
            setAdjModalKind(null);
            setAdjAmount("");
            setAdjDescription("");
            setAdjError(null);
            setBannerMsg(`${label} recorded in wage ledger.`);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["employee-wages", employeeId] }),
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
            ]);
        },
        onError: (err) => {
            setAdjError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not save entry.",
            );
        },
    });

    const data = wageQuery.data;
    const currency = data?.currency_code ?? "INR";
    const emp = data?.employee;
    const currentComp = compQuery.data?.current_profile ?? data?.current_compensation ?? null;
    const compHistory = compQuery.data?.history ?? [];
    const summary = data?.summary;
    const entries = data?.results ?? [];

    const rateLabel = currentComp
        ? `${formatCurrency(currentComp.rate, currency)} / ${
              currentComp.compensation_type === "DAILY"
                  ? "day"
                  : currentComp.compensation_type === "HOURLY"
                    ? "hr"
                    : "mo"
          }`
        : "Not Set";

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
                        refreshing={wageQuery.isRefetching || compQuery.isRefetching}
                        onRefresh={() => {
                            void wageQuery.refetch();
                            void compQuery.refetch();
                        }}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Employee Wage Profile"
                    subtitle={
                        emp ? `${emp.full_name} (${emp.employee_code})` : "Earnings & rate history"
                    }
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "card-outline",
                            accessibilityLabel: "Employee payment summary",
                            onPress: () =>
                                router.push({
                                    pathname: "/employees/[id]/payments",
                                    params: { id: employeeId },
                                }),
                        },
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Configure compensation",
                            onPress: () =>
                                router.push({
                                    pathname: "/compensation/configure",
                                    params: { employeeId },
                                }),
                        },
                    ]}
                />

                {wageQuery.isLoading ? (
                    <LoadingState count={4} />
                ) : wageQuery.error || !data ? (
                    <ErrorState
                        title="Could not load wage profile"
                        message={
                            wageQuery.error instanceof ApiClientError
                                ? wageQuery.error.message
                                : "Check your connection and retry."
                        }
                        onRetry={() => void wageQuery.refetch()}
                    />
                ) : (
                    <>
                        <SummaryCard
                            variant="vibrant"
                            badgeText={
                                emp ? `${emp.branch_name} · ${emp.payment_schedule}` : "WAGES"
                            }
                            title="Outstanding Wage Balance"
                            heroValue={formatCurrency(summary?.outstanding_balance, currency)}
                            subtitle="Earned wages remain separate from disbursement payments"
                            metrics={[
                                {
                                    label: "Net Earned",
                                    value: formatCurrency(summary?.net_earned, currency),
                                },
                                {
                                    label: "Paid",
                                    value: formatCurrency(summary?.paid_total, currency),
                                },
                                {
                                    label: "Active Rate",
                                    value: rateLabel,
                                },
                            ]}
                            actionLabel={
                                currentComp ? "Update Compensation Rate" : "Set Compensation Rate"
                            }
                            onActionPress={() =>
                                router.push({
                                    pathname: "/compensation/configure",
                                    params: { employeeId },
                                })
                            }
                        />

                        {bannerMsg ? (
                            <View
                                className="mt-4 flex-row items-center justify-between p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.successSoft,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: "#1B8A56", fontWeight: "600" },
                                    ]}
                                >
                                    {bannerMsg}
                                </Text>
                                <TouchableOpacity onPress={() => setBannerMsg(null)}>
                                    <Ionicons name="close" size={16} color="#1B8A56" />
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        {/* Active Compensation Structure Card */}
                        <View
                            className="mt-4 gap-2 p-4"
                            style={[
                                shadows.card,
                                {
                                    backgroundColor: colors.surface,
                                    borderRadius: borderRadius.xl,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                },
                            ]}
                        >
                            <View className="flex-row items-center justify-between">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Active Compensation Profile
                                </Text>
                                <View className="flex-row items-center gap-2">
                                    {currentComp?.can_edit_in_place ? (
                                        <TouchableOpacity
                                            onPress={() =>
                                                router.push({
                                                    pathname: "/compensation/configure",
                                                    params: {
                                                        employeeId,
                                                        profileId: currentComp.id,
                                                        mode: "edit",
                                                    },
                                                })
                                            }
                                            className="flex-row items-center gap-1 px-2.5 py-1"
                                            style={{
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: colors.primarySoft,
                                            }}
                                        >
                                            <Ionicons
                                                name="create-outline"
                                                size={14}
                                                color={colors.primaryDark}
                                            />
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.primaryDark },
                                                ]}
                                            >
                                                Edit
                                            </Text>
                                        </TouchableOpacity>
                                    ) : null}
                                    {currentComp ? (
                                        <StatusBadge
                                            label={currentComp.compensation_type}
                                            tone="primary"
                                            size="sm"
                                            showDot={false}
                                        />
                                    ) : null}
                                </View>
                            </View>

                            {currentComp ? (
                                <>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        Effective From:{" "}
                                        <Text style={{ color: colors.textMain, fontWeight: "600" }}>
                                            {currentComp.effective_start_date}
                                        </Text>{" "}
                                        · Schedule:{" "}
                                        <Text style={{ color: colors.textMain, fontWeight: "600" }}>
                                            {currentComp.payment_frequency}
                                        </Text>
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        Overtime:{" "}
                                        <Text style={{ color: colors.textMain, fontWeight: "600" }}>
                                            {currentComp.overtime_policy === "FIXED_HOURLY"
                                                ? `${formatCurrency(currentComp.overtime_hourly_rate, currency)}/hr`
                                                : currentComp.overtime_policy === "MULTIPLIER"
                                                  ? `${currentComp.overtime_multiplier}x base`
                                                  : "Disabled"}
                                        </Text>{" "}
                                        · Half-Day:{" "}
                                        <Text style={{ color: colors.textMain, fontWeight: "600" }}>
                                            {currentComp.half_day_policy === "FIXED_AMOUNT"
                                                ? formatCurrency(
                                                      currentComp.half_day_fixed_amount,
                                                      currency,
                                                  )
                                                : `${currentComp.half_day_ratio}x`}
                                        </Text>
                                    </Text>
                                    {currentComp.compensation_type === "MONTHLY" ? (
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            Working Days: {currentComp.working_day_policy} (
                                            {currentComp.monthly_working_days}d) · Absence Deducted:{" "}
                                            {currentComp.deduct_unpaid_absence ? "Yes" : "No"}
                                        </Text>
                                    ) : null}
                                </>
                            ) : (
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    No active compensation profile configured for today.
                                </Text>
                            )}

                            {compHistory.length > 1 ? (
                                <View
                                    className="mt-2 gap-1.5 pt-2.5"
                                    style={{
                                        borderTopWidth: 1,
                                        borderTopColor: colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        HISTORICAL RATES ({compHistory.length} VERSIONS)
                                    </Text>
                                    {compHistory.map((h) => (
                                        <View
                                            key={h.id}
                                            className="flex-row items-center justify-between"
                                        >
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain, fontWeight: "600" },
                                                ]}
                                            >
                                                {h.compensation_type} ·{" "}
                                                {formatCurrency(h.rate, currency)}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                {h.effective_start_date} →{" "}
                                                {h.effective_end_date ?? "Active"}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            ) : null}
                        </View>

                        {/* Bonus / Deduction Actions */}
                        <View className="mt-4 flex-row gap-3">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Add Bonus"
                                    icon="add-circle-outline"
                                    onPress={() => {
                                        setAdjError(null);
                                        setAdjModalKind("BONUS");
                                    }}
                                />
                            </View>
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Add Deduction"
                                    icon="remove-circle-outline"
                                    onPress={() => {
                                        setAdjError(null);
                                        setAdjModalKind("DEDUCTION");
                                    }}
                                />
                            </View>
                        </View>

                        {/* Employee Wage Ledger */}
                        <Text
                            style={[
                                typography.sectionTitle,
                                { color: colors.textMain, marginTop: 20 },
                            ]}
                        >
                            Employee Wage Ledger ({data.count})
                        </Text>

                        <View className="mt-3 gap-3">
                            {entries.length === 0 ? (
                                <EmptyState
                                    icon="receipt-outline"
                                    title="No wage entries yet"
                                    message="Generate wages from attendance or record a bonus/deduction."
                                />
                            ) : (
                                entries.map((entry) => {
                                    const meta = WAGE_TYPE_META[entry.wage_type];
                                    const isCredit = entry.direction === "CREDIT";
                                    return (
                                        <WageCard
                                            key={entry.id}
                                            title={meta.label}
                                            dateLabel={
                                                entry.period_start && entry.period_end
                                                    ? `${entry.period_start} → ${entry.period_end}`
                                                    : entry.earning_date
                                            }
                                            {...(entry.branch_name
                                                ? { branchName: entry.branch_name }
                                                : {})}
                                            rateDetail={formatEntryRateDetail(entry, currency)}
                                            amountLabel={`${isCredit ? "+" : "-"}${formatCurrency(entry.final_amount, currency)}`}
                                            direction={isCredit ? "credit" : "debit"}
                                            settlementLabel={entry.status}
                                            settlementTone={
                                                entry.status === "ADJUSTED"
                                                    ? "warning"
                                                    : entry.status === "PAID"
                                                      ? "success"
                                                      : meta.tone
                                            }
                                            icon={
                                                isCredit
                                                    ? "add-circle-outline"
                                                    : "remove-circle-outline"
                                            }
                                        />
                                    );
                                })
                            )}
                        </View>
                    </>
                )}
            </ScrollView>

            {/* Bonus / Deduction Modal */}
            <Modal
                visible={adjModalKind !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setAdjModalKind(null)}
            >
                <View
                    className="flex-1 items-center justify-center px-4"
                    style={{ backgroundColor: colors.overlay }}
                >
                    <View
                        style={[
                            shadows.hero,
                            {
                                width: "100%",
                                maxWidth: 380,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                padding: 18,
                                gap: 12,
                            },
                        ]}
                    >
                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                {adjModalKind === "BONUS" ? "Add Wage Bonus" : "Add Wage Deduction"}
                            </Text>
                            <TouchableOpacity onPress={() => setAdjModalKind(null)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <DatePickerField
                            label="Effective Date"
                            value={adjDate}
                            onChange={setAdjDate}
                            modalTitle="Select Entry Date"
                        />

                        <FormInput
                            label="Amount *"
                            value={adjAmount}
                            onChangeText={setAdjAmount}
                            keyboardType="decimal-pad"
                            placeholder="500.00"
                        />

                        <FormInput
                            label="Description *"
                            value={adjDescription}
                            onChangeText={setAdjDescription}
                            placeholder={
                                adjModalKind === "BONUS"
                                    ? "Performance or festival bonus"
                                    : "Uniform / damage deduction"
                            }
                        />

                        {adjError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {adjError}
                            </Text>
                        ) : null}

                        <PrimaryButton
                            label={adjModalKind === "BONUS" ? "Post Bonus" : "Post Deduction"}
                            loading={adjustmentMutation.isPending}
                            onPress={() => {
                                setAdjError(null);
                                adjustmentMutation.mutate();
                            }}
                        />
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
