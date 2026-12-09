import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    AttendanceSummaryStrip,
    AttendanceUndoBanner,
    BottomNavigation,
    EmptyState,
    ErrorState,
    LoadingState,
    QuickAttendanceRow,
    QuickBulkActionCard,
    SearchBar,
    type FeedbackBannerState,
} from "@/components";
import { attendanceApi } from "@/features/attendance/attendanceApi";
import type { AttendanceFilterTab, AttendanceRosterItem } from "@/features/attendance/types";
import { companyApi } from "@/features/company/companyApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const FILTER_TABS: { key: AttendanceFilterTab; label: string }[] = [
    { key: "ALL", label: "All" },
    { key: "NOT_MARKED", label: "Not Marked" },
    { key: "PRESENT", label: "Present" },
    { key: "HALF_DAY", label: "Half Day" },
    { key: "ABSENT", label: "Absent" },
    { key: "LEAVE", label: "Leave" },
    { key: "HOLIDAY", label: "Holiday" },
    { key: "WEEKLY_OFF", label: "Weekly Off" },
];

function todayIso(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
    const parts = isoDate.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1);
    dt.setDate(dt.getDate() + deltaDays);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatDateLabel(isoDate: string): string {
    const parts = isoDate.split("-").map(Number);
    const dt = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1);
    return dt.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

