import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
    Modal,
    RefreshControl,
    ScrollView,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    BranchSelector,
    DatePickerField,
    DatePickerModal,
    EmployeeAvatar,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SearchBar,
    StatusBadge,
    SummaryCard,
    WageCard,
    usePortal,
} from "@/components";
import { formatReadableDate, getTodayIsoDate } from "@/components/DatePickerModal";
import { companyApi } from "@/features/company/companyApi";
import { WAGE_TYPE_META, type WageType } from "@/features/wages/types";
import { formatCurrency, wagesApi } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

type WageHubTab = "daily" | "ledger" | "outstanding";

const WAGE_TYPE_FILTERS: { key: "" | WageType; label: string }[] = [
    { key: "", label: "All Types" },
    { key: "DAILY_WAGE", label: "Daily" },
    { key: "HOURLY_WAGE", label: "Hourly" },
    { key: "MONTHLY_SALARY", label: "Monthly" },
    { key: "OVERTIME", label: "Overtime" },
    { key: "BONUS", label: "Bonus" },
    { key: "DEDUCTION", label: "Deduction" },
    { key: "ATTENDANCE_ADJUSTMENT", label: "Adjustment" },
];

function shiftIsoDate(isoDate: string, deltaDays: number): string {
    const parts = isoDate.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1);
    dt.setDate(dt.getDate() + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export default function WagesHubScreen() {
    const portal = usePortal();
    const queryClient = useQueryClient();

    const [activeTab, setActiveTab] = useState<WageHubTab>("daily");
    const [selectedDate, setSelectedDate] = useState(getTodayIsoDate());
    const [datePickerOpen, setDatePickerOpen] = useState(false);
    const [selectedBranchId, setSelectedBranchId] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [filtersVisible, setFiltersVisible] = useState(false);
    const [wageTypeFilter, setWageTypeFilter] = useState<"" | WageType>("");

    const [generateModalOpen, setGenerateModalOpen] = useState(false);
    const [genDateFrom, setGenDateFrom] = useState(getTodayIsoDate());
    const [genDateTo, setGenDateTo] = useState(getTodayIsoDate());
    const [genMonth, setGenMonth] = useState(getTodayIsoDate().slice(0, 7));
    const [genMonthlyMode, setGenMonthlyMode] = useState(false);
    const [feedbackMsg, setFeedbackMsg] = useState<{
        tone: "success" | "error";
        text: string;
    } | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const outstandingQuery = useQuery({
        queryKey: ["wages", "outstanding", { branchId: selectedBranchId, search: debouncedSearch }],
        queryFn: () =>
            wagesApi.getOutstandingWages({
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
            }),
    });

    const dailyWagesQuery = useQuery({
        queryKey: ["wages", "daily", { date: selectedDate, branchId: selectedBranchId }],
        queryFn: () =>
            wagesApi.listWages({
                date_from: selectedDate,
                date_to: selectedDate,
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                page_size: 100,
            }),
    });

    const ledgerQuery = useQuery({
        queryKey: [
            "wages",
            "ledger",
            {
                branchId: selectedBranchId,
                wageType: wageTypeFilter,
                search: debouncedSearch,
            },
        ],
        queryFn: () =>
            wagesApi.listWages({
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(wageTypeFilter ? { wage_type: wageTypeFilter } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
                page_size: 50,
            }),
        enabled: activeTab === "ledger",
    });

    const quickGenerateDailyMutation = useMutation({
        mutationFn: () =>
            wagesApi.generateWages({
                attendance_date: selectedDate,
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
            }),
        onSuccess: async (res) => {
            setFeedbackMsg({
                tone: "success",
                text: `Generated ${res.generated_count} entry(s) · Skipped ${res.skipped_duplicate_count} existing.`,
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-wages"] }),
            ]);
        },
        onError: (err) => {
            setFeedbackMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not generate wages.",
            });
        },
    });

    const rangeGenerateMutation = useMutation({
        mutationFn: () =>
            wagesApi.generateWages(
                genMonthlyMode
                    ? {
                          month: genMonth.trim(),
                          ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                      }
                    : {
                          date_from: genDateFrom,
                          date_to: genDateTo,
                          ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                      },
            ),
        onSuccess: async (res) => {
            setGenerateModalOpen(false);
            setFeedbackMsg({
                tone: "success",
                text: `Generated ${res.generated_count} wage entry(s) · Skipped ${res.skipped_duplicate_count} duplicate(s).`,
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["wages"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-wages"] }),
            ]);
        },
        onError: (err) => {
            setFeedbackMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Wage generation failed.",
            });
        },
    });

    const branches = branchesQuery.data?.results ?? [];
    const currency = outstandingQuery.data?.currency_code ?? "INR";
    const companyTotals = outstandingQuery.data?.summary ?? {
        total_earned: "0.00",
        total_paid: "0.00",
        total_outstanding: "0.00",
        employees_count: 0,
    };

    const dailyEntries = dailyWagesQuery.data?.results ?? [];
    const dailySummary = dailyWagesQuery.data?.summary;
    const ledgerEntries = ledgerQuery.data?.results ?? [];
    const outstandingRows = outstandingQuery.data?.results ?? [];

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
                onScrollBeginDrag={() => portal?.dismissAll()}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={
                            outstandingQuery.isRefetching ||
                            dailyWagesQuery.isRefetching ||
                            ledgerQuery.isRefetching
                        }
                        onRefresh={() => {
                            void outstandingQuery.refetch();
                            void dailyWagesQuery.refetch();
                            if (activeTab === "ledger") void ledgerQuery.refetch();
                        }}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Wages & Compensation"
                    subtitle="Accrued earnings & compensation rules"
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Compensation configuration",
                            onPress: () => router.push("/compensation"),
                        },
                        {
                            icon: "calculator-outline",
                            accessibilityLabel: "Generate wages",
                            onPress: () => setGenerateModalOpen(true),
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText="WAGE LEDGER ENGINE"
                    title="Total Outstanding Payable"
                    heroValue={formatCurrency(companyTotals.total_outstanding, currency)}
                    subtitle="Payments stay separate; earned ledger entries are preserved"
                    metrics={[
                        {
                            label: "Net Earned",
                            value: formatCurrency(companyTotals.total_earned, currency),
                        },
                        {
                            label: "Paid",
                            value: formatCurrency(companyTotals.total_paid, currency),
                        },
                        {
                            label: "Staff",
                            value: `${companyTotals.employees_count}`,
                        },
                    ]}
                    actionLabel="View Outstanding Breakdown"
                    onActionPress={() => router.push("/wages/outstanding")}
                />

                {/* Segmented Hub Tabs */}
                <View
                    className="mt-4 flex-row p-1"
                    style={{
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: borderRadius.md,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                    }}
                >
                    {(
                        [
                            { key: "daily" as const, label: "Daily Summary" },
                            { key: "ledger" as const, label: "Wage Ledger" },
                            { key: "outstanding" as const, label: "Outstanding" },
                        ] as const
                    ).map((tab) => {
                        const active = activeTab === tab.key;
                        return (
                            <TouchableOpacity
                                key={tab.key}
                                onPress={() => setActiveTab(tab.key)}
                                activeOpacity={0.8}
                                className="flex-1 items-center py-2.5"
                                style={{
                                    borderRadius: borderRadius.sm,
                                    backgroundColor: active ? colors.surface : "transparent",
                                    ...(active ? shadows.card : undefined),
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color: active
                                                ? colors.primaryDark
                                                : colors.textSecondary,
                                            fontWeight: active ? "700" : "500",
                                        },
                                    ]}
                                >
                                    {tab.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {feedbackMsg ? (
                    <View
                        className="mt-3 flex-row items-center justify-between p-3"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor:
                                feedbackMsg.tone === "success"
                                    ? colors.successSoft
                                    : colors.dangerSoft,
                        }}
                    >
                        <Text
                            className="flex-1 pr-2"
                            style={[
                                typography.caption,
                                {
                                    color:
                                        feedbackMsg.tone === "success" ? "#1B8A56" : colors.danger,
                                    fontWeight: "600",
                                },
                            ]}
                        >
                            {feedbackMsg.text}
                        </Text>
                        <TouchableOpacity onPress={() => setFeedbackMsg(null)}>
                            <Ionicons
                                name="close"
                                size={16}
                                color={feedbackMsg.tone === "success" ? "#1B8A56" : colors.danger}
                            />
                        </TouchableOpacity>
                    </View>
                ) : null}

                {activeTab === "daily" ? (
                    <View className="mt-4 gap-3.5">
                        {/* Date & Branch Bar */}
                        <View className="flex-row items-center gap-2">
                            <View
                                className="flex-1 flex-row items-center justify-between px-1.5 py-1.5"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.md,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <TouchableOpacity
                                    onPress={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
                                    style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-back"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setDatePickerOpen(true)}
                                    className="flex-row items-center gap-1.5 px-2 py-1"
                                >
                                    <Ionicons
                                        name="calendar-outline"
                                        size={14}
                                        color={colors.primary}
                                    />
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textMain, fontWeight: "700" },
                                        ]}
                                    >
                                        {formatReadableDate(selectedDate)}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    onPress={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                                    style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: borderRadius.sm,
                                        backgroundColor: colors.surfaceMuted,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons
                                        name="chevron-forward"
                                        size={iconSizes.sm}
                                        color={colors.textMain}
                                    />
                                </TouchableOpacity>
                            </View>

                            <BranchSelector
                                branches={branches}
                                selectedBranchId={selectedBranchId}
                                onSelect={setSelectedBranchId}
                                includeAllOption
                                compactDisplayLabel={
                                    selectedBranchId
                                        ? (branches.find((b) => b.id === selectedBranchId)?.name ??
                                          "Branch")
                                        : "Branch"
                                }
                                variant="compact"
                                menuAlign="right"
                                menuMinWidth={224}
                            />
                        </View>

                        {/* Daily Totals Strip */}
                        <View className="flex-row gap-2">
                            <View
                                className="flex-1 p-3"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.md,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    DAILY EARNED
                                </Text>
                                <Text
                                    className="mt-1"
                                    style={[typography.cardTitle, { color: colors.primaryDark }]}
                                >
                                    {formatCurrency(dailySummary?.net_earned, currency)}
                                </Text>
                            </View>
                            <View
                                className="flex-1 p-3"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.md,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    OVERTIME
                                </Text>
                                <Text
                                    className="mt-1"
                                    style={[typography.cardTitle, { color: "#A87414" }]}
                                >
                                    {formatCurrency(dailySummary?.overtime_total, currency)}
                                </Text>
                            </View>
                        </View>

                        <PrimaryButton
                            label={`Generate Wages for ${formatReadableDate(selectedDate, true)}`}
                            icon="flash-outline"
                            loading={quickGenerateDailyMutation.isPending}
                            onPress={() => quickGenerateDailyMutation.mutate()}
                        />

                        {dailyWagesQuery.isLoading ? (
                            <LoadingState count={3} />
                        ) : dailyWagesQuery.error ? (
                            <ErrorState
                                message="Could not load daily wages."
                                onRetry={() => void dailyWagesQuery.refetch()}
                            />
                        ) : dailyEntries.length === 0 ? (
                            <EmptyState
                                icon="wallet-outline"
                                title="No wages generated for this date"
                                message="Mark employee attendance first, then tap Generate Wages above."
                            />
                        ) : (
                            dailyEntries.map((entry) => {
                                const meta = WAGE_TYPE_META[entry.wage_type];
                                const isCredit = entry.direction === "CREDIT";
                                return (
                                    <WageCard
                                        key={entry.id}
                                        title={`${entry.employee_name} · ${meta.label}`}
                                        dateLabel={entry.earning_date}
                                        {...(entry.branch_name
                                            ? { branchName: entry.branch_name }
                                            : {})}
                                        rateDetail={`${entry.quantity} × ${formatCurrency(entry.rate, currency)}`}
                                        amountLabel={`${isCredit ? "+" : "-"}${formatCurrency(entry.final_amount, currency)}`}
                                        direction={isCredit ? "credit" : "debit"}
                                        settlementLabel={entry.status}
                                        settlementTone={meta.tone}
                                        onPress={() =>
                                            router.push({
                                                pathname: "/employees/[id]/wages",
                                                params: { id: entry.employee_id },
                                            })
                                        }
                                    />
                                );
                            })
                        )}
                    </View>
                ) : activeTab === "ledger" ? (
                    <View className="mt-4 gap-3">
                        <SearchBar
                            value={searchInput}
                            onChangeText={setSearchInput}
                            placeholder="Search employee or note..."
                            filterActive={filtersVisible}
                            onFilterPress={() => setFiltersVisible((prev) => !prev)}
                        />

                        {filtersVisible ? (
                            <View
                                className="gap-2 p-3.5"
                                style={[
                                    shadows.card,
                                    {
                                        backgroundColor: colors.surface,
                                        borderRadius: borderRadius.lg,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    },
                                ]}
                            >
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    WAGE TYPE FILTER
                                </Text>
                                <View className="flex-row flex-wrap gap-2">
                                    {WAGE_TYPE_FILTERS.map((f) => {
                                        const active = wageTypeFilter === f.key;
                                        return (
                                            <TouchableOpacity
                                                key={f.key || "all"}
                                                onPress={() => setWageTypeFilter(f.key)}
                                                style={{
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 6,
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: active
                                                        ? colors.primaryDark
                                                        : colors.surfaceMuted,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: active
                                                                ? colors.textOnPrimary
                                                                : colors.textSecondary,
                                                            fontWeight: active ? "700" : "500",
                                                        },
                                                    ]}
                                                >
                                                    {f.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>
                        ) : null}

                        {ledgerQuery.isLoading ? (
                            <LoadingState count={4} />
                        ) : ledgerQuery.error ? (
                            <ErrorState
                                message="Could not load wage ledger."
                                onRetry={() => void ledgerQuery.refetch()}
                            />
                        ) : ledgerEntries.length === 0 ? (
                            <EmptyState
                                icon="receipt-outline"
                                title="No ledger entries match"
                                message="Generate daily/monthly wages or clear filters."
                            />
                        ) : (
                            ledgerEntries.map((entry) => {
                                const meta = WAGE_TYPE_META[entry.wage_type];
                                const isCredit = entry.direction === "CREDIT";
                                return (
                                    <WageCard
                                        key={entry.id}
                                        title={`${entry.employee_name} · ${meta.label}`}
                                        dateLabel={entry.earning_date}
                                        {...(entry.branch_name
                                            ? { branchName: entry.branch_name }
                                            : {})}
                                        rateDetail={`${entry.quantity} × ${formatCurrency(entry.rate, currency)} · Gross ${formatCurrency(entry.gross_amount, currency)}`}
                                        amountLabel={`${isCredit ? "+" : "-"}${formatCurrency(entry.final_amount, currency)}`}
                                        direction={isCredit ? "credit" : "debit"}
                                        settlementLabel={entry.status}
                                        settlementTone={meta.tone}
                                        onPress={() =>
                                            router.push({
                                                pathname: "/employees/[id]/wages",
                                                params: { id: entry.employee_id },
                                            })
                                        }
                                    />
                                );
                            })
                        )}
                    </View>
                ) : (
                    <View className="mt-4 gap-3">
                        {outstandingQuery.isLoading ? (
                            <LoadingState count={3} />
                        ) : outstandingQuery.error ? (
                            <ErrorState
                                message="Could not load outstanding balances."
                                onRetry={() => void outstandingQuery.refetch()}
                            />
                        ) : outstandingRows.length === 0 ? (
                            <EmptyState
                                icon="wallet-outline"
                                title="No outstanding wage balances"
                                message="Configure employee rates and generate wages first."
                                actionLabel="Configure Compensation"
                                onActionPress={() => router.push("/compensation/configure")}
                            />
                        ) : (
                            outstandingRows.map((item) => (
                                <TouchableOpacity
                                    key={item.employee_id}
                                    onPress={() =>
                                        router.push({
                                            pathname: "/employees/[id]/wages",
                                            params: { id: item.employee_id },
                                        })
                                    }
                                    activeOpacity={0.82}
                                    className="gap-2 p-4"
                                    style={[
                                        shadows.card,
                                        {
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.lg,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                        },
                                    ]}
                                >
                                    <View className="flex-row items-center justify-between gap-2">
                                        <View className="flex-1 flex-row items-center gap-3">
                                            <EmployeeAvatar name={item.full_name} size="md" />
                                            <View className="flex-1">
                                                <Text
                                                    numberOfLines={1}
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {item.full_name}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {item.employee_code} · {item.branch_name}
                                                </Text>
                                            </View>
                                        </View>
                                        <View className="items-end">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.primaryDark },
                                                ]}
                                            >
                                                {formatCurrency(item.outstanding_amount, currency)}
                                            </Text>
                                            <StatusBadge
                                                label={`Earned ${formatCurrency(item.net_earned, currency)}`}
                                                tone="primary"
                                                size="sm"
                                                showDot={false}
                                            />
                                        </View>
                                    </View>
                                </TouchableOpacity>
                            ))
                        )}
                    </View>
                )}
            </ScrollView>

            <DatePickerModal
                visible={datePickerOpen}
                value={selectedDate}
                title="Select Wage Date"
                onSelect={(iso) => setSelectedDate(iso)}
                onClose={() => setDatePickerOpen(false)}
            />

            {/* Generate Range / Monthly Salary Modal */}
            <Modal
                visible={generateModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setGenerateModalOpen(false)}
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
                                Generate Wages
                            </Text>
                            <TouchableOpacity onPress={() => setGenerateModalOpen(false)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.body, { color: colors.textMain }]}>
                                Monthly Salary Period Mode
                            </Text>
                            <Switch
                                value={genMonthlyMode}
                                onValueChange={setGenMonthlyMode}
                                trackColor={{
                                    false: colors.borderDefault,
                                    true: colors.primaryLight,
                                }}
                                thumbColor={genMonthlyMode ? colors.primary : colors.surface}
                            />
                        </View>

                        {genMonthlyMode ? (
                            <FormInput
                                label="Salary Month (YYYY-MM)"
                                value={genMonth}
                                onChangeText={setGenMonth}
                                autoCapitalize="none"
                                placeholder="2026-12"
                            />
                        ) : (
                            <>
                                <DatePickerField
                                    label="From Date"
                                    value={genDateFrom}
                                    onChange={setGenDateFrom}
                                />
                                <DatePickerField
                                    label="To Date"
                                    value={genDateTo}
                                    onChange={setGenDateTo}
                                />
                            </>
                        )}

                        <PrimaryButton
                            label="Run Wage Generation"
                            icon="flash-outline"
                            loading={rangeGenerateMutation.isPending}
                            onPress={() => rangeGenerateMutation.mutate()}
                        />
                    </View>
                </View>
            </Modal>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="wages"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
