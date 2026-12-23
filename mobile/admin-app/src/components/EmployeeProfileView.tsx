import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";

import { employeeApi } from "@/features/employees/employeeApi";
import type { EmploymentStatus } from "@/features/employees/types";
import {
    financialApi,
    PAYMENT_METHOD_LABELS,
    RECOVERY_STATUS_LABELS,
} from "@/features/financial/financialApi";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, gradients, iconSizes, shadows, spacing, typography } from "@/theme";

import { AppHeader } from "./AppHeader";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { LoadingState } from "./LoadingState";
import { PrimaryButton } from "./PrimaryButton";
import { SecondaryButton } from "./SecondaryButton";
import { StatusBadge, type BadgeTone } from "./StatusBadge";

function statusMeta(status: EmploymentStatus): {
    label: string;
    tone: BadgeTone;
    dotColor: string;
} {
    switch (status) {
        case "ACTIVE":
            return { label: "Active", tone: "success", dotColor: colors.success };
        case "INACTIVE":
            return { label: "Inactive", tone: "warning", dotColor: colors.warning };
        case "TERMINATED":
            return { label: "Terminated", tone: "danger", dotColor: colors.danger };
    }
}

const EVENT_LABELS: Record<string, string> = {
    JOINED: "Employee Joined",
    PROFILE_UPDATED: "Profile Updated",
    BRANCH_CHANGED: "Branch Updated",
    ROLE_CHANGED: "Role / Dept Updated",
    STATUS_CHANGED: "Status Changed",
};

export interface EmployeeProfileViewProps {
    employeeId: string;
}