export default function DailyAttendanceScreen() {
    const params = useLocalSearchParams<{ mode?: string; date?: string }>();
    const queryClient = useQueryClient();
    const scrollRef = useRef<ScrollView>(null);

    const [selectedDate, setSelectedDate] = useState<string>(
        typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
            ? params.date
            : todayIso(),
    );
    const [selectedBranchId, setSelectedBranchId] = useState<string>("");
    const [filterTab, setFilterTab] = useState<AttendanceFilterTab>(
        params.mode === "quick" ? "NOT_MARKED" : "ALL",
    );
    const [quickModeActive, setQuickModeActive] = useState(params.mode === "quick");
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [branchModalOpen, setBranchModalOpen] = useState(false);
    const [inFlightEmployeeIds, setInFlightEmployeeIds] = useState<Record<string, boolean>>({});
    const [banner, setBanner] = useState<FeedbackBannerState | null>(null);

    useEffect(() => {
        if (params.mode === "quick") {
            setQuickModeActive(true);
            setFilterTab("NOT_MARKED");
        }
        if (typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
            setSelectedDate(params.date);
        }
    }, [params.mode, params.date]);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const rosterQuery = useQuery({
        queryKey: [
            "attendance",
            "daily",
            {
                date: selectedDate,
                branchId: selectedBranchId,
                status: filterTab,
                search: debouncedSearch,
            },
        ],
        queryFn: () =>
            attendanceApi.listDailyAttendance({
                date: selectedDate,
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(filterTab !== "ALL" ? { status: filterTab } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
                page_size: 100,
            }),
    });

    const markSingleMutation = useMutation({
        mutationFn: (employee: AttendanceRosterItem) =>
            attendanceApi.markManualAttendance({
                employee_id: employee.employee_id,
                attendance_date: selectedDate,
                branch_id: employee.branch_id,
                status: "PRESENT",
                notes: "Marked via 1-tap daily attendance",
            }),
        onMutate: (employee) => {
            setInFlightEmployeeIds((prev) => ({ ...prev, [employee.employee_id]: true }));
        },
        onSettled: (_data, _err, employee) => {
            setInFlightEmployeeIds((prev) => {
                const next = { ...prev };
                delete next[employee.employee_id];
                return next;
            });
        },
        onSuccess: async (created) => {
            setBanner({
                message: `Marked ${created.employee_name} Present`,
                detail: `${created.branch_name} · ${created.attendance_date}`,
                tone: "success",
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-attendance"] }),
            ]);
        },
        onError: (err) => {
            setBanner({
                message: "Could not mark attendance",
                detail: err instanceof ApiClientError ? err.message : "Please retry.",
                tone: "error",
            });
        },
    });

    const bulkMarkMutation = useMutation({
        mutationFn: () =>
            attendanceApi.bulkMarkAttendance({
                attendance_date: selectedDate,
                mark_all_unmarked: true,
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                status: "PRESENT",
                notes: "Bulk marked all unmarked employees present",
            }),
        onSuccess: async (res) => {
            setBanner({
                message: `${res.affected_count} employee${res.affected_count === 1 ? "" : "s"} marked Present`,
                detail: `${res.skipped_count} existing record${res.skipped_count === 1 ? "" : "s"} preserved`,
                tone: "success",
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-attendance"] }),
            ]);
        },
        onError: (err) => {
            setBanner({
                message: "Bulk mark failed",
                detail: err instanceof ApiClientError ? err.message : "Please retry.",
                tone: "error",
            });
        },
    });

    const branches = useMemo(
        () => branchesQuery.data?.results ?? [],
        [branchesQuery.data?.results],
    );
    const activeBranchLabel = useMemo(() => {
        if (!selectedBranchId) return "All Branches";
        return branches.find((b) => b.id === selectedBranchId)?.name ?? "Branch";
    }, [branches, selectedBranchId]);

    const summary = rosterQuery.data?.summary ?? {
        present: 0,
        half_day: 0,
        absent: 0,
        leave: 0,
        holiday: 0,
        weekly_off: 0,
        not_marked: 0,
        total: 0,
    };

    const records = useMemo(() => rosterQuery.data?.results ?? [], [rosterQuery.data]);
    const tzLabel = rosterQuery.data?.company_timezone ?? "Asia/Kolkata";

    const getTabCount = (key: AttendanceFilterTab): number => {
        switch (key) {
            case "ALL":
                return summary.total;
            case "NOT_MARKED":
                return summary.not_marked;
            case "PRESENT":
                return summary.present;
            case "HALF_DAY":
                return summary.half_day;
            case "ABSENT":
                return summary.absent;
            case "LEAVE":
                return summary.leave;
            case "HOLIDAY":
                return summary.holiday;
            case "WEEKLY_OFF":
                return summary.weekly_off;
        }
    };

    const handleRowPress = (item: AttendanceRosterItem) => {
        if (item.id) {
            router.push({ pathname: "/attendance/[id]", params: { id: item.id } });
            return;
        }
        router.push({
            pathname: "/attendance/manual",
            params: {
                employeeId: item.employee_id,
                date: selectedDate,
                branchId: item.branch_id,
            },
        });
    };

    const handleBottomNavSelect = (key: string) => {
        if (key === "attendance") {
            setQuickModeActive(true);
            setFilterTab("NOT_MARKED");
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        navigateToPreviewTab(key);
    };

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: banner ? 170 : spacing.bottomNavClearance,
                }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                refreshControl={
                    <RefreshControl
                        refreshing={rosterQuery.isRefetching}
                        onRefresh={() => void rosterQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Attendance"
                    subtitle={`${formatDateLabel(selectedDate)} · ${activeBranchLabel} (${tzLabel})`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "calendar-outline",
                            accessibilityLabel: "Open attendance calendar",
                            onPress: () =>
                                router.push({
                                    pathname: "/attendance/calendar",
                                    params: { date: selectedDate },
                                }),
                        },
                        {
                            icon: "add-circle-outline",
                            accessibilityLabel: "Manual attendance form",
                            onPress: () =>
                                router.push({
                                    pathname: "/attendance/manual",
                                    params: { date: selectedDate },
                                }),
                        },
                    ]}
                />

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
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Previous date"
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
                            onPress={() =>
                                router.push({
                                    pathname: "/attendance/calendar",
                                    params: { date: selectedDate },
                                })
                            }
                            activeOpacity={0.75}
                        >
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textMain, fontWeight: "700" },
                                ]}
                            >
                                {formatDateLabel(selectedDate)}
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Next date"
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

                    <TouchableOpacity
                        onPress={() => setBranchModalOpen(true)}
                        activeOpacity={0.8}
                        className="flex-row items-center gap-1.5 px-3"
                        style={[
                            shadows.card,
                            {
                                height: 48,
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.primarySoft,
                                borderWidth: 1,
                                borderColor: "#DCD5FA",
                                maxWidth: 132,
                            },
                        ]}
                    >
                        <Ionicons
                            name="business-outline"
                            size={iconSizes.sm}
                            color={colors.primary}
                        />
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.primaryDark, fontWeight: "700" },
                            ]}
                            numberOfLines={1}
                        >
                            {activeBranchLabel === "All Branches" ? "Branch" : activeBranchLabel}
                        </Text>
                        <Ionicons name="chevron-down" size={iconSizes.xs} color={colors.primary} />
                    </TouchableOpacity>
                </View>

                {/* Summary Strip */}
                <View className="mt-3.5">
                    <AttendanceSummaryStrip
                        summary={summary}
                        activeFilter={filterTab}
                        onSelectFilter={(next) => {
                            setQuickModeActive(next === "NOT_MARKED");
                            setFilterTab(next);
                        }}
                    />
                </View>

                {/* Quick Bulk Mark Card */}
                <View className="mt-3.5">
                    <QuickBulkActionCard
                        unmarkedCount={summary.not_marked}
                        totalCount={summary.total}
                        isLoading={bulkMarkMutation.isPending}
                        quickModeActive={quickModeActive}
                        onBulkMarkPress={() => bulkMarkMutation.mutate()}
                    />
                </View>

                {/* Action Shortcuts: Manual Form, Bulk Attendance, Calendar */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-3"
                    contentContainerStyle={{ gap: 8 }}
                >
                    <TouchableOpacity
                        onPress={() =>
                            router.push({
                                pathname: "/attendance/manual",
                                params: { date: selectedDate },
                            })
                        }
                        activeOpacity={0.8}
                        className="flex-row items-center gap-1.5 px-3 py-2"
                        style={{
                            borderRadius: borderRadius.pill,
                            backgroundColor: colors.surface,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        }}
                    >
                        <Ionicons
                            name="create-outline"
                            size={iconSizes.xs}
                            color={colors.primary}
                        />
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.primaryDark, fontWeight: "600" },
                            ]}
                        >
                            Manual Mark
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() =>
                            router.push({
                                pathname: "/attendance/bulk",
                                params: { date: selectedDate },
                            })
                        }
                        activeOpacity={0.8}
                        className="flex-row items-center gap-1.5 px-3 py-2"
                        style={{
                            borderRadius: borderRadius.pill,
                            backgroundColor: colors.surface,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        }}
                    >
                        <Ionicons
                            name="layers-outline"
                            size={iconSizes.xs}
                            color={colors.primary}
                        />
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.primaryDark, fontWeight: "600" },
                            ]}
                        >
                            Bulk Attendance
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() =>
                            router.push({
                                pathname: "/attendance/calendar",
                                params: { date: selectedDate },
                            })
                        }
                        activeOpacity={0.8}
                        className="flex-row items-center gap-1.5 px-3 py-2"
                        style={{
                            borderRadius: borderRadius.pill,
                            backgroundColor: colors.surface,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        }}
                    >
                        <Ionicons
                            name="calendar-outline"
                            size={iconSizes.xs}
                            color={colors.primary}
                        />
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.primaryDark, fontWeight: "600" },
                            ]}
                        >
                            Calendar View
                        </Text>
                    </TouchableOpacity>
                </ScrollView>

                {/* Search & Status Filter Chips */}
                <View className="mt-3">
                    <SearchBar
                        value={searchInput}
                        onChangeText={setSearchInput}
                        placeholder="Search..."
                        onFilterPress={() => setBranchModalOpen(true)}
                    />
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-3"
                    contentContainerStyle={{ gap: 8 }}
                >
                    {FILTER_TABS.map((tab) => {
                        const active = filterTab === tab.key;
                        const count = getTabCount(tab.key);
                        return (
                            <TouchableOpacity
                                key={tab.key}
                                onPress={() => {
                                    setQuickModeActive(tab.key === "NOT_MARKED");
                                    setFilterTab(tab.key);
                                }}
                                activeOpacity={0.8}
                                style={{
                                    paddingHorizontal: 13,
                                    paddingVertical: 7,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: active ? colors.primaryDark : colors.surface,
                                    borderWidth: 1,
                                    borderColor: active ? colors.primaryDark : colors.borderSubtle,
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
                                    {tab.label} ({count})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                {/* Employee Roster List */}
                <View className="mt-3.5 flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        {quickModeActive ? "Not Marked Roster" : "Daily Attendance List"}
                    </Text>
                    <Text style={[typography.micro, { color: colors.textSecondary }]}>
                        Tap row for details / mark
                    </Text>
                </View>

                <View className="mt-2.5 gap-2.5">
                    {rosterQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : rosterQuery.error ? (
                        <ErrorState
                            title="Could not load attendance"
                            message={
                                rosterQuery.error instanceof ApiClientError
                                    ? rosterQuery.error.message
                                    : "Check your connection and retry."
                            }
                            onRetry={() => void rosterQuery.refetch()}
                        />
                    ) : records.length === 0 ? (
                        <EmptyState
                            icon="checkmark-done-circle-outline"
                            title="No matching employees"
                            message="Try clearing filters or add employees to your company."
                            actionLabel={
                                filterTab !== "ALL" || searchInput || selectedBranchId
                                    ? "Reset Filters"
                                    : "Add Employee"
                            }
                            onActionPress={() => {
                                if (filterTab !== "ALL" || searchInput || selectedBranchId) {
                                    setFilterTab("ALL");
                                    setQuickModeActive(false);
                                    setSearchInput("");
                                    setSelectedBranchId("");
                                } else {
                                    router.push("/employees/new");
                                }
                            }}
                        />
                    ) : (
                        records.map((item) => (
                            <QuickAttendanceRow
                                key={item.employee_id}
                                employee={item}
                                isMarking={Boolean(inFlightEmployeeIds[item.employee_id])}
                                onPressRow={handleRowPress}
                                onQuickMarkPresent={(emp) => markSingleMutation.mutate(emp)}
                            />
                        ))
                    )}
                </View>
            </ScrollView>

            <AttendanceUndoBanner banner={banner} onDismiss={() => setBanner(null)} />

            {/* Branch Filter Modal */}
            <Modal
                visible={branchModalOpen}
                transparent
                animationType="slide"
                onRequestClose={() => setBranchModalOpen(false)}
            >
                <View className="flex-1 justify-end" style={{ backgroundColor: colors.overlay }}>
                    <View
                        style={[
                            shadows.hero,
                            {
                                backgroundColor: colors.surface,
                                borderTopLeftRadius: borderRadius.xxl,
                                borderTopRightRadius: borderRadius.xxl,
                                paddingHorizontal: 20,
                                paddingTop: 18,
                                paddingBottom: 28,
                                gap: 12,
                            },
                        ]}
                    >
                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Select Branch
                            </Text>
                            <TouchableOpacity onPress={() => setBranchModalOpen(false)}>
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <View className="flex-row flex-wrap gap-2">
                            <TouchableOpacity
                                onPress={() => {
                                    setSelectedBranchId("");
                                    setBranchModalOpen(false);
                                }}
                                style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 8,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor:
                                        selectedBranchId === ""
                                            ? colors.primary
                                            : colors.surfaceMuted,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color:
                                                selectedBranchId === ""
                                                    ? colors.textOnPrimary
                                                    : colors.textMain,
                                        },
                                    ]}
                                >
                                    All Branches
                                </Text>
                            </TouchableOpacity>
                            {branches.map((branch) => {
                                const active = branch.id === selectedBranchId;
                                return (
                                    <TouchableOpacity
                                        key={branch.id}
                                        onPress={() => {
                                            setSelectedBranchId(branch.id);
                                            setBranchModalOpen(false);
                                        }}
                                        style={{
                                            paddingHorizontal: 14,
                                            paddingVertical: 8,
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: active
                                                ? colors.primary
                                                : colors.surfaceMuted,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                {
                                                    color: active
                                                        ? colors.textOnPrimary
                                                        : colors.textMain,
                                                },
                                            ]}
                                        >
                                            {branch.name}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>
                </View>
            </Modal>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="attendance"
                onSelect={handleBottomNavSelect}
            />
        </SafeAreaView>
    );
}
