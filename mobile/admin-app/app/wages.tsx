import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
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
    BranchSelector,
    ConfirmationDialog,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SearchBar,
    SecondaryButton,
    StatusBadge,
    SummaryCard,
    usePortal,
} from "@/components";
import { getTodayIsoDate } from "@/components/DatePickerModal";
import { companyApi } from "@/features/company/companyApi";
import { financialApi } from "@/features/financial/financialApi";
import type { PayrollPreviewResponse, SalaryOverviewEmployeeRow } from "@/features/financial/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, iconSizes, shadows, spacing, typography, useTheme } from "@/theme";

function shiftMonth(ym: string, deltaMonths: number): string {
    const parts = ym.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1 + deltaMonths, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(ym: string): string {
    const parts = ym.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, 1);
    return dt.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function payrollStatusMeta(status: SalaryOverviewEmployeeRow["payroll_status"]): {
    label: string;
    tone: "neutral" | "warning" | "primary" | "success";
} {
    switch (status) {
        case "PAID":
            return { label: "Paid", tone: "success" };
        case "PARTIALLY_PAID":
            return { label: "Partial Pay", tone: "warning" };
        case "FINALIZED":
            return { label: "Finalized", tone: "primary" };
        case "DRAFT":
            return { label: "Draft", tone: "neutral" };
        default:
            return { label: "Live Preview", tone: "neutral" };
    }
}

export default function WagesOverviewScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{ month?: string }>();
    const portal = usePortal();
    const queryClient = useQueryClient();

    const [selectedMonth, setSelectedMonth] = useState(
        typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
            ? params.month
            : getTodayIsoDate().slice(0, 7),
    );
    const [selectedBranchId, setSelectedBranchId] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [bannerMsg, setBannerMsg] = useState<string | null>(null);

    useEffect(() => {
        if (typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)) {
            setSelectedMonth(params.month);
        }
    }, [params.month]);

    // Review & Finalize Bottom Sheet state
    const [reviewTarget, setReviewTarget] = useState<SalaryOverviewEmployeeRow | null>(null);
    const [previewData, setPreviewData] = useState<PayrollPreviewResponse | null>(null);
    const [customRecoveryInput, setCustomRecoveryInput] = useState("");
    const [otherDeductionsInput, setOtherDeductionsInput] = useState("0");
    const [finalizeNotes, setFinalizeNotes] = useState("");
    const [reviewError, setReviewError] = useState<string | null>(null);
    const [confirmFinalizeVisible, setConfirmFinalizeVisible] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const summaryQuery = useQuery({
        queryKey: [
            "financial",
            "salary-summary",
            { month: selectedMonth, branchId: selectedBranchId, search: debouncedSearch },
        ],
        queryFn: () =>
            financialApi.getSalarySummary({
                month: selectedMonth,
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
            }),
    });

    const previewMutation = useMutation({
        mutationFn: (row: SalaryOverviewEmployeeRow) =>
            financialApi.previewPayroll({
                employee_id: row.employee_id,
                month: selectedMonth,
            }),
        onSuccess: (res) => {
            setPreviewData(res);
            setCustomRecoveryInput(res.review.proposed_recovery_amount);
            setOtherDeductionsInput(res.payroll.other_deductions);
            setFinalizeNotes(res.payroll.notes || "");
            setReviewError(null);
        },
        onError: (err) => {
            setReviewError(
                err instanceof ApiClientError ? err.message : "Could not load payroll preview.",
            );
        },
    });

    const finalizeMutation = useMutation({
        mutationFn: async () => {
            if (!previewData) throw new Error("Preview not ready.");
            const recNum = Number(customRecoveryInput || "0");
            const dedNum = Number(otherDeductionsInput || "0");
            if (Number.isNaN(recNum) || recNum < 0) {
                throw new Error("Advance recovery must be 0 or greater.");
            }
            if (Number.isNaN(dedNum) || dedNum < 0) {
                throw new Error("Other deductions must be 0 or greater.");
            }
            return financialApi.finalizePayroll(previewData.payroll.id, {
                advance_recovery_amount: recNum.toFixed(2),
                other_deductions: dedNum.toFixed(2),
                notes: finalizeNotes.trim(),
            });
        },
        onSuccess: async (res) => {
            setReviewTarget(null);
            setPreviewData(null);
            setReviewError(null);
            setBannerMsg(
                `Payroll finalized for ${res.payroll.employee_name} (${res.payroll.period_label}).`,
            );
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["financial"] }),
                queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
            ]);
        },
        onError: (err) => {
            setReviewError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not finalize payroll.",
            );
        },
    });

    const branches = branchesQuery.data?.results ?? [];
    const data = summaryQuery.data;
    const currency = data?.currency_code ?? "INR";
    const summary = data?.summary ?? {
        total_earned_wages: "0.00",
        total_bonuses: "0.00",
        outstanding_advances: "0.00",
        amount_recovered: "0.00",
        salary_paid: "0.00",
        remaining_payable: "0.00",
    };
    const employees = data?.employees ?? [];

    function openPayrollReview(row: SalaryOverviewEmployeeRow) {
        setReviewTarget(row);
        setPreviewData(null);
        setReviewError(null);
        previewMutation.mutate(row);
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
                    paddingBottom: spacing.bottomNavClearance,
                }}
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => portal?.dismissAll()}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={summaryQuery.isRefetching}
                        onRefresh={() => void summaryQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Salary Overview"
                    subtitle={`${formatMonthLabel(selectedMonth)} · Employee earnings & payable`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Pay rates setup",
                            onPress: () => router.push("/compensation"),
                        },
                    ]}
                />

                {/* Purple Hero Summary */}
                <SummaryCard
                    variant="vibrant"
                    badgeText={formatMonthLabel(selectedMonth).toUpperCase()}
                    title="Remaining Salary Payable"
                    heroValue={formatCurrency(summary.remaining_payable, currency)}
                    subtitle="Earned wages + bonuses − advance recovery − salary paid"
                    metrics={[
                        {
                            label: "Earned Wages",
                            value: formatCurrency(summary.total_earned_wages, currency),
                        },
                        {
                            label: "Bonuses",
                            value: formatCurrency(summary.total_bonuses, currency),
                        },
                        {
                            label: "Salary Paid",
                            value: formatCurrency(summary.salary_paid, currency),
                        },
                    ]}
                />

                {/* Advances & Recovery Strip */}
                <View className="mt-3 flex-row gap-2.5">
                    <View
                        className="flex-1 p-3.5"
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
                        <Text style={[typography.micro, { color: colors.textSecondary }]}>
                            OUTSTANDING ADVANCES
                        </Text>
                        <Text
                            className="mt-1"
                            style={[
                                typography.cardTitle,
                                { color: colors.warning, fontVariant: ["tabular-nums"] },
                            ]}
                        >
                            {formatCurrency(summary.outstanding_advances, currency)}
                        </Text>
                    </View>
                    <View
                        className="flex-1 p-3.5"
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
                        <Text style={[typography.micro, { color: colors.textSecondary }]}>
                            AMOUNT RECOVERED
                        </Text>
                        <Text
                            className="mt-1"
                            style={[
                                typography.cardTitle,
                                { color: colors.success, fontVariant: ["tabular-nums"] },
                            ]}
                        >
                            {formatCurrency(summary.amount_recovered, currency)}
                        </Text>
                    </View>
                </View>

                {bannerMsg ? (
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
                            {bannerMsg}
                        </Text>
                        <Pressable onPress={() => setBannerMsg(null)}>
                            <Ionicons name="close" size={iconSizes.sm} color={colors.success} />
                        </Pressable>
                    </View>
                ) : null}

                {/* Period & Branch Filters */}
                <View className="mt-4 flex-row items-center gap-2">
                    <View
                        className="flex-1 flex-row items-center justify-between px-2 py-1.5"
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
                            onPress={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                            className="items-center justify-center"
                            style={{
                                width: 32,
                                height: 32,
                                borderRadius: borderRadius.sm,
                                backgroundColor: colors.surfaceMuted,
                            }}
                        >
                            <Ionicons name="chevron-back" size={16} color={colors.textMain} />
                        </TouchableOpacity>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textMain, fontWeight: "700" },
                            ]}
                        >
                            {formatMonthLabel(selectedMonth)}
                        </Text>
                        <TouchableOpacity
                            onPress={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                            className="items-center justify-center"
                            style={{
                                width: 32,
                                height: 32,
                                borderRadius: borderRadius.sm,
                                backgroundColor: colors.surfaceMuted,
                            }}
                        >
                            <Ionicons name="chevron-forward" size={16} color={colors.textMain} />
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
                        menuMinWidth={220}
                    />
                </View>

                <View className="mt-3">
                    <SearchBar
                        value={searchInput}
                        onChangeText={setSearchInput}
                        placeholder="Search employee name or code..."
                    />
                </View>

                {/* Employee-Wise Salary Cards */}
                <View className="mt-4 flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Employees ({employees.length})
                    </Text>
                    <TouchableOpacity onPress={() => router.push("/compensation")}>
                        <Text style={[typography.micro, { color: colors.primary }]}>Pay Rates</Text>
                    </TouchableOpacity>
                </View>

                <View className="mt-2.5 gap-3">
                    {summaryQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : summaryQuery.isError ? (
                        <ErrorState
                            title="Could not load salary overview"
                            message={
                                summaryQuery.error instanceof ApiClientError
                                    ? summaryQuery.error.message
                                    : "Check your server connection."
                            }
                            onRetry={() => void summaryQuery.refetch()}
                        />
                    ) : employees.length === 0 ? (
                        <EmptyState
                            icon="wallet-outline"
                            title="No employees found"
                            message="Add employees and set their pay rate to view period salaries."
                            actionLabel="Set Pay Rate"
                            onActionPress={() => router.push("/compensation/configure")}
                        />
                    ) : (
                        employees.map((row) => {
                            const meta = payrollStatusMeta(row.payroll_status);
                            const payableNum = Number(row.remaining_payable);
                            const isUnfinalized =
                                row.payroll_status === "PREVIEW" || row.payroll_status === "DRAFT";
                            return (
                                <TouchableOpacity
                                    key={row.employee_id}
                                    activeOpacity={0.85}
                                    onPress={() =>
                                        router.push({
                                            pathname: "/employees/[id]",
                                            params: { id: row.employee_id },
                                        })
                                    }
                                    className="gap-3 p-4"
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
                                    <View className="flex-row items-start justify-between gap-2">
                                        <View className="flex-1">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                {row.full_name}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 1 },
                                                ]}
                                            >
                                                {row.employee_code} · {row.branch_name}
                                            </Text>
                                        </View>
                                        <View className="items-end">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    {
                                                        color:
                                                            payableNum > 0
                                                                ? colors.primaryDark
                                                                : colors.success,
                                                        fontVariant: ["tabular-nums"],
                                                    },
                                                ]}
                                            >
                                                {formatCurrency(row.remaining_payable, currency)}
                                            </Text>
                                            <View className="mt-1">
                                                <StatusBadge
                                                    label={meta.label}
                                                    tone={meta.tone}
                                                    size="sm"
                                                    showDot={false}
                                                />
                                            </View>
                                        </View>
                                    </View>

                                    <View
                                        className="flex-row flex-wrap justify-between gap-y-2 rounded-xl p-3"
                                        style={{ backgroundColor: colors.surfaceMuted }}
                                    >
                                        <View style={{ width: "48%" }}>
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                EARNED · BONUS
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain, fontWeight: "600" },
                                                ]}
                                            >
                                                {formatCurrency(row.earned_wages, currency)} ·{" "}
                                                {formatCurrency(row.bonuses, currency)}
                                            </Text>
                                        </View>
                                        <View style={{ width: "48%" }} className="items-end">
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                ADV DUE · PAID
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain, fontWeight: "600" },
                                                ]}
                                            >
                                                {formatCurrency(row.outstanding_advance, currency)}{" "}
                                                · {formatCurrency(row.salary_paid, currency)}
                                            </Text>
                                        </View>
                                    </View>

                                    <View className="flex-row gap-2">
                                        {isUnfinalized ? (
                                            <TouchableOpacity
                                                onPress={() => openPayrollReview(row)}
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: colors.primarySoft,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.primaryDark,
                                                            fontWeight: "700",
                                                        },
                                                    ]}
                                                >
                                                    Review & Finalize
                                                </Text>
                                            </TouchableOpacity>
                                        ) : null}

                                        <TouchableOpacity
                                            onPress={() =>
                                                router.push({
                                                    pathname: "/payments",
                                                    params: {
                                                        section: "payments",
                                                        employeeId: row.employee_id,
                                                        month: selectedMonth,
                                                    },
                                                })
                                            }
                                            className="flex-1 items-center py-2.5"
                                            style={{
                                                borderRadius: borderRadius.md,
                                                backgroundColor:
                                                    payableNum > 0
                                                        ? colors.primary
                                                        : colors.surfaceMuted,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color:
                                                            payableNum > 0
                                                                ? "#FFFFFF"
                                                                : colors.textMain,
                                                        fontWeight: "700",
                                                    },
                                                ]}
                                            >
                                                {payableNum > 0 ? "Pay Salary" : "View Payments"}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </TouchableOpacity>
                            );
                        })
                    )}
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="wages"
                onSelect={navigateToPreviewTab}
            />

            {/* Payroll Preview & Finalize Bottom Sheet */}
            <Modal
                visible={reviewTarget !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setReviewTarget(null)}
            >
                <View
                    className="flex-1 justify-end"
                    style={{ backgroundColor: "rgba(32, 32, 42, 0.48)" }}
                >
                    <View
                        className="gap-3 p-5"
                        style={{
                            borderTopLeftRadius: borderRadius.xl,
                            borderTopRightRadius: borderRadius.xl,
                            backgroundColor: colors.surface,
                        }}
                    >
                        <View className="flex-row items-center justify-between">
                            <View>
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Review & Finalize Payroll
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    {reviewTarget?.full_name} · {formatMonthLabel(selectedMonth)}
                                </Text>
                            </View>
                            <Pressable onPress={() => setReviewTarget(null)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </Pressable>
                        </View>

                        {previewMutation.isPending ? (
                            <LoadingState count={2} />
                        ) : previewData ? (
                            <>
                                <View
                                    className="gap-1.5 rounded-xl p-3.5"
                                    style={{ backgroundColor: colors.surfaceMuted }}
                                >
                                    <SummaryLine
                                        label="Earned Wages"
                                        value={formatCurrency(
                                            previewData.payroll.earned_wages,
                                            currency,
                                        )}
                                    />
                                    <SummaryLine
                                        label="Applicable Bonuses"
                                        value={formatCurrency(
                                            previewData.payroll.bonus_total,
                                            currency,
                                        )}
                                    />
                                    <SummaryLine
                                        label="Available Advance"
                                        value={formatCurrency(
                                            previewData.review.available_outstanding_advance,
                                            currency,
                                        )}
                                    />
                                    <SummaryLine
                                        label="Max Permitted Recovery"
                                        value={formatCurrency(
                                            previewData.review.max_permitted_recovery,
                                            currency,
                                        )}
                                    />
                                </View>

                                <View className="flex-row gap-2.5">
                                    <View className="flex-1">
                                        <FormInput
                                            label="Advance Recovery"
                                            value={customRecoveryInput}
                                            onChangeText={setCustomRecoveryInput}
                                            keyboardType="decimal-pad"
                                        />
                                    </View>
                                    <View className="flex-1">
                                        <FormInput
                                            label="Other Deductions"
                                            value={otherDeductionsInput}
                                            onChangeText={setOtherDeductionsInput}
                                            keyboardType="decimal-pad"
                                        />
                                    </View>
                                </View>

                                <FormInput
                                    label="Notes (Optional)"
                                    value={finalizeNotes}
                                    onChangeText={setFinalizeNotes}
                                    placeholder="Optional payroll remarks"
                                />
                            </>
                        ) : null}

                        {reviewError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {reviewError}
                            </Text>
                        ) : null}

                        <View className="mt-1 flex-row gap-2.5">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Cancel"
                                    onPress={() => setReviewTarget(null)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Finalize Payroll"
                                    loading={finalizeMutation.isPending}
                                    onPress={() => setConfirmFinalizeVisible(true)}
                                />
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>

            <ConfirmationDialog
                visible={confirmFinalizeVisible}
                title="Finalize Payroll Snapshot?"
                message={
                    reviewTarget
                        ? `Lock ${reviewTarget.period_label} payroll for ${reviewTarget.full_name} and post any advance recovery? Finalized records cannot be silently overwritten.`
                        : ""
                }
                confirmLabel="Yes, Finalize"
                loading={finalizeMutation.isPending}
                onConfirm={() => {
                    setConfirmFinalizeVisible(false);
                    finalizeMutation.mutate();
                }}
                onCancel={() => setConfirmFinalizeVisible(false)}
            />
        </SafeAreaView>
    );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
    const { colors } = useTheme();
    return (
        <View className="flex-row items-center justify-between">
            <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
            <Text style={[typography.caption, { color: colors.textMain, fontWeight: "700" }]}>
                {value}
            </Text>
        </View>
    );
}
