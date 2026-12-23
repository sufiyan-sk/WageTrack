import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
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
    DropdownSelector,
    EmployeeAvatar,
    EmptyState,
    ErrorState,
    LoadingState,
    PrimaryButton,
    StatusBadge,
    type BadgeTone,
    type DropdownOption,
} from "@/components";
import type { AttendanceStatus } from "@/features/attendance/types";
import { useAuth } from "@/features/auth/AuthContext";
import { dashboardApi } from "@/features/dashboard/dashboardApi";
import type { DashboardPendingItem } from "@/features/dashboard/types";
import { formatCurrency } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, iconSizes, shadows, spacing, typography, useTheme, type ThemeColors } from "@/theme";

function getFallbackDateDisplay(): string {
    const now = new Date();
    const weekday = now.toLocaleDateString("en-US", { weekday: "long" });
    const month = now.toLocaleDateString("en-US", { month: "long" });
    return `${weekday}, ${now.getDate()} ${month} ${now.getFullYear()}`;
}

function statusBadgeMeta(status: AttendanceStatus): { label: string; tone: BadgeTone } {
    switch (status) {
        case "PRESENT":
            return { label: "Present", tone: "success" };
        case "HALF_DAY":
            return { label: "Half Day", tone: "warning" };
        case "ABSENT":
            return { label: "Absent", tone: "danger" };
        case "LEAVE":
            return { label: "On Leave", tone: "info" };
        case "HOLIDAY":
            return { label: "Holiday", tone: "primary" };
        case "WEEKLY_OFF":
            return { label: "Weekly Off", tone: "neutral" };
        case "NOT_MARKED":
        default:
            return { label: "Not Marked", tone: "primary" };
    }
}

function severityStyles(
    severity: DashboardPendingItem["severity"],
    c: ThemeColors,
): {
    bg: string;
    tint: string;
    icon: keyof typeof Ionicons.glyphMap;
} {
    switch (severity) {
        case "warning":
            return {
                bg: c.warningSoft,
                tint: c.warning,
                icon: "alert-circle-outline",
            };
        case "info":
            return {
                bg: c.infoSoft,
                tint: c.info,
                icon: "document-text-outline",
            };
        case "primary":
        default:
            return {
                bg: c.primarySoft,
                tint: c.primary,
                icon: "wallet-outline",
            };
    }
}

