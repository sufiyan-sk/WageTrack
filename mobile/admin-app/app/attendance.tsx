import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    AttendanceDetailSheet,
    AttendanceLocationMapSheet,
    AttendanceSummaryStrip,
    AttendanceUndoBanner,
    BottomNavigation,
    EmptyState,
    ErrorState,
    LoadingState,
    QuickAttendanceRow,
    QuickBulkActionCard,
    SearchBar,
} from "@/components";
import {
    DEV_ATTENDANCE_DATES,
    DEV_BRANCH_OPTIONS,
    DEV_SHIFT_OPTIONS,
} from "@/features/attendance/mockAttendanceService";
import type {
    AttendanceFilterTab,
    AttendanceStatus,
    QuickAttendanceEmployee,
} from "@/features/attendance/types";
import { useQuickAttendance } from "@/features/attendance/useQuickAttendance";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const FILTER_TABS: { key: AttendanceFilterTab; label: string }[] = [
    { key: "ALL", label: "All" },
    { key: "UNMARKED", label: "Unmarked" },
    { key: "PRESENT", label: "Present" },
    { key: "HALF_DAY", label: "Half Day" },
    { key: "ABSENT", label: "Absent" },
    { key: "LEAVE", label: "Leave" },
];

export default function QuickAttendanceScreen() {
    const params = useLocalSearchParams<{ mode?: string }>();
    const scrollRef = useRef<ScrollView>(null);

    const [dateIndex, setDateIndex] = useState(2);
    const [selectedBranch, setSelectedBranch] = useState<string>(DEV_BRANCH_OPTIONS[0]);
    const [selectedShift, setSelectedShift] = useState<string>(DEV_SHIFT_OPTIONS[0]);
    const [filterTab, setFilterTab] = useState<AttendanceFilterTab>(
        params.mode === "quick" ? "UNMARKED" : "ALL",
    );
    const [quickModeActive, setQuickModeActive] = useState(params.mode === "quick");
    const [searchQuery, setSearchQuery] = useState("");

    const [selectorModalOpen, setSelectorModalOpen] = useState(false);
    const [mapSheetOpen, setMapSheetOpen] = useState(false);
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);

    const activeDate = DEV_ATTENDANCE_DATES[dateIndex] ?? DEV_ATTENDANCE_DATES[2];

    useEffect(() => {
        if (params.mode === "quick") {
            setQuickModeActive(true);
            setFilterTab("UNMARKED");
        }
    }, [params.mode]);

    const {
        rosterQuery,
        markSingleMutation,
        bulkMarkMutation,
        undoMutation,
        inFlightEmployeeIds,
        banner,
        dismissBanner,
    } = useQuickAttendance({
        dateKey: activeDate.key,
        branch: selectedBranch,
        shift: selectedShift,
    });

    const summary = rosterQuery.data?.summary ?? {
        present: 0,
        halfDay: 0,
        absent: 0,
        unmarked: 0,
        leave: 0,
        total: 0,
    };

    const records = useMemo(() => rosterQuery.data?.records ?? [], [rosterQuery.data]);

    const selectedEmployee = useMemo(
        () => records.find((r) => r.id === selectedEmployeeId) ?? null,
        [records, selectedEmployeeId],
    );

    const filteredRecords = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return records.filter((item) => {
            const matchesTab = filterTab === "ALL" || item.status === filterTab;
            const matchesSearch =
                q.length === 0 ||
                item.employeeName.toLowerCase().includes(q) ||
                item.branchName.toLowerCase().includes(q) ||
                item.employeeCode.toLowerCase().includes(q);
            return matchesTab && matchesSearch;
        });
    }, [records, filterTab, searchQuery]);

    const getTabCount = (key: AttendanceFilterTab): number => {
        switch (key) {
            case "ALL":
                return summary.total;
            case "UNMARKED":
                return summary.unmarked;
            case "PRESENT":
                return summary.present;
            case "HALF_DAY":
                return summary.halfDay;
            case "ABSENT":
                return summary.absent;
            case "LEAVE":
                return summary.leave;
        }
    };

    const handleQuickMarkPresent = (employee: QuickAttendanceEmployee) => {
        if (employee.status !== "UNMARKED") return;
        markSingleMutation.mutate({
            dateKey: activeDate.key,
            employeeId: employee.id,
            status: "PRESENT",
        });
    };

    const handleUpdateFromDetail = (
        employeeId: string,
        status: AttendanceStatus,
        reason?: string,
    ) => {
        markSingleMutation.mutate(
            {
                dateKey: activeDate.key,
                employeeId,
                status,
                ...(reason ? { reason } : {}),
            },
            {
                onSuccess: () => {
                    setSelectedEmployeeId(null);
                },
            },
        );
    };

    const handleBottomNavSelect = (key: string) => {
        if (key === "attendance") {
            setQuickModeActive(true);
            setFilterTab("UNMARKED");
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        navigateToPreviewTab(key);
    };

    const shiftShortLabel =
        selectedShift === "All Shifts"
            ? "All Shifts"
            : (selectedShift.split(" (")[0] ?? selectedShift);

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
            >
                {/* 1. Attendance Header */}
                <AppHeader
                    title="Attendance"
                    subtitle={`${activeDate.label} · ${selectedBranch}`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "options-outline",
                            accessibilityLabel: "Select branch and shift",
                            onPress: () => setSelectorModalOpen(true),
                        },
                        {
                            icon: "location-outline",
                            accessibilityLabel: "Open check-in locations map",
                            onPress: () => setMapSheetOpen(true),
                        },
                    ]}
                />

                {/* Compact Date + Branch/Shift Selector Bar */}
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
                            onPress={() => setDateIndex((i) => Math.max(0, i - 1))}
                            disabled={dateIndex === 0}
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
                                opacity: dateIndex === 0 ? 0.45 : 1,
                            }}
                        >
                            <Ionicons
                                name="chevron-back"
                                size={iconSizes.sm}
                                color={colors.textMain}
                            />
                        </TouchableOpacity>

                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textMain, fontWeight: "700" },
                            ]}
                        >
                            {activeDate.label}
                        </Text>

                        <TouchableOpacity
                            onPress={() =>
                                setDateIndex((i) =>
                                    Math.min(DEV_ATTENDANCE_DATES.length - 1, i + 1),
                                )
                            }
                            disabled={dateIndex === DEV_ATTENDANCE_DATES.length - 1}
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
                                opacity: dateIndex === DEV_ATTENDANCE_DATES.length - 1 ? 0.45 : 1,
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
                        onPress={() => setSelectorModalOpen(true)}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`Branch and shift: ${selectedBranch}, ${shiftShortLabel}`}
                        className="flex-row items-center gap-1.5 px-3"
                        style={[
                            shadows.card,
                            {
                                height: 48,
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.primarySoft,
                                borderWidth: 1,
                                borderColor: "#DCD5FA",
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
                            {selectedBranch === "All Branches" ? "Branch" : selectedBranch}
                        </Text>
                        <Ionicons name="chevron-down" size={iconSizes.xs} color={colors.primary} />
                    </TouchableOpacity>
                </View>

                {/* 2. Attendance Summary (Present, Half Day, Absent, Unmarked) */}
                <View className="mt-3.5">
                    <AttendanceSummaryStrip
                        summary={summary}
                        activeFilter={filterTab}
                        onSelectFilter={(next) => {
                            setQuickModeActive(next === "UNMARKED");
                            setFilterTab(next);
                        }}
                    />
                </View>

                {/* 3. Quick Attendance Bulk Action Card */}
                <View className="mt-3.5">
                    <QuickBulkActionCard
                        unmarkedCount={summary.unmarked}
                        totalCount={summary.total}
                        isLoading={bulkMarkMutation.isPending}
                        quickModeActive={quickModeActive}
                        onBulkMarkPress={() => bulkMarkMutation.mutate()}
                    />
                </View>

                {/* 6. Search & Filter Pills */}
                <View className="mt-4">
                    <SearchBar
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search employee name, code or branch..."
                        onFilterPress={() => setSelectorModalOpen(true)}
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
                                    setQuickModeActive(tab.key === "UNMARKED");
                                    setFilterTab(tab.key);
                                }}
                                activeOpacity={0.8}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: active }}
                                style={{
                                    paddingHorizontal: 13,
                                    paddingVertical: 8,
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

                {/* 4 & 5. Compact One-Tap Employee List */}
                <View className="mt-3.5 flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        {quickModeActive ? "Unmarked Roster" : "Employee Roster"}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {shiftShortLabel} · Tap row for details
                    </Text>
                </View>

                <View className="mt-2.5 gap-2.5">
                    {rosterQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : rosterQuery.isError ? (
                        <ErrorState
                            message="Unable to load attendance roster. Check connection and retry."
                            onRetry={() => void rosterQuery.refetch()}
                        />
                    ) : filteredRecords.length === 0 ? (
                        <EmptyState
                            icon="checkmark-done-circle-outline"
                            title={
                                filterTab === "UNMARKED"
                                    ? "All Caught Up!"
                                    : "No Matching Employees"
                            }
                            message={
                                filterTab === "UNMARKED"
                                    ? "No unmarked employees left for the selected branch and shift."
                                    : "Try clearing the search query or switching to All."
                            }
                            actionLabel="Show All Employees"
                            onActionPress={() => {
                                setSearchQuery("");
                                setFilterTab("ALL");
                                setQuickModeActive(false);
                            }}
                        />
                    ) : (
                        filteredRecords.map((emp) => (
                            <QuickAttendanceRow
                                key={emp.id}
                                employee={emp}
                                isMarking={inFlightEmployeeIds.includes(emp.id)}
                                onPressRow={(row) => setSelectedEmployeeId(row.id)}
                                onQuickMarkPresent={handleQuickMarkPresent}
                            />
                        ))
                    )}
                </View>
            </ScrollView>

            {/* Floating Confirmation + Undo Toast */}
            <AttendanceUndoBanner
                banner={banner}
                isUndoing={undoMutation.isPending}
                onUndo={() => {
                    if (banner?.undoPayload) {
                        undoMutation.mutate(banner.undoPayload);
                    }
                }}
                onDismiss={dismissBanner}
            />

            {/* 8. Bottom Navigation (Center button activates Quick Attendance Mode) */}
            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="attendance"
                onSelect={handleBottomNavSelect}
            />

            {/* 7. Detailed Employee Attendance Sheet */}
            <AttendanceDetailSheet
                employee={selectedEmployee}
                isUpdating={markSingleMutation.isPending}
                onClose={() => setSelectedEmployeeId(null)}
                onUpdateStatus={handleUpdateFromDetail}
            />

            {/* Location Map Shortcut Sheet */}
            <AttendanceLocationMapSheet
                visible={mapSheetOpen}
                records={records}
                onClose={() => setMapSheetOpen(false)}
            />

            {/* Branch & Shift Selector Modal */}
            <Modal
                visible={selectorModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setSelectorModalOpen(false)}
            >
                <View className="flex-1 justify-end" style={{ backgroundColor: colors.overlay }}>
                    <View
                        style={[
                            shadows.hero,
                            {
                                backgroundColor: colors.surface,
                                borderTopLeftRadius: borderRadius.xxl,
                                borderTopRightRadius: borderRadius.xxl,
                                padding: 20,
                                gap: 16,
                            },
                        ]}
                    >
                        <View className="flex-row items-center justify-between">
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Select Branch & Shift
                            </Text>
                            <TouchableOpacity
                                onPress={() => setSelectorModalOpen(false)}
                                activeOpacity={0.75}
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 18,
                                    backgroundColor: colors.surfaceMuted,
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <Ionicons
                                    name="close"
                                    size={iconSizes.md}
                                    color={colors.textMain}
                                />
                            </TouchableOpacity>
                        </View>

                        <View className="gap-2">
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Branch
                            </Text>
                            <View className="flex-row flex-wrap gap-2">
                                {DEV_BRANCH_OPTIONS.map((branch) => {
                                    const active = branch === selectedBranch;
                                    return (
                                        <TouchableOpacity
                                            key={branch}
                                            onPress={() => setSelectedBranch(branch)}
                                            activeOpacity={0.8}
                                            style={{
                                                paddingHorizontal: 14,
                                                paddingVertical: 9,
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
                                                {branch}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        <View className="gap-2">
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Shift
                            </Text>
                            <View className="gap-2">
                                {DEV_SHIFT_OPTIONS.map((shift) => {
                                    const active = shift === selectedShift;
                                    return (
                                        <TouchableOpacity
                                            key={shift}
                                            onPress={() => setSelectedShift(shift)}
                                            activeOpacity={0.8}
                                            className="flex-row items-center justify-between px-4 py-3"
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
                                            <Text
                                                style={[
                                                    typography.bodyMedium,
                                                    {
                                                        color: active
                                                            ? colors.primaryDark
                                                            : colors.textMain,
                                                    },
                                                ]}
                                            >
                                                {shift}
                                            </Text>
                                            {active ? (
                                                <Ionicons
                                                    name="checkmark-circle"
                                                    size={iconSizes.md}
                                                    color={colors.primary}
                                                />
                                            ) : null}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        <TouchableOpacity
                            onPress={() => setSelectorModalOpen(false)}
                            activeOpacity={0.85}
                            style={{
                                minHeight: 48,
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.primary,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Text style={[typography.cardTitle, { color: colors.textOnPrimary }]}>
                                Apply Filters
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
