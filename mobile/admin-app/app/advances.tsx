import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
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
    DatePickerField,
    EmployeeSelector,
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
import { formatReadableDate, getTodayIsoDate } from "@/components/DatePickerModal";
import { employeeApi } from "@/features/employees/employeeApi";
import { ADVANCE_STATUS_META, paymentsApi } from "@/features/payments/paymentsApi";
import type { AdvanceRequestItem, AdvanceStatus } from "@/features/payments/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const STATUS_TABS: { label: string; value: AdvanceStatus | "" }[] = [
    { label: "All", value: "" },
    { label: "Pending", value: "PENDING" },
    { label: "Approved", value: "APPROVED" },
    { label: "Disbursed", value: "DISBURSED" },
    { label: "Recovering", value: "PARTIALLY_RECOVERED" },
    { label: "Recovered", value: "RECOVERED" },
];

export default function AdvanceManagementScreen() {
    const params = useLocalSearchParams<{ employeeId?: string }>();
    const filterEmployeeId = typeof params.employeeId === "string" ? params.employeeId : "";
    const portal = usePortal();
    const queryClient = useQueryClient();

    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<AdvanceStatus | "">("");
    const [bannerMsg, setBannerMsg] = useState<string | null>(null);

    // Request Advance Modal
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [reqEmployeeId, setReqEmployeeId] = useState(filterEmployeeId);
    const [reqAmount, setReqAmount] = useState("");
    const [reqDate, setReqDate] = useState(getTodayIsoDate());
    const [reqReason, setReqReason] = useState("");
    const [reqError, setReqError] = useState<string | null>(null);

    // Approve / Reject Modal
    const [approveTarget, setApproveTarget] = useState<AdvanceRequestItem | null>(null);
    const [approvedAmount, setApprovedAmount] = useState("");
    const [approvalNotes, setApprovalNotes] = useState("");
    const [approveError, setApproveError] = useState<string | null>(null);

    // Recover Advance Modal
    const [recoverTarget, setRecoverTarget] = useState<AdvanceRequestItem | null>(null);
    const [recoverAmount, setRecoverAmount] = useState("");
    const [recoverDate, setRecoverDate] = useState(getTodayIsoDate());
    const [recoverNotes, setRecoverNotes] = useState("");
    const [recoverError, setRecoverError] = useState<string | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const employeesQuery = useQuery({
        queryKey: ["employees", "active-for-advances"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });
    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );

    useEffect(() => {
        const firstEmp = employees[0];
        if (!reqEmployeeId && firstEmp) {
            setReqEmployeeId(firstEmp.id);
        }
    }, [reqEmployeeId, employees]);

    const advancesQuery = useQuery({
        queryKey: ["advances", "list", { filterEmployeeId, statusFilter, search: debouncedSearch }],
        queryFn: () =>
            paymentsApi.listAdvances({
                ...(filterEmployeeId ? { employee_id: filterEmployeeId } : {}),
                ...(statusFilter ? { status: statusFilter } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
                page_size: 40,
            }),
    });

    async function invalidateFinancialQueries(empId?: string) {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["advances"] }),
            queryClient.invalidateQueries({ queryKey: ["payments"] }),
            queryClient.invalidateQueries({ queryKey: ["wages"] }),
            queryClient.invalidateQueries({ queryKey: ["employee-outstanding"] }),
            queryClient.invalidateQueries({ queryKey: ["employee-wages"] }),
            ...(empId
                ? [queryClient.invalidateQueries({ queryKey: ["employee-payments", empId] })]
                : []),
        ]);
    }

    const createMutation = useMutation({
        mutationFn: async () => {
            const parsed = Number(reqAmount);
            if (!reqEmployeeId) throw new Error("Select an employee.");
            if (!reqAmount.trim() || Number.isNaN(parsed) || parsed <= 0) {
                throw new Error("Enter a valid positive requested amount.");
            }
            return paymentsApi.createAdvance({
                employee_id: reqEmployeeId,
                requested_amount: parsed.toFixed(2),
                request_date: reqDate,
                ...(reqReason.trim() ? { reason: reqReason.trim() } : {}),
            });
        },
        onSuccess: async (adv) => {
            setShowCreateModal(false);
            setReqAmount("");
            setReqReason("");
            setReqError(null);
            setBannerMsg(`Advance request created for ${adv.employee_name}.`);
            await invalidateFinancialQueries(adv.employee_id);
        },
        onError: (err) => {
            setReqError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not create advance request.",
            );
        },
    });

    const approveMutation = useMutation({
        mutationFn: async (action: "APPROVE" | "REJECT") => {
            if (!approveTarget) throw new Error("No advance selected.");
            const parsed = Number(approvedAmount || approveTarget.requested_amount);
            if (action === "APPROVE" && (Number.isNaN(parsed) || parsed <= 0)) {
                throw new Error("Enter a valid positive approved amount.");
            }
            return paymentsApi.approveAdvance(approveTarget.id, {
                action,
                ...(action === "APPROVE" ? { approved_amount: parsed.toFixed(2) } : {}),
                ...(approvalNotes.trim() ? { approval_notes: approvalNotes.trim() } : {}),
            });
        },
        onSuccess: async (adv) => {
            setApproveTarget(null);
            setApproveError(null);
            setBannerMsg(
                `Advance ${adv.status === "APPROVED" ? "approved" : "rejected"} for ${adv.employee_name}.`,
            );
            await invalidateFinancialQueries(adv.employee_id);
        },
        onError: (err) => {
            setApproveError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not update advance.",
            );
        },
    });

    const recoverMutation = useMutation({
        mutationFn: async () => {
            if (!recoverTarget) throw new Error("No advance selected.");
            const parsed = Number(recoverAmount);
            if (!recoverAmount.trim() || Number.isNaN(parsed) || parsed <= 0) {
                throw new Error("Enter a valid positive recovery amount.");
            }
            return paymentsApi.recoverAdvance(recoverTarget.id, {
                amount: parsed.toFixed(2),
                recovery_date: recoverDate,
                ...(recoverNotes.trim() ? { notes: recoverNotes.trim() } : {}),
            });
        },
        onSuccess: async (adv) => {
            setRecoverTarget(null);
            setRecoverError(null);
            setBannerMsg(`Advance recovery deduction recorded for ${adv.employee_name}.`);
            await invalidateFinancialQueries(adv.employee_id);
        },
        onError: (err) => {
            setRecoverError(
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : "Could not recover advance.",
            );
        },
    });

    const data = advancesQuery.data;
    const currency = data?.currency_code ?? "INR";
    const summary = data?.summary ?? {
        total_disbursed: "0.00",
        total_recovered: "0.00",
        total_outstanding_advance: "0.00",
        pending_count: 0,
    };
    const advances = data?.results ?? [];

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
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => portal?.dismissAll()}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={advancesQuery.isRefetching}
                        onRefresh={() => void advancesQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Advance Management"
                    subtitle="Approvals, payouts & payroll recovery"
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "add-circle-outline",
                            accessibilityLabel: "Request advance",
                            onPress: () => {
                                setReqError(null);
                                setShowCreateModal(true);
                            },
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText="ADVANCES TRACKER"
                    title="Outstanding Advance Balance"
                    heroValue={formatCurrency(summary.total_outstanding_advance, currency)}
                    subtitle="Advances stay separate from earned wages until recovered"
                    metrics={[
                        {
                            label: "Disbursed",
                            value: formatCurrency(summary.total_disbursed, currency),
                        },
                        {
                            label: "Recovered",
                            value: formatCurrency(summary.total_recovered, currency),
                        },
                        {
                            label: "Pending",
                            value: `${summary.pending_count}`,
                        },
                    ]}
                    actionLabel="New Advance Request"
                    onActionPress={() => {
                        setReqError(null);
                        setShowCreateModal(true);
                    }}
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

                <View className="mt-4">
                    <SearchBar
                        value={searchInput}
                        onChangeText={setSearchInput}
                        placeholder="Search employee or reason..."
                    />
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3">
                    <View className="flex-row gap-2">
                        {STATUS_TABS.map((tab) => {
                            const active = statusFilter === tab.value;
                            return (
                                <Pressable
                                    key={tab.label}
                                    onPress={() => setStatusFilter(tab.value)}
                                    className="px-3.5 py-1.5"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: active ? colors.primary : colors.surface,
                                        borderWidth: 1,
                                        borderColor: active ? colors.primary : colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: active ? "#FFFFFF" : colors.textMain },
                                        ]}
                                    >
                                        {tab.label}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </ScrollView>

                <View className="mt-4 gap-3">
                    {advancesQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : advancesQuery.isError ? (
                        <ErrorState
                            title="Unable to load advances"
                            message={
                                advancesQuery.error instanceof ApiClientError
                                    ? advancesQuery.error.message
                                    : "Please check your connection."
                            }
                            onRetry={() => void advancesQuery.refetch()}
                        />
                    ) : advances.length === 0 ? (
                        <EmptyState
                            icon="cash-outline"
                            title="No advance requests"
                            message="Create an employee advance request, approve it, disburse funds, and recover against future earned wages."
                            actionLabel="Create Advance"
                            onActionPress={() => setShowCreateModal(true)}
                        />
                    ) : (
                        advances.map((adv) => {
                            const meta = ADVANCE_STATUS_META[adv.status];
                            const approvedOrReq = Number(
                                adv.approved_amount ?? adv.requested_amount,
                            );
                            const remainingDisbursement = Math.max(
                                0,
                                approvedOrReq - Number(adv.disbursed_amount),
                            );
                            const outstandingNum = Number(adv.outstanding_advance);

                            return (
                                <View
                                    key={adv.id}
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
                                                {adv.employee_name}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 1 },
                                                ]}
                                            >
                                                {adv.employee_code} · {adv.branch_name} ·{" "}
                                                {formatReadableDate(adv.request_date)}
                                            </Text>
                                        </View>
                                        <StatusBadge label={meta.label} tone={meta.tone} />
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
                                                REQUESTED
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                {formatCurrency(adv.requested_amount, currency)}
                                            </Text>
                                        </View>
                                        <View>
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                DISBURSED
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.primaryDark },
                                                ]}
                                            >
                                                {formatCurrency(adv.disbursed_amount, currency)}
                                            </Text>
                                        </View>
                                        <View className="items-end">
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary },
                                                ]}
                                            >
                                                OUTSTANDING
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    {
                                                        color:
                                                            outstandingNum > 0
                                                                ? colors.warning
                                                                : colors.success,
                                                    },
                                                ]}
                                            >
                                                {formatCurrency(adv.outstanding_advance, currency)}
                                            </Text>
                                        </View>
                                    </View>

                                    {adv.reason ? (
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            Reason: {adv.reason}
                                        </Text>
                                    ) : null}

                                    {/* Contextual Actions */}
                                    <View className="flex-row flex-wrap gap-2">
                                        {adv.status === "PENDING" ? (
                                            <TouchableOpacity
                                                onPress={() => {
                                                    setApproveTarget(adv);
                                                    setApprovedAmount(adv.requested_amount);
                                                    setApprovalNotes("");
                                                    setApproveError(null);
                                                }}
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: colors.primary,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: "#FFFFFF", fontWeight: "700" },
                                                    ]}
                                                >
                                                    Approve / Reject
                                                </Text>
                                            </TouchableOpacity>
                                        ) : null}

                                        {(adv.status === "APPROVED" ||
                                            adv.status === "DISBURSED" ||
                                            adv.status === "PARTIALLY_RECOVERED") &&
                                        remainingDisbursement > 0 ? (
                                            <TouchableOpacity
                                                onPress={() =>
                                                    router.push({
                                                        pathname: "/payments/make",
                                                        params: {
                                                            employeeId: adv.employee_id,
                                                            advanceId: adv.id,
                                                            type: "ADVANCE_PAYMENT",
                                                            amount: remainingDisbursement.toFixed(
                                                                2,
                                                            ),
                                                        },
                                                    })
                                                }
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: colors.primary,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: "#FFFFFF", fontWeight: "700" },
                                                    ]}
                                                >
                                                    Disburse Payout
                                                </Text>
                                            </TouchableOpacity>
                                        ) : null}

                                        {(adv.status === "DISBURSED" ||
                                            adv.status === "PARTIALLY_RECOVERED") &&
                                        outstandingNum > 0 ? (
                                            <TouchableOpacity
                                                onPress={() => {
                                                    setRecoverTarget(adv);
                                                    setRecoverAmount(adv.outstanding_advance);
                                                    setRecoverDate(getTodayIsoDate());
                                                    setRecoverNotes("");
                                                    setRecoverError(null);
                                                }}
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
                                                    Recover Deduction
                                                </Text>
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                </View>
                            );
                        })
                    )}
                </View>
            </ScrollView>

            {/* Create Advance Request Modal */}
            <Modal
                visible={showCreateModal}
                transparent
                animationType="fade"
                onRequestClose={() => setShowCreateModal(false)}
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
                            New Advance Request
                        </Text>

                        <EmployeeSelector
                            label="Employee *"
                            employees={employees}
                            selectedEmployeeId={reqEmployeeId}
                            onSelect={(emp) => setReqEmployeeId(emp.id)}
                        />

                        <FormInput
                            label={`Requested Amount (${currency}) *`}
                            value={reqAmount}
                            onChangeText={setReqAmount}
                            placeholder="e.g. 2000.00"
                            keyboardType="decimal-pad"
                        />

                        <DatePickerField
                            label="Request Date *"
                            value={reqDate}
                            onChange={setReqDate}
                        />

                        <FormInput
                            label="Reason"
                            value={reqReason}
                            onChangeText={setReqReason}
                            placeholder="e.g. Medical or personal advance"
                        />

                        {reqError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {reqError}
                            </Text>
                        ) : null}

                        <View className="mt-1 flex-row gap-2.5">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Cancel"
                                    onPress={() => setShowCreateModal(false)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Submit"
                                    loading={createMutation.isPending}
                                    onPress={() => createMutation.mutate()}
                                />
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Approve / Reject Modal */}
            <Modal
                visible={approveTarget !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setApproveTarget(null)}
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
                            Review Advance Request
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            {approveTarget
                                ? `${approveTarget.employee_name} requested ${formatCurrency(approveTarget.requested_amount, currency)}`
                                : ""}
                        </Text>

                        <FormInput
                            label={`Approved Amount (${currency})`}
                            value={approvedAmount}
                            onChangeText={setApprovedAmount}
                            keyboardType="decimal-pad"
                        />

                        <FormInput
                            label="Approval Notes"
                            value={approvalNotes}
                            onChangeText={setApprovalNotes}
                            placeholder="Optional remarks"
                        />

                        {approveError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {approveError}
                            </Text>
                        ) : null}

                        <View className="mt-1 flex-row gap-2">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Reject"
                                    onPress={() => approveMutation.mutate("REJECT")}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Approve"
                                    loading={approveMutation.isPending}
                                    onPress={() => approveMutation.mutate("APPROVE")}
                                />
                            </View>
                        </View>
                        <Pressable
                            onPress={() => setApproveTarget(null)}
                            className="items-center py-1"
                        >
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Close
                            </Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>

            {/* Recover Advance Modal */}
            <Modal
                visible={recoverTarget !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setRecoverTarget(null)}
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
                            Recover Advance via Deduction
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            {recoverTarget
                                ? `Posts an approved payroll deduction entry against ${recoverTarget.employee_name}'s unpaid earned wages (outstanding advance: ${formatCurrency(recoverTarget.outstanding_advance, currency)}).`
                                : ""}
                        </Text>

                        <FormInput
                            label={`Recovery Amount (${currency}) *`}
                            value={recoverAmount}
                            onChangeText={setRecoverAmount}
                            keyboardType="decimal-pad"
                        />

                        <DatePickerField
                            label="Recovery Date *"
                            value={recoverDate}
                            onChange={setRecoverDate}
                        />

                        <FormInput
                            label="Notes"
                            value={recoverNotes}
                            onChangeText={setRecoverNotes}
                            placeholder="e.g. Deducted from monthly wages"
                        />

                        {recoverError ? (
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {recoverError}
                            </Text>
                        ) : null}

                        <View className="mt-1 flex-row gap-2.5">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Cancel"
                                    onPress={() => setRecoverTarget(null)}
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Post Deduction"
                                    loading={recoverMutation.isPending}
                                    onPress={() => recoverMutation.mutate()}
                                />
                            </View>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
