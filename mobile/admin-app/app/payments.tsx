import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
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
    DatePickerField,
    EmployeeSelector,
    EmptyState,
    ErrorState,
    FormInput,
    LoadingState,
    PaginationBar,
    PrimaryButton,
    SearchBar,
    SecondaryButton,
    StatusBadge,
    usePortal,
} from "@/components";
import { formatReadableDate, getTodayIsoDate } from "@/components/DatePickerModal";
import { employeeApi } from "@/features/employees/employeeApi";
import {
    financialApi,
    generateFinancialIdempotencyKey,
    PAYMENT_METHOD_LABELS,
    PAYMENT_METHOD_OPTIONS,
    RECOVERY_STATUS_LABELS,
} from "@/features/financial/financialApi";
import type {
    FinancialTransactionItem,
    FinancialTransactionType,
    RecoveryStatusFilter,
    SalaryOverviewEmployeeRow,
    SalaryPaymentItem,
    SalaryPaymentMethod,
} from "@/features/financial/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, iconSizes, shadows, spacing, typography, useTheme } from "@/theme";

type PaySection = "actions" | "history" | "payments";

type HistoryFilterChip = {
    key: string;
    label: string;
    txType: FinancialTransactionType | "";
    recoveryStatus: RecoveryStatusFilter;
};

const HISTORY_FILTERS: HistoryFilterChip[] = [
    { key: "all", label: "All", txType: "", recoveryStatus: "" },
    { key: "advances", label: "Advances", txType: "ADVANCE", recoveryStatus: "" },
    { key: "bonuses", label: "Bonuses", txType: "BONUS", recoveryStatus: "" },
    {
        key: "pending",
        label: "Pending recovery",
        txType: "ADVANCE",
        recoveryStatus: "PENDING_RECOVERY",
    },
    {
        key: "partial",
        label: "Partially recovered",
        txType: "ADVANCE",
        recoveryStatus: "PARTIALLY_RECOVERED",
    },
    {
        key: "full",
        label: "Fully recovered",
        txType: "ADVANCE",
        recoveryStatus: "FULLY_RECOVERED",
    },
];