export default function AdminHomeDashboardScreen() {
    const { user } = useAuth();
    const { colors, gradients } = useTheme();
    const [selectedBranchId, setSelectedBranchId] = useState("");
    const [alertsModalVisible, setAlertsModalVisible] = useState(false);
    const hasLoadedOnce = useRef(false);

    const dashboardQuery = useQuery({
        queryKey: ["admin", "dashboard", { branchId: selectedBranchId || "all" }],
        queryFn: () =>
            dashboardApi.getSummary(selectedBranchId ? { branch_id: selectedBranchId } : {}),
        staleTime: 15_000,
    });

    const { refetch: refetchDashboard } = dashboardQuery;

    useFocusEffect(
        useCallback(() => {
            if (!hasLoadedOnce.current) {
                hasLoadedOnce.current = true;
                return;
            }
            void refetchDashboard();
        }, [refetchDashboard]),
    );

    const dashboard = dashboardQuery.data;
    const adminName =
        dashboard?.admin.first_name ||
        dashboard?.admin.full_name?.split(" ")[0] ||
        user?.first_name ||
        user?.full_name?.split(" ")[0] ||
        "Admin";
    const companyName = dashboard?.company.name ?? user?.company?.name ?? "";
    const dateLabel = dashboard?.current_date_display ?? getFallbackDateDisplay();
    const currency = dashboard?.company.currency_code ?? user?.company?.currency_code ?? "INR";

    const branchOptions = useMemo<DropdownOption<string>[]>(() => {
        const list = dashboard?.branches ?? [];
        return [
            {
                value: "",
                label: "All Branches",
                subtitle: "Company-wide overview",
                icon: "layers-outline",
            },
            ...list.map((b) => ({
                value: b.id,
                label: b.name,
                subtitle: b.code,
                icon: "business-outline" as const,
            })),
        ];
    }, [dashboard?.branches]);

    const selectedBranchName = useMemo(() => {
        if (!selectedBranchId) return "All Branches";
        return (
            dashboard?.branches.find((b) => b.id === selectedBranchId)?.name ?? "Selected Branch"
        );
    }, [dashboard?.branches, selectedBranchId]);

    const navigatePendingItem = (item: DashboardPendingItem) => {
        setAlertsModalVisible(false);
        if (item.params && Object.keys(item.params).length > 0) {
            router.push({ pathname: item.route, params: item.params });
        } else {
            router.push(item.route);
        }
    };

    const otherStatusesCount = dashboard
        ? dashboard.workforce.half_day +
          dashboard.workforce.leave +
          dashboard.workforce.holiday +
          dashboard.workforce.weekly_off
        : 0;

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
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={dashboardQuery.isRefetching && !dashboardQuery.isLoading}
                        onRefresh={() => void dashboardQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                {/* Header */}
                <AppHeader
                    title={`Hello, ${adminName}`}
                    {...(companyName ? { subtitle: companyName } : {})}
                    avatarName={dashboard?.admin.full_name ?? user?.full_name ?? "Admin"}
                    avatarImageUri={user?.profile_image_url ?? null}
                    avatarStatusColor={colors.success}
                    onAvatarPress={() => router.push("/admin-profile")}
                    actions={[
                        {
                            icon: "notifications-outline",
                            accessibilityLabel: "Pending alerts and notifications",
                            hasBadge: Boolean(dashboard && dashboard.pending_attention.length > 0),
                            onPress: () => setAlertsModalVisible(true),
                        },
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Open settings",
                            onPress: () => router.push("/settings"),
                        },
                    ]}
                />

                {/* Current Date & Optional Branch Filter */}
                {dashboard && dashboard.branches.length > 1 ? (
                    <View className="mb-3 flex-row items-center justify-between gap-3">
                        <Text
                            style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}
                            numberOfLines={1}
                        >
                            {dateLabel}
                        </Text>
                        <DropdownSelector
                            options={branchOptions}
                            value={selectedBranchId}
                            onSelect={(opt) => setSelectedBranchId(opt.value)}
                            searchable={false}
                            variant="compact"
                            compactDisplayLabel={selectedBranchName}
                            icon="business-outline"
                            menuAlign="right"
                            menuMinWidth={230}
                        />
                    </View>
                ) : (
                    <Text
                        style={[
                            typography.caption,
                            { color: colors.textSecondary, marginBottom: 10 },
                        ]}
                        numberOfLines={1}
                    >
                        {dateLabel}
                    </Text>
                )}

                {/* Skeleton Loading State (no full-screen blocking loader) */}
                {dashboardQuery.isLoading ? (
                    <View className="gap-4">
                        <View
                            style={{
                                height: 176,
                                borderRadius: borderRadius.xl,
                                backgroundColor: colors.primarySoft,
                                opacity: 0.75,
                            }}
                        />
                        <LoadingState count={3} />
                    </View>
                ) : dashboardQuery.error || !dashboard ? (
                    <ErrorState
                        title="Could not load dashboard"
                        message={
                            dashboardQuery.error instanceof ApiClientError
                                ? dashboardQuery.error.message
                                : "Unable to reach the server. Check your connection and retry."
                        }
                        onRetry={() => void dashboardQuery.refetch()}
                    />
                ) : (
                    <>
                        {/* Hero Card: Today's Workforce */}
                        <TouchableOpacity
                            activeOpacity={0.9}
                            onPress={() => router.push("/attendance")}
                            accessibilityRole="button"
                            accessibilityLabel="Open daily attendance screen"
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
                                style={{ padding: 20, position: "relative" }}
                            >
                                <View
                                    pointerEvents="none"
                                    style={{
                                        position: "absolute",
                                        right: -32,
                                        top: -32,
                                        width: 132,
                                        height: 132,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: "rgba(255, 255, 255, 0.08)",
                                    }}
                                />

                                <View className="flex-row items-start justify-between gap-3">
                                    <View className="flex-1">
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textOnPrimaryMuted },
                                            ]}
                                        >
                                            Today&apos;s Workforce · {selectedBranchName}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.displayHero,
                                                { color: colors.textOnPrimary, marginTop: 4 },
                                            ]}
                                        >
                                            {dashboard.workforce.total_active_employees}{" "}
                                            {dashboard.workforce.total_active_employees === 1
                                                ? "Employee"
                                                : "Employees"}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.textOnPrimaryMuted, marginTop: 4 },
                                            ]}
                                        >
                                            {dashboard.workforce.recorded_count} of{" "}
                                            {dashboard.workforce.total_active_employees} marked
                                            today
                                            {otherStatusesCount > 0
                                                ? ` · ${otherStatusesCount} half-day / leave / off`
                                                : ""}
                                        </Text>
                                    </View>

                                    <View
                                        className="items-center justify-center"
                                        style={{
                                            width: 68,
                                            height: 68,
                                            borderRadius: 34,
                                            borderWidth: 3.5,
                                            borderColor: "#FFFFFF",
                                            backgroundColor: "rgba(255,255,255,0.12)",
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                {
                                                    color: colors.textOnPrimary,
                                                    fontVariant: ["tabular-nums"],
                                                },
                                            ]}
                                        >
                                            {dashboard.workforce.completion_percent}%
                                        </Text>
                                        <Text
                                            style={[
                                                typography.micro,
                                                {
                                                    color: colors.textOnPrimaryMuted,
                                                    fontSize: 10,
                                                },
                                            ]}
                                        >
                                            Done
                                        </Text>
                                    </View>
                                </View>

                                <View
                                    className="mt-4 flex-row justify-between pt-3.5"
                                    style={{
                                        borderTopWidth: 1,
                                        borderTopColor: "rgba(255, 255, 255, 0.16)",
                                    }}
                                >
                                    <View className="flex-1">
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.textOnPrimaryMuted },
                                            ]}
                                        >
                                            Present
                                        </Text>
                                        <Text
                                            style={[
                                                typography.sectionTitle,
                                                {
                                                    color: "#7CE7AC",
                                                    marginTop: 2,
                                                    fontVariant: ["tabular-nums"],
                                                },
                                            ]}
                                        >
                                            {dashboard.workforce.present}
                                        </Text>
                                    </View>
                                    <View className="flex-1 items-center">
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.textOnPrimaryMuted },
                                            ]}
                                        >
                                            Absent
                                        </Text>
                                        <Text
                                            style={[
                                                typography.sectionTitle,
                                                {
                                                    color: "#FF9CA6",
                                                    marginTop: 2,
                                                    fontVariant: ["tabular-nums"],
                                                },
                                            ]}
                                        >
                                            {dashboard.workforce.absent}
                                        </Text>
                                    </View>
                                    <View className="flex-1 items-end">
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.textOnPrimaryMuted },
                                            ]}
                                        >
                                            Not Marked
                                        </Text>
                                        <Text
                                            style={[
                                                typography.sectionTitle,
                                                {
                                                    color: "#FFFFFF",
                                                    marginTop: 2,
                                                    fontVariant: ["tabular-nums"],
                                                },
                                            ]}
                                        >
                                            {dashboard.workforce.not_marked}
                                        </Text>
                                    </View>
                                </View>
                            </LinearGradient>
                        </TouchableOpacity>

                        {/* Today's Attendance */}
                        <View className="mt-6 flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Today&apos;s Attendance
                            </Text>
                            <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() => router.push("/attendance")}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Text style={[typography.caption, { color: colors.primary }]}>
                                    View All ›
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View className="mt-2.5 gap-2.5">
                            {dashboard.workforce.total_active_employees === 0 ? (
                                <EmptyState
                                    icon="people-outline"
                                    title="No active employees yet"
                                    message="Add your first employee to start tracking attendance and salaries."
                                    actionLabel="Add Employee"
                                    onActionPress={() => router.push("/employees/new")}
                                />
                            ) : dashboard.today_attendance.length === 0 ? (
                                <EmptyState
                                    icon="calendar-outline"
                                    title="No attendance records today"
                                    message="No staff members matched the selected branch filter."
                                    actionLabel="Open Attendance"
                                    onActionPress={() => router.push("/attendance")}
                                />
                            ) : (
                                dashboard.today_attendance.map((row) => {
                                    const badge = statusBadgeMeta(row.status);
                                    return (
                                        <TouchableOpacity
                                            key={row.employee_id}
                                            activeOpacity={0.86}
                                            onPress={() => {
                                                if (row.id) {
                                                    router.push({
                                                        pathname: "/attendance/[id]",
                                                        params: { id: row.id },
                                                    });
                                                } else {
                                                    router.push({
                                                        pathname: "/attendance/manual",
                                                        params: {
                                                            employeeId: row.employee_id,
                                                            date: dashboard.current_date,
                                                        },
                                                    });
                                                }
                                            }}
                                            style={[
                                                shadows.card,
                                                {
                                                    backgroundColor: colors.surface,
                                                    borderRadius: borderRadius.lg,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                    paddingHorizontal: 14,
                                                    paddingVertical: 12,
                                                    flexDirection: "row",
                                                    alignItems: "center",
                                                    justifyContent: "space-between",
                                                    gap: 10,
                                                },
                                            ]}
                                        >
                                            <View className="min-w-0 flex-1 flex-row items-center gap-3">
                                                <EmployeeAvatar
                                                    name={row.employee_name}
                                                    size="md"
                                                    {...(row.profile_photo_url
                                                        ? { imageUri: row.profile_photo_url }
                                                        : {})}
                                                />
                                                <View className="min-w-0 flex-1">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain },
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {row.employee_name}
                                                    </Text>
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            {
                                                                color: colors.textSecondary,
                                                                marginTop: 1,
                                                            },
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {row.branch_name}
                                                        {row.check_in_display
                                                            ? ` · In ${row.check_in_display}`
                                                            : ""}
                                                    </Text>
                                                </View>
                                            </View>
                                            <StatusBadge label={badge.label} tone={badge.tone} />
                                        </TouchableOpacity>
                                    );
                                })
                            )}
                        </View>

                        {/* Salary & Wage Overview */}
                        <View className="mt-6 flex-row items-center justify-between">
                            <View className="flex-row items-center gap-2">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Salary Overview
                                </Text>
                                <View
                                    style={{
                                        paddingHorizontal: 8,
                                        paddingVertical: 3,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: colors.primarySoft,
                                    }}
                                >
                                    <Text style={[typography.micro, { color: colors.primaryDark }]}>
                                        {dashboard.wage_overview.period_display}
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                activeOpacity={0.75}
                                onPress={() => router.push("/wages")}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Text style={[typography.caption, { color: colors.primary }]}>
                                    View All ›
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View className="mt-2.5 flex-row flex-wrap justify-between gap-y-3">
                            {[
                                {
                                    label: "Earned Wages",
                                    value: formatCurrency(
                                        dashboard.wage_overview.earned_wages,
                                        currency,
                                    ),
                                    sub: dashboard.wage_overview.period_display,
                                    icon: "trending-up-outline" as const,
                                    bg: colors.primarySoft,
                                    tint: colors.primary,
                                    onPress: () => router.push("/wages"),
                                },
                                {
                                    label: "Salary Payable",
                                    value: formatCurrency(
                                        dashboard.wage_overview.salary_payable,
                                        currency,
                                    ),
                                    sub: "Net remaining to pay",
                                    icon: "wallet-outline" as const,
                                    bg: colors.infoSoft,
                                    tint: colors.info,
                                    onPress: () => router.push("/wages"),
                                },
                                {
                                    label: "Advance Outstanding",
                                    value: formatCurrency(
                                        dashboard.wage_overview.advance_outstanding,
                                        currency,
                                    ),
                                    sub: dashboard.wage_overview.reporting_scope,
                                    icon: "cash-outline" as const,
                                    bg: colors.warningSoft,
                                    tint: colors.warning,
                                    onPress: () =>
                                        router.push({
                                            pathname: "/payments",
                                            params: { section: "history" },
                                        }),
                                },
                                {
                                    label: "Salary Paid",
                                    value: formatCurrency(
                                        dashboard.wage_overview.salary_paid,
                                        currency,
                                    ),
                                    sub: dashboard.wage_overview.period_display,
                                    icon: "checkmark-circle-outline" as const,
                                    bg: colors.successSoft,
                                    tint: colors.success,
                                    onPress: () =>
                                        router.push({
                                            pathname: "/payments",
                                            params: { section: "payments" },
                                        }),
                                },
                            ].map((card) => (
                                <TouchableOpacity
                                    key={card.label}
                                    activeOpacity={0.86}
                                    onPress={card.onPress}
                                    style={[
                                        shadows.card,
                                        {
                                            width: "48.3%",
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.lg,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                            padding: 14,
                                        },
                                    ]}
                                >
                                    <View className="flex-row items-center justify-between">
                                        <View
                                            className="items-center justify-center"
                                            style={{
                                                width: 34,
                                                height: 34,
                                                borderRadius: 10,
                                                backgroundColor: card.bg,
                                            }}
                                        >
                                            <Ionicons
                                                name={card.icon}
                                                size={iconSizes.sm}
                                                color={card.tint}
                                            />
                                        </View>
                                        <Ionicons
                                            name="chevron-forward"
                                            size={iconSizes.xs}
                                            color={colors.textMuted}
                                        />
                                    </View>
                                    <Text
                                        style={[
                                            typography.metricValue,
                                            {
                                                color: colors.textMain,
                                                marginTop: 10,
                                                fontVariant: ["tabular-nums"],
                                            },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {card.value}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textMain, marginTop: 2 },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {card.label}
                                    </Text>
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: colors.textSecondary, marginTop: 2 },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {card.sub}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {!dashboard.wage_overview.has_records ? (
                            <View
                                className="mt-2.5 flex-row items-center gap-2 px-3.5 py-2.5"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.surfaceMuted,
                                }}
                            >
                                <Ionicons
                                    name="information-circle-outline"
                                    size={iconSizes.sm}
                                    color={colors.textSecondary}
                                />
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, flex: 1 },
                                    ]}
                                >
                                    Salary figures will appear here after attendance or payroll
                                    records are recorded.
                                </Text>
                            </View>
                        ) : null}

                        {/* Pending Attention */}
                        <View className="mt-6 flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Pending Attention
                            </Text>
                            {dashboard.pending_attention.length > 0 ? (
                                <StatusBadge
                                    label={`${dashboard.pending_attention.length} Action${
                                        dashboard.pending_attention.length === 1 ? "" : "s"
                                    }`}
                                    tone="warning"
                                />
                            ) : null}
                        </View>

                        <View className="mt-2.5 gap-2.5">
                            {dashboard.pending_attention.length === 0 ? (
                                <View
                                    className="flex-row items-center gap-3 p-4"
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
                                    <View
                                        className="items-center justify-center"
                                        style={{
                                            width: 38,
                                            height: 38,
                                            borderRadius: 19,
                                            backgroundColor: colors.successSoft,
                                        }}
                                    >
                                        <Ionicons
                                            name="checkmark-done-outline"
                                            size={iconSizes.md}
                                            color={colors.success}
                                        />
                                    </View>
                                    <View className="flex-1">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.textMain },
                                            ]}
                                        >
                                            Everything is up to date!
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary, marginTop: 2 },
                                            ]}
                                        >
                                            No pending attendance or salary actions right now.
                                        </Text>
                                    </View>
                                </View>
                            ) : (
                                dashboard.pending_attention.map((item) => {
                                    const meta = severityStyles(item.severity, colors);
                                    return (
                                        <TouchableOpacity
                                            key={item.id}
                                            activeOpacity={0.86}
                                            onPress={() => navigatePendingItem(item)}
                                            style={[
                                                shadows.card,
                                                {
                                                    backgroundColor: colors.surface,
                                                    borderRadius: borderRadius.lg,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                    padding: 14,
                                                    flexDirection: "row",
                                                    alignItems: "center",
                                                    gap: 12,
                                                },
                                            ]}
                                        >
                                            <View
                                                className="items-center justify-center"
                                                style={{
                                                    width: 38,
                                                    height: 38,
                                                    borderRadius: 12,
                                                    backgroundColor: meta.bg,
                                                }}
                                            >
                                                <Ionicons
                                                    name={meta.icon}
                                                    size={iconSizes.md}
                                                    color={meta.tint}
                                                />
                                            </View>
                                            <View className="min-w-0 flex-1">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {item.title}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.textSecondary,
                                                            marginTop: 2,
                                                        },
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {item.subtitle}
                                                </Text>
                                            </View>
                                            <Ionicons
                                                name="chevron-forward"
                                                size={iconSizes.sm}
                                                color={colors.textMuted}
                                            />
                                        </TouchableOpacity>
                                    );
                                })
                            )}
                        </View>
                    </>
                )}
            </ScrollView>

            {/* Notifications / Pending Alerts Modal */}
            <Modal
                visible={alertsModalVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setAlertsModalVisible(false)}
            >
                <Pressable
                    className="flex-1 justify-end"
                    style={{ backgroundColor: colors.overlay }}
                    onPress={() => setAlertsModalVisible(false)}
                >
                    <Pressable
                        onPress={() => {}}
                        style={[
                            shadows.hero,
                            {
                                backgroundColor: colors.surface,
                                borderTopLeftRadius: borderRadius.xxl,
                                borderTopRightRadius: borderRadius.xxl,
                                padding: 20,
                                maxHeight: "75%",
                            },
                        ]}
                    >
                        <View className="mb-3 flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Pending Notifications
                            </Text>
                            <TouchableOpacity onPress={() => setAlertsModalVisible(false)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false}>
                            {!dashboard || dashboard.pending_attention.length === 0 ? (
                                <View className="items-center py-6">
                                    <Ionicons
                                        name="checkmark-circle-outline"
                                        size={36}
                                        color={colors.success}
                                    />
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.textMain, marginTop: 10 },
                                        ]}
                                    >
                                        Everything is up to date!
                                    </Text>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary, marginTop: 4 },
                                        ]}
                                    >
                                        No pending alerts for your company.
                                    </Text>
                                </View>
                            ) : (
                                <View className="gap-2.5 pb-4">
                                    {dashboard.pending_attention.map((item) => {
                                        const meta = severityStyles(item.severity, colors);
                                        return (
                                            <TouchableOpacity
                                                key={item.id}
                                                activeOpacity={0.85}
                                                onPress={() => navigatePendingItem(item)}
                                                className="flex-row items-center gap-3 p-3.5"
                                                style={{
                                                    borderRadius: borderRadius.lg,
                                                    backgroundColor: colors.background,
                                                    borderWidth: 1,
                                                    borderColor: colors.borderSubtle,
                                                }}
                                            >
                                                <View
                                                    className="items-center justify-center"
                                                    style={{
                                                        width: 36,
                                                        height: 36,
                                                        borderRadius: 10,
                                                        backgroundColor: meta.bg,
                                                    }}
                                                >
                                                    <Ionicons
                                                        name={meta.icon}
                                                        size={iconSizes.sm}
                                                        color={meta.tint}
                                                    />
                                                </View>
                                                <View className="min-w-0 flex-1">
                                                    <Text
                                                        style={[
                                                            typography.cardTitle,
                                                            { color: colors.textMain },
                                                        ]}
                                                    >
                                                        {item.title}
                                                    </Text>
                                                    <Text
                                                        style={[
                                                            typography.caption,
                                                            { color: colors.textSecondary },
                                                        ]}
                                                    >
                                                        {item.subtitle}
                                                    </Text>
                                                </View>
                                                <Ionicons
                                                    name="chevron-forward"
                                                    size={iconSizes.sm}
                                                    color={colors.textMuted}
                                                />
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            )}
                        </ScrollView>

                        <View className="mt-2">
                            <PrimaryButton
                                label="Close"
                                onPress={() => setAlertsModalVisible(false)}
                            />
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="dashboard"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