export function EmployeeProfileView({ employeeId }: EmployeeProfileViewProps) {
    const queryClient = useQueryClient();
    const [pendingStatus, setPendingStatus] = useState<EmploymentStatus | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const {
        data: employee,
        isLoading,
        isRefetching,
        error,
        refetch,
    } = useQuery({
        queryKey: ["employee", employeeId],
        queryFn: () => employeeApi.getEmployee(employeeId),
        enabled: Boolean(employeeId),
    });

    const {
        data: financialSummary,
        isLoading: isFinancialLoading,
        isRefetching: isFinancialRefetching,
        refetch: refetchFinancial,
    } = useQuery({
        queryKey: ["financial", "employee-summary", employeeId],
        queryFn: () => financialApi.getEmployeeSummary(employeeId),
        enabled: Boolean(employeeId),
    });

    const statusMutation = useMutation({
        mutationFn: (nextStatus: EmploymentStatus) =>
            employeeApi.updateEmployeeStatus(employeeId, {
                status: nextStatus,
                reason: `Status updated to ${nextStatus} by admin.`,
            }),
        onSuccess: async (updated) => {
            setActionError(null);
            setPendingStatus(null);
            queryClient.setQueryData(["employee", employeeId], updated);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["employees"] }),
                queryClient.invalidateQueries({ queryKey: ["company"] }),
                queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
            ]);
        },
        onError: (err) => {
            setPendingStatus(null);
            setActionError(
                err instanceof ApiClientError ? err.message : "Failed to update employee status.",
            );
        },
    });

    if (isLoading) {
        return (
            <View className="flex-1 px-4 pt-2">
                <AppHeader title="Employee Profile" showBack onBackPress={() => router.back()} />
                <LoadingState count={4} />
            </View>
        );
    }

    if (error || !employee) {
        return (
            <View className="flex-1 px-4 pt-2">
                <AppHeader title="Employee Profile" showBack onBackPress={() => router.back()} />
                {error ? (
                    <ErrorState
                        title="Could not load employee"
                        message={
                            error instanceof ApiClientError
                                ? error.message
                                : "Check your connection and retry."
                        }
                        onRetry={() => void refetch()}
                    />
                ) : (
                    <EmptyState
                        title="Employee not found"
                        message="This employee profile could not be loaded."
                        actionLabel="Back to Directory"
                        onActionPress={() => router.replace("/directory")}
                    />
                )}
            </View>
        );
    }

    const badge = statusMeta(employee.employment_status);

    return (
        <ScrollView
            className="flex-1"
            contentContainerStyle={{
                paddingHorizontal: spacing.screenHorizontal,
                paddingBottom: spacing.bottomNavClearance,
            }}
            showsVerticalScrollIndicator={false}
            refreshControl={
                <RefreshControl
                    refreshing={isRefetching || isFinancialRefetching}
                    onRefresh={() => {
                        void refetch();
                        void refetchFinancial();
                    }}
                    tintColor={colors.primary}
                />
            }
        >
            <AppHeader
                title="Employee Profile"
                subtitle={`${employee.employee_code} · ${employee.primary_branch.name}`}
                showBack
                onBackPress={() => router.back()}
                actions={[
                    {
                        icon: "wallet-outline",
                        accessibilityLabel: "Configure pay rate",
                        onPress: () =>
                            router.push({
                                pathname: "/compensation/configure",
                                params: { employeeId: employee.id },
                            }),
                    },
                    {
                        icon: "calendar-outline",
                        accessibilityLabel: "View attendance calendar",
                        onPress: () =>
                            router.push({
                                pathname: "/attendance/calendar",
                                params: { employeeId: employee.id },
                            }),
                    },
                    {
                        icon: "create-outline",
                        accessibilityLabel: "Edit employee",
                        onPress: () =>
                            router.push({
                                pathname: "/employees/[id]/edit",
                                params: { id: employee.id },
                            }),
                    },
                ]}
            />

            {/* Profile Hero Card */}
            <View
                style={[
                    shadows.hero,
                    {
                        borderRadius: borderRadius.xl,
                        overflow: "hidden",
                    },
                ]}
            >
                <LinearGradient
                    colors={[...gradients.heroDeep.colors]}
                    start={gradients.heroDeep.start}
                    end={gradients.heroDeep.end}
                    style={{ padding: 20, alignItems: "center" }}
                >
                    <EmployeeAvatar
                        name={employee.full_name}
                        size="xl"
                        statusColor={badge.dotColor}
                        {...(employee.profile_photo_url
                            ? { imageUri: employee.profile_photo_url }
                            : {})}
                    />
                    <Text
                        style={[
                            typography.pageTitle,
                            { color: colors.textOnPrimary, marginTop: 12 },
                        ]}
                    >
                        {employee.full_name}
                    </Text>
                    <Text
                        style={[
                            typography.body,
                            { color: colors.textOnPrimaryMuted, marginTop: 2 },
                        ]}
                    >
                        {[employee.designation, employee.department].filter(Boolean).join(" · ") ||
                            employee.employee_code}{" "}
                        · {employee.phone}
                    </Text>

                    <View className="mt-3 flex-row flex-wrap justify-center gap-2">
                        {employee.assigned_branches.map((branch) => (
                            <View
                                key={branch.id}
                                className="flex-row items-center gap-1 px-3 py-1"
                                style={{
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: "rgba(255,255,255,0.18)",
                                }}
                            >
                                <Ionicons
                                    name="business-outline"
                                    size={iconSizes.xs}
                                    color="#FFF"
                                />
                                <Text style={[typography.micro, { color: "#FFFFFF" }]}>
                                    {branch.name}
                                    {branch.is_primary ? " (Primary)" : ""}
                                </Text>
                            </View>
                        ))}
                    </View>

                    <View
                        className="mt-4 w-full flex-row justify-between pt-4"
                        style={{ borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.16)" }}
                    >
                        <View className="flex-1 items-center">
                            <Text style={[typography.micro, { color: colors.textOnPrimaryMuted }]}>
                                JOINED
                            </Text>
                            <Text
                                style={[typography.cardTitle, { color: "#FFFFFF", marginTop: 2 }]}
                            >
                                {employee.joining_date}
                            </Text>
                        </View>
                        <View className="flex-1 items-center">
                            <Text style={[typography.micro, { color: colors.textOnPrimaryMuted }]}>
                                SCHEDULE
                            </Text>
                            <Text
                                style={[typography.cardTitle, { color: "#FFFFFF", marginTop: 2 }]}
                            >
                                {employee.payment_schedule}
                            </Text>
                        </View>
                        <View className="flex-1 items-center">
                            <Text style={[typography.micro, { color: colors.textOnPrimaryMuted }]}>
                                STATUS
                            </Text>
                            <Text
                                style={[typography.cardTitle, { color: "#FFE380", marginTop: 2 }]}
                            >
                                {badge.label}
                            </Text>
                        </View>
                    </View>
                </LinearGradient>
            </View>

            {/* Money Summary & Direct Financial Actions */}
            <View
                className="mt-4 gap-3 p-4"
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
                    <View className="flex-1">
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Money Summary
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                        >
                            {financialSummary?.active_compensation
                                ? `Pay Rate: ${formatCurrency(financialSummary.active_compensation.rate, financialSummary.currency_code)} / ${financialSummary.active_compensation.compensation_type}`
                                : "Pay rate not configured yet"}
                        </Text>
                    </View>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() =>
                            router.push({
                                pathname: "/compensation/configure",
                                params: { employeeId: employee.id },
                            })
                        }
                        className="flex-row items-center gap-1 px-3 py-1.5"
                        style={{
                            borderRadius: borderRadius.pill,
                            backgroundColor: colors.primarySoft,
                        }}
                    >
                        <Ionicons
                            name="settings-outline"
                            size={iconSizes.xs}
                            color={colors.primary}
                        />
                        <Text style={[typography.micro, { color: colors.primary }]}>
                            {financialSummary?.active_compensation ? "Edit Rate" : "Set Rate"}
                        </Text>
                    </TouchableOpacity>
                </View>

                {isFinancialLoading ? (
                    <LoadingState count={2} />
                ) : financialSummary ? (
                    <>
                        <View className="flex-row flex-wrap gap-2">
                            {[
                                {
                                    label: "Total Advances",
                                    value: formatCurrency(
                                        financialSummary.money_summary.total_advances,
                                        financialSummary.currency_code,
                                    ),
                                    color: colors.textMain,
                                    bg: colors.background,
                                },
                                {
                                    label: "Total Recovered",
                                    value: formatCurrency(
                                        financialSummary.money_summary.total_recovered,
                                        financialSummary.currency_code,
                                    ),
                                    color: colors.success,
                                    bg: colors.successSoft,
                                },
                                {
                                    label: "Remaining Advance",
                                    value: formatCurrency(
                                        financialSummary.money_summary.remaining_advance,
                                        financialSummary.currency_code,
                                    ),
                                    color:
                                        Number(financialSummary.money_summary.remaining_advance) > 0
                                            ? colors.warning
                                            : colors.textMain,
                                    bg:
                                        Number(financialSummary.money_summary.remaining_advance) > 0
                                            ? colors.warningSoft
                                            : colors.background,
                                },
                                {
                                    label: "Total Bonuses",
                                    value: formatCurrency(
                                        financialSummary.money_summary.total_bonuses,
                                        financialSummary.currency_code,
                                    ),
                                    color: colors.success,
                                    bg: colors.background,
                                },
                                {
                                    label: "Salary Paid",
                                    value: formatCurrency(
                                        financialSummary.money_summary.salary_paid,
                                        financialSummary.currency_code,
                                    ),
                                    color: colors.textMain,
                                    bg: colors.background,
                                },
                                {
                                    label: "Salary Payable",
                                    value: formatCurrency(
                                        financialSummary.money_summary.salary_payable,
                                        financialSummary.currency_code,
                                    ),
                                    color: colors.primary,
                                    bg: colors.primarySoft,
                                },
                            ].map((item) => (
                                <View
                                    key={item.label}
                                    style={{
                                        width: "48.5%",
                                        backgroundColor: item.bg,
                                        borderRadius: borderRadius.md,
                                        padding: 10,
                                    }}
                                >
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        {item.label}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: item.color, marginTop: 2 },
                                        ]}
                                    >
                                        {item.value}
                                    </Text>
                                </View>
                            ))}
                        </View>

                        <View className="flex-row gap-2.5 pt-1">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Advance / Bonus"
                                    icon="gift-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/payments",
                                            params: { section: "actions", employeeId: employee.id },
                                        })
                                    }
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Pay Salary"
                                    icon="card-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/payments",
                                            params: {
                                                section: "payments",
                                                employeeId: employee.id,
                                            },
                                        })
                                    }
                                />
                            </View>
                        </View>
                    </>
                ) : (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Financial summary unavailable.
                    </Text>
                )}
            </View>

            {/* Inline Financial History */}
            {financialSummary &&
            (financialSummary.recent_transactions.length > 0 ||
                financialSummary.recent_payments.length > 0) ? (
                <View
                    className="mt-4 gap-3 p-4"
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
                    <View className="flex-row items-center justify-between">
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Financial History
                        </Text>
                        <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() =>
                                router.push({
                                    pathname: "/payments",
                                    params: { section: "history", employeeId: employee.id },
                                })
                            }
                        >
                            <Text style={[typography.caption, { color: colors.primary }]}>
                                Full History ›
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {financialSummary.recent_transactions.slice(0, 4).map((tx) => {
                        const isAdvance = tx.transaction_type === "ADVANCE";
                        return (
                            <View
                                key={tx.id}
                                className="flex-row items-center justify-between gap-2 py-2"
                                style={{
                                    borderTopWidth: 1,
                                    borderTopColor: colors.borderSubtle,
                                }}
                            >
                                <View className="flex-1">
                                    <View className="flex-row items-center gap-1.5">
                                        <StatusBadge
                                            label={isAdvance ? "Advance" : "Bonus"}
                                            tone={isAdvance ? "warning" : "success"}
                                        />
                                        <Text
                                            numberOfLines={1}
                                            style={[
                                                typography.caption,
                                                { color: colors.textMain, flexShrink: 1 },
                                            ]}
                                        >
                                            {tx.reason}
                                        </Text>
                                    </View>
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: colors.textSecondary, marginTop: 3 },
                                        ]}
                                    >
                                        {tx.transaction_date} ·{" "}
                                        {RECOVERY_STATUS_LABELS[tx.recovery_status] ??
                                            tx.recovery_status}
                                    </Text>
                                </View>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: isAdvance ? colors.warning : colors.success },
                                    ]}
                                >
                                    {formatCurrency(tx.amount, financialSummary.currency_code)}
                                </Text>
                            </View>
                        );
                    })}

                    {financialSummary.recent_payments.slice(0, 3).map((pmt) => (
                        <View
                            key={pmt.id}
                            className="flex-row items-center justify-between gap-2 py-2"
                            style={{
                                borderTopWidth: 1,
                                borderTopColor: colors.borderSubtle,
                            }}
                        >
                            <View className="flex-1">
                                <View className="flex-row items-center gap-1.5">
                                    <StatusBadge label="Salary Paid" tone="primary" />
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            typography.caption,
                                            { color: colors.textMain, flexShrink: 1 },
                                        ]}
                                    >
                                        {pmt.period_label}
                                    </Text>
                                </View>
                                <Text
                                    style={[
                                        typography.micro,
                                        { color: colors.textSecondary, marginTop: 3 },
                                    ]}
                                >
                                    {pmt.payment_date} ·{" "}
                                    {PAYMENT_METHOD_LABELS[pmt.payment_method] ??
                                        pmt.payment_method}{" "}
                                    · {pmt.receipt_number}
                                </Text>
                            </View>
                            <Text style={[typography.cardTitle, { color: colors.primary }]}>
                                {formatCurrency(pmt.amount, financialSummary.currency_code)}
                            </Text>
                        </View>
                    ))}
                </View>
            ) : null}

            {actionError ? (
                <View
                    className="mt-4 p-3"
                    style={{ borderRadius: borderRadius.md, backgroundColor: colors.dangerSoft }}
                >
                    <Text style={[typography.caption, { color: colors.danger }]}>
                        {actionError}
                    </Text>
                </View>
            ) : null}

            {/* Contact & Emergency Card */}
            <View
                className="mt-4 gap-2.5 p-4"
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
                <View className="flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Contact & Personal Details
                    </Text>
                    <StatusBadge label={badge.label} tone={badge.tone} />
                </View>

                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Phone: <Text style={{ color: colors.textMain }}>{employee.phone}</Text>
                </Text>
                {employee.email ? (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Email: <Text style={{ color: colors.textMain }}>{employee.email}</Text>
                    </Text>
                ) : null}
                {employee.address ? (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Address: <Text style={{ color: colors.textMain }}>{employee.address}</Text>
                    </Text>
                ) : null}
                {employee.emergency_contact_name || employee.emergency_contact_phone ? (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        Emergency:{" "}
                        <Text style={{ color: colors.textMain }}>
                            {[
                                employee.emergency_contact_name,
                                employee.emergency_contact_relation,
                                employee.emergency_contact_phone,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </Text>
                    </Text>
                ) : null}
            </View>

            {/* Status Management Actions */}
            <View
                className="mt-4 gap-3 p-4"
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
                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                    Status Management
                </Text>
                <View className="flex-row gap-2.5">
                    {employee.employment_status !== "ACTIVE" ? (
                        <View className="flex-1">
                            <PrimaryButton
                                label="Activate"
                                icon="checkmark-circle-outline"
                                loading={statusMutation.isPending && pendingStatus === "ACTIVE"}
                                onPress={() => setPendingStatus("ACTIVE")}
                            />
                        </View>
                    ) : (
                        <View className="flex-1">
                            <SecondaryButton
                                label="Deactivate"
                                icon="pause-circle-outline"
                                onPress={() => setPendingStatus("INACTIVE")}
                            />
                        </View>
                    )}

                    {employee.employment_status !== "TERMINATED" ? (
                        <View className="flex-1">
                            <SecondaryButton
                                label="Terminate"
                                icon="close-circle-outline"
                                onPress={() => setPendingStatus("TERMINATED")}
                            />
                        </View>
                    ) : null}
                </View>
            </View>

            {/* Employment History Timeline */}
            <View
                className="mt-4 p-4"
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
                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                    Employment History
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                    Audit trail of hiring, branch transfers, role updates, and status changes
                </Text>

                <View className="mt-3.5 gap-3">
                    {employee.employment_history.length === 0 ? (
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            No employment history events yet.
                        </Text>
                    ) : (
                        employee.employment_history.map((item, idx) => (
                            <View
                                key={item.id}
                                className="p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor:
                                        idx === 0 ? colors.primarySoft : colors.surfaceMuted,
                                    borderWidth: 1,
                                    borderColor:
                                        idx === 0 ? colors.primaryBorderSoft : colors.borderSubtle,
                                }}
                            >
                                <View className="flex-row items-center justify-between gap-2">
                                    <Text
                                        style={[typography.cardTitle, { color: colors.textMain }]}
                                    >
                                        {EVENT_LABELS[item.event_type] ?? item.event_type}
                                    </Text>
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        {item.effective_date}
                                    </Text>
                                </View>
                                {item.notes ? (
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.primaryDark, marginTop: 4 },
                                        ]}
                                    >
                                        {item.notes}
                                    </Text>
                                ) : null}
                                {item.changed_by_name ? (
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: colors.textSecondary, marginTop: 2 },
                                        ]}
                                    >
                                        Updated by {item.changed_by_name}
                                    </Text>
                                ) : null}
                            </View>
                        ))
                    )}
                </View>
            </View>

            <View className="mt-5 flex-row gap-3">
                <View className="flex-1">
                    <SecondaryButton
                        label="Directory"
                        icon="people-outline"
                        onPress={() => router.replace("/directory")}
                    />
                </View>
                <View className="flex-1">
                    <PrimaryButton
                        label="Edit Profile"
                        icon="create-outline"
                        onPress={() =>
                            router.push({
                                pathname: "/employees/[id]/edit",
                                params: { id: employee.id },
                            })
                        }
                    />
                </View>
            </View>

            <ConfirmationDialog
                visible={pendingStatus !== null}
                title={`Change status to ${pendingStatus ?? ""}?`}
                message={`This will mark ${employee.full_name} as ${pendingStatus?.toLowerCase() ?? ""} and record the change in employment history.`}
                confirmLabel="Confirm Update"
                tone={pendingStatus === "TERMINATED" ? "danger" : "primary"}
                loading={statusMutation.isPending}
                onCancel={() => setPendingStatus(null)}
                onConfirm={() => {
                    if (pendingStatus) {
                        statusMutation.mutate(pendingStatus);
                    }
                }}
            />
        </ScrollView>
    );
}