function shiftMonth(ym: string, deltaMonths: number): string {
    const parts = ym.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1 + deltaMonths, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function monthBounds(ym: string): { start: string; end: string } {
    const parts = ym.split("-").map(Number);
    const y = parts[0] ?? 2026;
    const m = parts[1] ?? 1;
    const lastDay = new Date(y, m, 0).getDate();
    return {
        start: `${y}-${String(m).padStart(2, "0")}-01`,
        end: `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    };
}

function formatMonthLabel(ym: string): string {
    const parts = ym.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, 1);
    return dt.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export default function PayHubScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{
        section?: string;
        employeeId?: string;
        month?: string;
        openModal?: string;
    }>();
    const portal = usePortal();
    const queryClient = useQueryClient();

    const initialSection: PaySection =
        params.section === "history"
            ? "history"
            : params.section === "payments"
              ? "payments"
              : "actions";

    const [activeSection, setActiveSection] = useState<PaySection>(initialSection);
    const [selectedMonth, setSelectedMonth] = useState(
        typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
            ? params.month
            : getTodayIsoDate().slice(0, 7),
    );
    const [bannerMsg, setBannerMsg] = useState<string | null>(null);

    // Transaction History & Payment pagination / employee filter
    const [historyFilterKey, setHistoryFilterKey] = useState("all");
    const [historySearchInput, setHistorySearchInput] = useState("");
    const [debouncedHistorySearch, setDebouncedHistorySearch] = useState("");
    const [employeeFilterId, setEmployeeFilterId] = useState(
        typeof params.employeeId === "string" ? params.employeeId : "",
    );
    const [historyPage, setHistoryPage] = useState(1);
    const [paymentsPage, setPaymentsPage] = useState(1);

    useEffect(() => {
        if (
            params.section === "actions" ||
            params.section === "history" ||
            params.section === "payments"
        ) {
            setActiveSection(params.section);
        }
        if (typeof params.employeeId === "string") {
            setEmployeeFilterId(params.employeeId);
            setTxEmployeeId(params.employeeId);
            setHistoryPage(1);
            setPaymentsPage(1);
        }
        if (params.openModal === "ADVANCE" || params.openModal === "BONUS") {
            setTxModalType(params.openModal);
            setTxAmount("");
            setTxReason("");
            setTxDate(getTodayIsoDate());
            setTxError(null);
            setTxIdempKey(
                generateFinancialIdempotencyKey(params.openModal === "ADVANCE" ? "adv" : "bon"),
            );
        }
    }, [params.section, params.openModal, params.employeeId]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedHistorySearch(historySearchInput.trim());
            setHistoryPage(1);
        }, 250);
        return () => clearTimeout(timer);
    }, [historySearchInput]);

    // Give Advance / Add Bonus Bottom Sheet State
    const [txModalType, setTxModalType] = useState<FinancialTransactionType | null>(
        params.openModal === "ADVANCE" || params.openModal === "BONUS" ? params.openModal : null,
    );
    const [txEmployeeId, setTxEmployeeId] = useState(
        typeof params.employeeId === "string" ? params.employeeId : "",
    );
    const [txAmount, setTxAmount] = useState("");
    const [txReason, setTxReason] = useState("");
    const [txDate, setTxDate] = useState(getTodayIsoDate());
    const [txBonusMonth, setTxBonusMonth] = useState(getTodayIsoDate().slice(0, 7));
    const [txAlreadyPaid, setTxAlreadyPaid] = useState(false);
    const [txMethod, setTxMethod] = useState<SalaryPaymentMethod | "">("");
    const [txRef, setTxRef] = useState("");
    const [txNotes, setTxNotes] = useState("");
    const [txIdempKey, setTxIdempKey] = useState(() => generateFinancialIdempotencyKey("tx"));
    const [txError, setTxError] = useState<string | null>(null);

    // Record Salary Payment Bottom Sheet State
    const [payTargetRow, setPayTargetRow] = useState<SalaryOverviewEmployeeRow | null>(null);
    const [payAmount, setPayAmount] = useState("");
    const [payMethod, setPayMethod] = useState<SalaryPaymentMethod>("UPI");
    const [payRef, setPayRef] = useState("");
    const [payDate, setPayDate] = useState(getTodayIsoDate());
    const [payNotes, setPayNotes] = useState("");
    const [payIdempKey, setPayIdempKey] = useState(() => generateFinancialIdempotencyKey("pay"));
    const [payError, setPayError] = useState<string | null>(null);

    // Reversal Modal State (shared for transactions & salary payments)
    const [reverseTarget, setReverseTarget] = useState<
        | { kind: "transaction"; item: FinancialTransactionItem }
        | { kind: "payment"; item: SalaryPaymentItem }
        | null
    >(null);
    const [reverseReason, setReverseReason] = useState("");
    const [reverseError, setReverseError] = useState<string | null>(null);

    const employeesQuery = useQuery({
        queryKey: ["employees", "active-for-financial"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });
    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );

    useEffect(() => {
        if (!txEmployeeId && employees[0]) {
            setTxEmployeeId(employees[0].id);
        }
    }, [txEmployeeId, employees]);

    const employeeAdvancesQuery = useQuery({
        queryKey: ["financial", "employee-advances", txEmployeeId],
        queryFn: () => financialApi.getEmployeeAdvances(txEmployeeId),
        enabled: Boolean(txEmployeeId) && txModalType === "ADVANCE",
    });

    const activeHistoryFilter =
        HISTORY_FILTERS.find((f) => f.key === historyFilterKey) ?? HISTORY_FILTERS[0]!;

    const transactionsQuery = useQuery({
        queryKey: [
            "financial",
            "transactions",
            {
                txType: activeSection === "history" ? activeHistoryFilter.txType : "",
                recoveryStatus:
                    activeSection === "history" ? activeHistoryFilter.recoveryStatus : "",
                search: activeSection === "history" ? debouncedHistorySearch : "",
                employeeId: activeSection === "history" ? employeeFilterId : "",
                page: activeSection === "history" ? historyPage : 1,
            },
        ],
        queryFn: () =>
            financialApi.listTransactions({
                ...(activeSection === "history" && activeHistoryFilter.txType
                    ? { transaction_type: activeHistoryFilter.txType }
                    : {}),
                ...(activeSection === "history" && activeHistoryFilter.recoveryStatus
                    ? { recovery_status: activeHistoryFilter.recoveryStatus }
                    : {}),
                ...(activeSection === "history" && debouncedHistorySearch
                    ? { search: debouncedHistorySearch }
                    : {}),
                ...(activeSection === "history" && employeeFilterId
                    ? { employee_id: employeeFilterId }
                    : {}),
                page: activeSection === "history" ? historyPage : 1,
                page_size: 20,
            }),
    });

    const salarySummaryQuery = useQuery({
        queryKey: [
            "financial",
            "salary-summary",
            {
                month: selectedMonth,
                employeeId: activeSection === "payments" ? employeeFilterId : "",
            },
        ],
        queryFn: () =>
            financialApi.getSalarySummary({
                month: selectedMonth,
                ...(activeSection === "payments" && employeeFilterId
                    ? { employee_id: employeeFilterId }
                    : {}),
            }),
    });

    const salaryPaymentsQuery = useQuery({
        queryKey: ["financial", "payments", { employeeId: employeeFilterId, page: paymentsPage }],
        queryFn: () =>
            financialApi.listPayments({
                ...(employeeFilterId ? { employee_id: employeeFilterId } : {}),
                page: paymentsPage,
                page_size: 20,
            }),
        enabled: activeSection === "payments",
    });

    async function invalidateFinancial() {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["financial"] }),
            queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
        ]);
    }

    function openTransactionModal(kind: FinancialTransactionType) {
        setTxModalType(kind);
        setTxAmount("");
        setTxReason("");
        setTxDate(getTodayIsoDate());
        setTxBonusMonth(selectedMonth);
        setTxAlreadyPaid(false);
        setTxMethod("");
        setTxRef("");
        setTxNotes("");
        setTxError(null);
        setTxIdempKey(generateFinancialIdempotencyKey(kind === "ADVANCE" ? "adv" : "bon"));
    }

    const createTxMutation = useMutation({
        mutationFn: async () => {
            if (!txModalType) throw new Error("Select transaction type.");
            if (!txEmployeeId) throw new Error("Select an employee.");
            const amt = Number(txAmount);
            if (!txAmount.trim() || Number.isNaN(amt) || amt <= 0) {
                throw new Error("Enter a valid positive amount.");
            }
            if (!txReason.trim()) {
                throw new Error("Please enter a reason.");
            }
            const bounds = txModalType === "BONUS" ? monthBounds(txBonusMonth) : null;
            return financialApi.createTransaction({
                employee_id: txEmployeeId,
                transaction_type: txModalType,
                amount: amt.toFixed(2),
                reason: txReason.trim(),
                transaction_date: txDate,
                ...(bounds
                    ? { salary_period_start: bounds.start, salary_period_end: bounds.end }
                    : {}),
                ...(txMethod ? { payment_method: txMethod } : {}),
                ...(txRef.trim() ? { payment_reference: txRef.trim() } : {}),
                ...(txNotes.trim() ? { notes: txNotes.trim() } : {}),
                ...(txModalType === "BONUS" ? { already_paid: txAlreadyPaid } : {}),
                idempotency_key: txIdempKey,
            });
        },
        onSuccess: async (tx) => {
            setTxModalType(null);
            setTxError(null);
            setBannerMsg(
                `${tx.transaction_type === "ADVANCE" ? "Advance" : "Bonus"} of ${formatCurrency(tx.amount, tx.currency)} saved for ${tx.employee_name}.`,
            );
            await invalidateFinancial();
        },
        onError: (err) => {
            setTxError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not save transaction.",
            );
        },
    });

    const recordSalaryPaymentMutation = useMutation({
        mutationFn: async () => {
            if (!payTargetRow) throw new Error("Select an employee payroll record.");
            const amt = Number(payAmount);
            if (!payAmount.trim() || Number.isNaN(amt) || amt <= 0) {
                throw new Error("Enter a valid positive payment amount.");
            }
            let payrollId = payTargetRow.payroll_record_id;
            if (
                !payrollId ||
                payTargetRow.payroll_status === "PREVIEW" ||
                payTargetRow.payroll_status === "DRAFT"
            ) {
                const prev = await financialApi.previewPayroll({
                    employee_id: payTargetRow.employee_id,
                    period_start: payTargetRow.period_start,
                    period_end: payTargetRow.period_end,
                });
                const fin = await financialApi.finalizePayroll(prev.payroll.id, {});
                payrollId = fin.payroll.id;
            }
            return financialApi.createPayment({
                payroll_record_id: payrollId,
                employee_id: payTargetRow.employee_id,
                amount: amt.toFixed(2),
                payment_method: payMethod,
                ...(payRef.trim() ? { payment_reference: payRef.trim() } : {}),
                payment_date: payDate,
                ...(payNotes.trim() ? { notes: payNotes.trim() } : {}),
                idempotency_key: payIdempKey,
            });
        },
        onSuccess: async (payment) => {
            setPayTargetRow(null);
            setPayError(null);
            setBannerMsg(
                `Receipt ${payment.receipt_number}: Paid ${formatCurrency(payment.amount, currency)} to ${payment.employee_name}.`,
            );
            await invalidateFinancial();
        },
        onError: (err) => {
            setPayError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not record payment.",
            );
        },
    });

    const reverseMutation = useMutation({
        mutationFn: async () => {
            if (!reverseTarget) throw new Error("Nothing selected.");
            if (!reverseReason.trim()) throw new Error("Please enter a reversal reason.");
            if (reverseTarget.kind === "transaction") {
                return financialApi.reverseTransaction(reverseTarget.item.id, reverseReason.trim());
            }
            return financialApi.reversePayment(reverseTarget.item.id, reverseReason.trim());
        },
        onSuccess: async () => {
            setReverseTarget(null);
            setReverseReason("");
            setReverseError(null);
            setBannerMsg("Transaction reversed and financial balances recalculated.");
            await invalidateFinancial();
        },
        onError: (err) => {
            setReverseError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not reverse item.",
            );
        },
    });

    const currency =
        salarySummaryQuery.data?.currency_code ?? transactionsQuery.data?.currency_code ?? "INR";
    const transactions = transactionsQuery.data?.results ?? [];
    const overviewSummary = salarySummaryQuery.data?.summary;
    const salaryRows = salarySummaryQuery.data?.employees ?? [];
    const salaryPayments = salaryPaymentsQuery.data?.results ?? [];

    const selectedTxEmployee = employees.find((e) => e.id === txEmployeeId);
    const existingAdv = Number(employeeAdvancesQuery.data?.outstanding_advance ?? 0);
    const enteredAdv = Number(txAmount || 0);
    const projectedAdv =
        Number.isNaN(enteredAdv) || enteredAdv < 0 ? existingAdv : existingAdv + enteredAdv;

    function openPaySheet(row: SalaryOverviewEmployeeRow) {
        setPayTargetRow(row);
        setPayAmount(row.remaining_payable);
        setPayMethod("UPI");
        setPayRef("");
        setPayDate(getTodayIsoDate());
        setPayNotes("");
        setPayError(null);
        setPayIdempKey(generateFinancialIdempotencyKey("pay"));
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
                        refreshing={
                            transactionsQuery.isRefetching ||
                            salarySummaryQuery.isRefetching ||
                            salaryPaymentsQuery.isRefetching
                        }
                        onRefresh={() => {
                            void transactionsQuery.refetch();
                            void salarySummaryQuery.refetch();
                            if (activeSection === "payments") void salaryPaymentsQuery.refetch();
                        }}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Pay & Transactions"
                    subtitle="Advances, bonuses & salary disbursements"
                    showBack
                    onBackPress={() => router.replace("/")}
                />

                {/* Clean 3-Section Switcher: Advances & Bonuses · History · Salary Pay */}
                <View
                    className="flex-row p-1"
                    style={{
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: borderRadius.md,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                    }}
                >
                    {(
                        [
                            { key: "actions" as const, label: "Advances & Bonus" },
                            { key: "history" as const, label: "History" },
                            { key: "payments" as const, label: "Salary Pay" },
                        ] as const
                    ).map((tab) => {
                        const active = activeSection === tab.key;
                        return (
                            <TouchableOpacity
                                key={tab.key}
                                onPress={() => setActiveSection(tab.key)}
                                activeOpacity={0.85}
                                className="flex-1 items-center py-2.5"
                                style={{
                                    borderRadius: borderRadius.sm,
                                    backgroundColor: active ? colors.surface : "transparent",
                                    ...(active ? shadows.card : undefined),
                                }}
                            >
                                <Text
                                    style={[
                                        typography.micro,
                                        {
                                            color: active
                                                ? colors.primaryDark
                                                : colors.textSecondary,
                                            fontWeight: active ? "700" : "600",
                                        },
                                    ]}
                                >
                                    {tab.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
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

                {/* SECTION B: ADVANCES & BONUSES */}
                {activeSection === "actions" ? (
                    <View className="mt-4 gap-4">
                        <View className="flex-row gap-3">
                            <TouchableOpacity
                                activeOpacity={0.88}
                                onPress={() => openTransactionModal("ADVANCE")}
                                className="flex-1 items-center gap-2 p-4"
                                style={[
                                    shadows.card,
                                    {
                                        borderRadius: borderRadius.xl,
                                        backgroundColor: colors.primary,
                                    },
                                ]}
                            >
                                <View
                                    className="items-center justify-center"
                                    style={{
                                        width: 44,
                                        height: 44,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: "rgba(255,255,255,0.2)",
                                    }}
                                >
                                    <Ionicons name="cash-outline" size={22} color="#FFFFFF" />
                                </View>
                                <Text style={[typography.cardTitle, { color: "#FFFFFF" }]}>
                                    Give Advance
                                </Text>
                                <Text
                                    style={[typography.micro, { color: colors.textOnPrimaryMuted }]}
                                >
                                    Recoverable from salary
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                activeOpacity={0.88}
                                onPress={() => openTransactionModal("BONUS")}
                                className="flex-1 items-center gap-2 p-4"
                                style={[
                                    shadows.card,
                                    {
                                        borderRadius: borderRadius.xl,
                                        backgroundColor: colors.surface,
                                        borderWidth: 1.5,
                                        borderColor: colors.primary,
                                    },
                                ]}
                            >
                                <View
                                    className="items-center justify-center"
                                    style={{
                                        width: 44,
                                        height: 44,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Ionicons
                                        name="gift-outline"
                                        size={22}
                                        color={colors.primary}
                                    />
                                </View>
                                <Text style={[typography.cardTitle, { color: colors.primaryDark }]}>
                                    Add Bonus
                                </Text>
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    Increases employee pay
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {/* Quick Totals Strip */}
                        {overviewSummary ? (
                            <View className="flex-row gap-2.5">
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
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        OUTSTANDING ADVANCES
                                    </Text>
                                    <Text
                                        className="mt-1"
                                        style={[typography.cardTitle, { color: colors.warning }]}
                                    >
                                        {formatCurrency(
                                            overviewSummary.outstanding_advances,
                                            currency,
                                        )}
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
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        PERIOD BONUSES
                                    </Text>
                                    <Text
                                        className="mt-1"
                                        style={[typography.cardTitle, { color: colors.success }]}
                                    >
                                        {formatCurrency(overviewSummary.total_bonuses, currency)}
                                    </Text>
                                </View>
                            </View>
                        ) : null}

                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Recent Advances & Bonuses
                            </Text>
                            <TouchableOpacity onPress={() => setActiveSection("history")}>
                                <Text style={[typography.micro, { color: colors.primary }]}>
                                    View All
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View className="gap-3">
                            {transactionsQuery.isLoading ? (
                                <LoadingState count={3} />
                            ) : transactions.length === 0 ? (
                                <EmptyState
                                    icon="receipt-outline"
                                    title="No advances or bonuses yet"
                                    message="Tap Give Advance or Add Bonus above to record a transaction."
                                />
                            ) : (
                                transactions.slice(0, 8).map((tx) => (
                                    <TransactionRowCard
                                        key={tx.id}
                                        tx={tx}
                                        currency={currency}
                                        onReverse={() => {
                                            setReverseTarget({ kind: "transaction", item: tx });
                                            setReverseReason("");
                                            setReverseError(null);
                                        }}
                                    />
                                ))
                            )}
                        </View>
                    </View>
                ) : null}

                {/* SECTION C: TRANSACTION HISTORY */}
                {activeSection === "history" ? (
                    <View className="mt-4 gap-3">
                        {employeeFilterId ? (
                            <View
                                className="flex-row items-center justify-between px-3.5 py-2"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.primarySoft,
                                }}
                            >
                                <Text style={[typography.caption, { color: colors.primaryDark }]}>
                                    Showing{" "}
                                    {employees.find((e) => e.id === employeeFilterId)?.full_name ??
                                        "selected employee"}
                                </Text>
                                <TouchableOpacity
                                    onPress={() => {
                                        setEmployeeFilterId("");
                                        setHistoryPage(1);
                                        setPaymentsPage(1);
                                    }}
                                >
                                    <Text style={[typography.micro, { color: colors.primary }]}>
                                        Show All ✕
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        <SearchBar
                            value={historySearchInput}
                            onChangeText={setHistorySearchInput}
                            placeholder="Search employee name, ID, or reason..."
                        />

                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View className="flex-row gap-2">
                                {HISTORY_FILTERS.map((chip) => {
                                    const active = historyFilterKey === chip.key;
                                    return (
                                        <Pressable
                                            key={chip.key}
                                            onPress={() => {
                                                setHistoryFilterKey(chip.key);
                                                setHistoryPage(1);
                                            }}
                                            className="px-3.5 py-1.5"
                                            style={{
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: active
                                                    ? colors.primary
                                                    : colors.surface,
                                                borderWidth: 1,
                                                borderColor: active
                                                    ? colors.primary
                                                    : colors.borderSubtle,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: active ? "#FFFFFF" : colors.textMain },
                                                ]}
                                            >
                                                {chip.label}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </ScrollView>

                        {transactionsQuery.isLoading ? (
                            <LoadingState count={4} />
                        ) : transactionsQuery.isError ? (
                            <ErrorState
                                title="Could not load history"
                                message="Check your server connection."
                                onRetry={() => void transactionsQuery.refetch()}
                            />
                        ) : transactions.length === 0 ? (
                            <EmptyState
                                icon="document-text-outline"
                                title="No matching transactions"
                                message="Try another filter or record a new advance/bonus."
                            />
                        ) : (
                            <View className="gap-3">
                                {transactions.map((tx) => (
                                    <TransactionRowCard
                                        key={tx.id}
                                        tx={tx}
                                        currency={currency}
                                        onReverse={() => {
                                            setReverseTarget({ kind: "transaction", item: tx });
                                            setReverseReason("");
                                            setReverseError(null);
                                        }}
                                    />
                                ))}
                                <PaginationBar
                                    page={historyPage}
                                    hasPrevious={Boolean(transactionsQuery.data?.previous)}
                                    hasNext={Boolean(transactionsQuery.data?.next)}
                                    totalCount={transactionsQuery.data?.count}
                                    onPrevious={() => setHistoryPage((p) => Math.max(1, p - 1))}
                                    onNext={() => setHistoryPage((p) => p + 1)}
                                />
                            </View>
                        )}
                    </View>
                ) : null}

                {/* SECTION D: SALARY PAYMENTS */}
                {activeSection === "payments" ? (
                    <View className="mt-4 gap-3.5">
                        {/* Period selector */}
                        <View
                            className="flex-row items-center justify-between px-3 py-2"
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
                                className="p-1.5"
                            >
                                <Ionicons name="chevron-back" size={18} color={colors.textMain} />
                            </TouchableOpacity>
                            <Text style={[typography.cardTitle, { color: colors.primaryDark }]}>
                                Salary Period: {formatMonthLabel(selectedMonth)}
                            </Text>
                            <TouchableOpacity
                                onPress={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                                className="p-1.5"
                            >
                                <Ionicons
                                    name="chevron-forward"
                                    size={18}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Employee Salary Payable
                        </Text>

                        {salarySummaryQuery.isLoading ? (
                            <LoadingState count={3} />
                        ) : salaryRows.length === 0 ? (
                            <EmptyState
                                icon="wallet-outline"
                                title="No salary records"
                                message="Add employees and configure pay rates in Wages."
                            />
                        ) : (
                            salaryRows.map((row) => {
                                const remNum = Number(row.remaining_payable);
                                const totalSalary =
                                    Number(row.earned_wages) +
                                    Number(row.bonuses) -
                                    Number(row.period_advance_recovery);
                                return (
                                    <View
                                        key={row.employee_id}
                                        className="gap-3 p-4"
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
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {row.employee_code} · {row.period_label}
                                                </Text>
                                            </View>
                                            <View className="items-end">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        {
                                                            color:
                                                                remNum > 0
                                                                    ? colors.primaryDark
                                                                    : colors.success,
                                                            fontVariant: ["tabular-nums"],
                                                        },
                                                    ]}
                                                >
                                                    {formatCurrency(
                                                        row.remaining_payable,
                                                        currency,
                                                    )}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.micro,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    Remaining Payable
                                                </Text>
                                            </View>
                                        </View>

                                        <View
                                            className="flex-row justify-between rounded-xl p-3"
                                            style={{ backgroundColor: colors.surfaceMuted }}
                                        >
                                            <View>
                                                <Text
                                                    style={[
                                                        typography.micro,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    TOTAL SALARY
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.textMain,
                                                            fontWeight: "700",
                                                        },
                                                    ]}
                                                >
                                                    {formatCurrency(
                                                        Math.max(0, totalSalary),
                                                        currency,
                                                    )}
                                                </Text>
                                            </View>
                                            <View className="items-end">
                                                <Text
                                                    style={[
                                                        typography.micro,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    ALREADY PAID
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.success,
                                                            fontWeight: "700",
                                                        },
                                                    ]}
                                                >
                                                    {formatCurrency(row.salary_paid, currency)}
                                                </Text>
                                            </View>
                                        </View>

                                        {remNum > 0 ? (
                                            <PrimaryButton
                                                label="Record Payment"
                                                icon="send-outline"
                                                onPress={() => openPaySheet(row)}
                                            />
                                        ) : (
                                            <View className="items-center py-1">
                                                <StatusBadge label="Fully Settled" tone="success" />
                                            </View>
                                        )}
                                    </View>
                                );
                            })
                        )}

                        <Text
                            className="mt-2"
                            style={[typography.sectionTitle, { color: colors.textMain }]}
                        >
                            Recent Salary Payments
                        </Text>

                        {salaryPaymentsQuery.isLoading ? (
                            <LoadingState count={2} />
                        ) : salaryPayments.length === 0 ? (
                            <EmptyState
                                icon="card-outline"
                                title="No salary payments yet"
                                message="Payments recorded above will appear here with receipt numbers."
                            />
                        ) : (
                            salaryPayments.map((pmt) => {
                                const isRev = pmt.status !== "COMPLETED";
                                return (
                                    <View
                                        key={pmt.id}
                                        className="gap-2 p-4"
                                        style={[
                                            shadows.card,
                                            {
                                                borderRadius: borderRadius.xl,
                                                backgroundColor: colors.surface,
                                                borderWidth: 1,
                                                borderColor: colors.borderSubtle,
                                                opacity: isRev ? 0.72 : 1,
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
                                                    {pmt.employee_name} · {pmt.period_label}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {pmt.receipt_number} ·{" "}
                                                    {PAYMENT_METHOD_LABELS[pmt.payment_method] ??
                                                        pmt.payment_method}{" "}
                                                    · {formatReadableDate(pmt.payment_date)}
                                                </Text>
                                                {pmt.payment_reference ? (
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: colors.textSecondary },
                                                        ]}
                                                    >
                                                        Ref: {pmt.payment_reference}
                                                    </Text>
                                                ) : null}
                                            </View>
                                            <View className="items-end">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        {
                                                            color: isRev
                                                                ? colors.textSecondary
                                                                : colors.textMain,
                                                            textDecorationLine: isRev
                                                                ? "line-through"
                                                                : "none",
                                                        },
                                                    ]}
                                                >
                                                    {formatCurrency(pmt.amount, currency)}
                                                </Text>
                                                <StatusBadge
                                                    label={pmt.status}
                                                    tone={
                                                        pmt.status === "COMPLETED"
                                                            ? "success"
                                                            : "danger"
                                                    }
                                                    size="sm"
                                                />
                                            </View>
                                        </View>
                                        {pmt.status === "COMPLETED" ? (
                                            <View className="flex-row justify-end">
                                                <Pressable
                                                    onPress={() => {
                                                        setReverseTarget({
                                                            kind: "payment",
                                                            item: pmt,
                                                        });
                                                        setReverseReason("");
                                                        setReverseError(null);
                                                    }}
                                                    className="px-3 py-1"
                                                    style={{
                                                        borderRadius: borderRadius.sm,
                                                        backgroundColor: colors.dangerSoft,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: colors.danger },
                                                        ]}
                                                    >
                                                        Reverse
                                                    </Text>
                                                </Pressable>
                                            </View>
                                        ) : null}
                                    </View>
                                );
                            })
                        )}

                        <PaginationBar
                            page={paymentsPage}
                            hasPrevious={Boolean(salaryPaymentsQuery.data?.previous)}
                            hasNext={Boolean(salaryPaymentsQuery.data?.next)}
                            totalCount={salaryPaymentsQuery.data?.count}
                            onPrevious={() => setPaymentsPage((p) => Math.max(1, p - 1))}
                            onNext={() => setPaymentsPage((p) => p + 1)}
                        />
                    </View>
                ) : null}
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="payments"
                onSelect={navigateToPreviewTab}
            />

            {/* GIVE ADVANCE / ADD BONUS BOTTOM SHEET */}
            <Modal
                visible={txModalType !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setTxModalType(null)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === "ios" ? "padding" : undefined}
                    className="flex-1 justify-end"
                    style={{ backgroundColor: "rgba(32, 32, 42, 0.48)" }}
                >
                    <View
                        style={{
                            maxHeight: "90%",
                            borderTopLeftRadius: borderRadius.xl,
                            borderTopRightRadius: borderRadius.xl,
                            backgroundColor: colors.surface,
                        }}
                    >
                        <ScrollView
                            contentContainerStyle={{ padding: 20, gap: 12 }}
                            keyboardShouldPersistTaps="handled"
                        >
                            <View className="flex-row items-center justify-between">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    {txModalType === "ADVANCE" ? "Give Advance" : "Add Bonus"}
                                </Text>
                                <Pressable onPress={() => setTxModalType(null)}>
                                    <Ionicons
                                        name="close"
                                        size={iconSizes.md}
                                        color={colors.textMain}
                                    />
                                </Pressable>
                            </View>

                            <EmployeeSelector
                                label="Employee *"
                                employees={employees}
                                selectedEmployeeId={txEmployeeId}
                                onSelect={(emp) => {
                                    setTxEmployeeId(emp.id);
                                    setTxIdempKey(generateFinancialIdempotencyKey("tx"));
                                }}
                            />

                            {txModalType === "ADVANCE" && selectedTxEmployee ? (
                                <View
                                    className="gap-1 rounded-xl p-3"
                                    style={{
                                        backgroundColor: colors.primarySoft,
                                        borderWidth: 1,
                                        borderColor: colors.primaryBorderSoft,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: colors.primaryDark, fontWeight: "700" },
                                        ]}
                                    >
                                        ADVANCE BALANCE PREVIEW
                                    </Text>
                                    <Text style={[typography.caption, { color: colors.textMain }]}>
                                        Existing outstanding advance:{" "}
                                        <Text style={{ fontWeight: "700" }}>
                                            {formatCurrency(existingAdv, currency)}
                                        </Text>
                                    </Text>
                                    <Text style={[typography.caption, { color: colors.textMain }]}>
                                        New advance:{" "}
                                        <Text style={{ fontWeight: "700" }}>
                                            {formatCurrency(enteredAdv || 0, currency)}
                                        </Text>
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.primaryDark, fontWeight: "700" },
                                        ]}
                                    >
                                        New outstanding advance:{" "}
                                        {formatCurrency(projectedAdv, currency)}
                                    </Text>
                                </View>
                            ) : null}

                            <FormInput
                                label={`Amount (${currency}) *`}
                                value={txAmount}
                                onChangeText={(v) => {
                                    setTxAmount(v);
                                    setTxIdempKey(generateFinancialIdempotencyKey("tx"));
                                }}
                                keyboardType="decimal-pad"
                                placeholder={txModalType === "ADVANCE" ? "3000" : "1500"}
                            />

                            <FormInput
                                label="Reason *"
                                value={txReason}
                                onChangeText={setTxReason}
                                placeholder={
                                    txModalType === "ADVANCE"
                                        ? "Personal medical, travel, household..."
                                        : "Performance, attendance, festival incentive..."
                                }
                            />

                            <DatePickerField label="Date" value={txDate} onChange={setTxDate} />

                            {txModalType === "BONUS" ? (
                                <>
                                    <FormInput
                                        label="Salary Period (YYYY-MM)"
                                        value={txBonusMonth}
                                        onChangeText={setTxBonusMonth}
                                        placeholder="2026-12"
                                    />
                                    <View className="flex-row items-center justify-between py-1">
                                        <Text style={[typography.body, { color: colors.textMain }]}>
                                            Already paid separately?
                                        </Text>
                                        <Switch
                                            value={txAlreadyPaid}
                                            onValueChange={setTxAlreadyPaid}
                                            trackColor={{
                                                false: colors.borderDefault,
                                                true: colors.primaryLight,
                                            }}
                                            thumbColor={
                                                txAlreadyPaid ? colors.primary : colors.surface
                                            }
                                        />
                                    </View>
                                </>
                            ) : null}

                            <View>
                                <Text
                                    style={[
                                        typography.micro,
                                        { color: colors.textSecondary, marginBottom: 6 },
                                    ]}
                                >
                                    PAYMENT METHOD (OPTIONAL)
                                </Text>
                                <View className="flex-row gap-2">
                                    {PAYMENT_METHOD_OPTIONS.map((opt) => {
                                        const active = txMethod === opt.value;
                                        return (
                                            <Pressable
                                                key={opt.value}
                                                onPress={() => setTxMethod(active ? "" : opt.value)}
                                                className="flex-1 flex-row items-center justify-center gap-1 py-2"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: active
                                                        ? colors.primarySoft
                                                        : colors.surfaceMuted,
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Ionicons
                                                    name={opt.icon}
                                                    size={15}
                                                    color={
                                                        active
                                                            ? colors.primary
                                                            : colors.textSecondary
                                                    }
                                                />
                                                <Text
                                                    style={[
                                                        typography.micro,
                                                        {
                                                            color: active
                                                                ? colors.primaryDark
                                                                : colors.textMain,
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

                            <FormInput
                                label="Reference Number (Optional)"
                                value={txRef}
                                onChangeText={setTxRef}
                                placeholder="UPI ref or voucher #"
                            />

                            <FormInput
                                label="Notes (Optional)"
                                value={txNotes}
                                onChangeText={setTxNotes}
                                placeholder="Optional note"
                            />

                            {txError ? (
                                <Text style={[typography.caption, { color: colors.danger }]}>
                                    {txError}
                                </Text>
                            ) : null}

                            <View className="mt-1 flex-row gap-2.5">
                                <View className="flex-1">
                                    <SecondaryButton
                                        label="Cancel"
                                        onPress={() => setTxModalType(null)}
                                    />
                                </View>
                                <View className="flex-1">
                                    <PrimaryButton
                                        label={
                                            txModalType === "ADVANCE"
                                                ? "SAVE ADVANCE"
                                                : "SAVE BONUS"
                                        }
                                        loading={createTxMutation.isPending}
                                        onPress={() => createTxMutation.mutate()}
                                    />
                                </View>
                            </View>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* RECORD SALARY PAYMENT BOTTOM SHEET */}
            <Modal
                visible={payTargetRow !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setPayTargetRow(null)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === "ios" ? "padding" : undefined}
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
                                    Record Salary Payment
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    {payTargetRow?.full_name} · {payTargetRow?.period_label}
                                </Text>
                            </View>
                            <Pressable onPress={() => setPayTargetRow(null)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </Pressable>
                        </View>

                        {payTargetRow ? (
                            <View
                                className="gap-1 rounded-xl p-3"
                                style={{ backgroundColor: colors.primarySoft }}
                            >
                                <Text style={[typography.caption, { color: colors.primaryDark }]}>
                                    Remaining Payable:{" "}
                                    <Text style={{ fontWeight: "700" }}>
                                        {formatCurrency(payTargetRow.remaining_payable, currency)}
                                    </Text>
                                </Text>
                                {payTargetRow.payroll_status === "PREVIEW" ||
                                payTargetRow.payroll_status === "DRAFT" ? (
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        Saving will finalize this salary snapshot (recovering{" "}
                                        {formatCurrency(
                                            payTargetRow.period_advance_recovery,
                                            currency,
                                        )}{" "}
                                        advance) and record the payment.
                                    </Text>
                                ) : null}
                            </View>
                        ) : null}

                        <FormInput
                            label={`Payment Amount (${currency}) *`}
                            value={payAmount}
                            onChangeText={(v) => {
                                setPayAmount(v);
                                setPayIdempKey(generateFinancialIdempotencyKey("pay"));
                            }}
                            keyboardType="decimal-pad"
                        />

                        {payTargetRow && Number(payTargetRow.remaining_payable) > 0 ? (
                            <View className="flex-row gap-2">
                                <Pressable
                                    onPress={() =>
                                        setPayAmount(
                                            Number(payTargetRow.remaining_payable).toFixed(2),
                                        )
                                    }
                                    className="px-3 py-1"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Text style={[typography.micro, { color: colors.primaryDark }]}>
                                        Full (
                                        {formatCurrency(payTargetRow.remaining_payable, currency)})
                                    </Text>
                                </Pressable>
                                <Pressable
                                    onPress={() =>
                                        setPayAmount(
                                            (Number(payTargetRow.remaining_payable) / 2).toFixed(2),
                                        )
                                    }
                                    className="px-3 py-1"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.surfaceMuted,
                                    }}
                                >
                                    <Text style={[typography.micro, { color: colors.textMain }]}>
                                        Half
                                    </Text>
                                </Pressable>
                            </View>
                        ) : null}

                        <View className="flex-row gap-2">
                            {PAYMENT_METHOD_OPTIONS.map((opt) => {
                                const active = payMethod === opt.value;
                                return (
                                    <Pressable
                                        key={opt.value}
                                        onPress={() => setPayMethod(opt.value)}
                                        className="flex-1 flex-row items-center justify-center gap-1 py-2.5"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: active
                                                ? colors.primary
                                                : colors.surfaceMuted,
                                        }}
                                    >
                                        <Ionicons
                                            name={opt.icon}
                                            size={15}
                                            color={active ? "#FFFFFF" : colors.textMain}
                                        />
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

                        <DatePickerField
                            label="Payment Date"
                            value={payDate}
                            onChange={setPayDate}
                        />

                        <FormInput
                            label="Reference Number (Optional)"
                            value={payRef}
                            onChangeText={setPayRef}
                            placeholder="UPI / bank reference"
                        />

                        <FormInput
                            label="Notes (Optional)"
                            value={payNotes}
                            onChangeText={setPayNotes}
                            placeholder="Optional payment note"
                        />

                        {payError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {payError}
                            </Text>
                        ) : null}

                        <View className="flex-row gap-2.5">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Cancel"
                                    onPress={() => setPayTargetRow(null)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="SAVE PAYMENT"
                                    loading={recordSalaryPaymentMutation.isPending}
                                    onPress={() => recordSalaryPaymentMutation.mutate()}
                                />
                            </View>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* CONTROLLED REVERSAL MODAL */}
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
                            Confirm Controlled Reversal
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            Original records are preserved in audit history. A reversing entry will
                            be posted and unfinalized balances recalculated.
                        </Text>

                        <FormInput
                            label="Correction / Reversal Reason *"
                            value={reverseReason}
                            onChangeText={setReverseReason}
                            placeholder="Explain why this entry is being reversed"
                            multiline
                        />

                        {reverseError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {reverseError}
                            </Text>
                        ) : null}

                        <View className="flex-row gap-2.5">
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

function TransactionRowCard({
    tx,
    currency,
    onReverse,
}: {
    tx: FinancialTransactionItem;
    currency: string;
    onReverse: () => void;
}) {
    const { colors } = useTheme();
    const isAdvance = tx.transaction_type === "ADVANCE";
    const isReversed = tx.status !== "ACTIVE";
    const statusLabel = RECOVERY_STATUS_LABELS[tx.recovery_status] ?? tx.recovery_status;

    return (
        <View
            className="gap-2.5 p-4"
            style={[
                shadows.card,
                {
                    borderRadius: borderRadius.xl,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    opacity: isReversed ? 0.72 : 1,
                },
            ]}
        >
            <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1">
                    <View className="flex-row items-center gap-2">
                        <StatusBadge
                            label={isAdvance ? "Advance" : "Bonus"}
                            tone={isAdvance ? "warning" : "success"}
                            size="sm"
                            showDot={false}
                        />
                        <Text style={[typography.micro, { color: colors.textSecondary }]}>
                            {tx.employee_code}
                        </Text>
                    </View>
                    <Text
                        className="mt-1"
                        style={[typography.cardTitle, { color: colors.textMain }]}
                    >
                        {tx.employee_name}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {tx.reason}
                    </Text>
                    <Text style={[typography.micro, { color: colors.textSecondary, marginTop: 2 }]}>
                        {formatReadableDate(tx.transaction_date)}
                        {tx.recorded_by_name ? ` · By ${tx.recorded_by_name}` : ""}
                    </Text>
                </View>

                <View className="items-end">
                    <Text
                        style={[
                            typography.cardTitle,
                            {
                                color: isReversed ? colors.textSecondary : colors.textMain,
                                textDecorationLine: isReversed ? "line-through" : "none",
                                fontVariant: ["tabular-nums"],
                            },
                        ]}
                    >
                        {formatCurrency(tx.amount, currency)}
                    </Text>
                    <View className="mt-1">
                        <StatusBadge
                            label={statusLabel}
                            tone={
                                isReversed
                                    ? "danger"
                                    : tx.recovery_status === "FULLY_RECOVERED" ||
                                        tx.recovery_status === "PAID_SEPARATELY"
                                      ? "success"
                                      : tx.recovery_status === "PARTIALLY_RECOVERED"
                                        ? "primary"
                                        : "neutral"
                            }
                            size="sm"
                            showDot={false}
                        />
                    </View>
                </View>
            </View>

            {tx.status === "ACTIVE" ? (
                <View className="flex-row items-center justify-between pt-1">
                    {isAdvance ? (
                        <Text style={[typography.micro, { color: colors.primaryDark }]}>
                            Recovered: {formatCurrency(tx.recovered_amount, currency)} · Balance:{" "}
                            {formatCurrency(tx.outstanding_amount, currency)}
                        </Text>
                    ) : (
                        <View />
                    )}
                    <Pressable
                        onPress={onReverse}
                        className="px-2.5 py-1"
                        style={{
                            borderRadius: borderRadius.sm,
                            backgroundColor: colors.dangerSoft,
                        }}
                    >
                        <Text style={[typography.micro, { color: colors.danger }]}>Reverse</Text>
                    </Pressable>
                </View>
            ) : null}
        </View>
    );
}
