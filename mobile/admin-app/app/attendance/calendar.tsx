import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, ErrorState, LoadingState, PrimaryButton, StatusBadge } from "@/components";
import { attendanceApi, formatWorkedMinutes } from "@/features/attendance/attendanceApi";
import { ATTENDANCE_STATUS_META, type AttendanceRosterItem } from "@/features/attendance/types";
import { employeeApi } from "@/features/employees/employeeApi";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function currentMonthKey(initialDate?: string): string {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) {
        return initialDate.slice(0, 7);
    }
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(monthKey: string, delta: number): string {
    const [y, m] = monthKey.split("-").map(Number);
    const dt = new Date(y ?? 2026, (m ?? 1) - 1 + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthTitle(monthKey: string): string {
    const [y, m] = monthKey.split("-").map(Number);
    const dt = new Date(y ?? 2026, (m ?? 1) - 1, 1);
    return dt.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export default function AttendanceCalendarScreen() {
    const params = useLocalSearchParams<{ employeeId?: string; date?: string }>();
    const [monthKey, setMonthKey] = useState(
        currentMonthKey(typeof params.date === "string" ? params.date : undefined),
    );
    const [selectedEmployeeId, setSelectedEmployeeId] = useState(
        typeof params.employeeId === "string" ? params.employeeId : "",
    );
    const [selectedDayIso, setSelectedDayIso] = useState<string>(
        typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
            ? params.date
            : "",
    );

    const employeesQuery = useQuery({
        queryKey: ["employees", "calendar-list"],
        queryFn: () => employeeApi.listEmployees({ status: "ACTIVE", page_size: 100 }),
    });

    const employees = useMemo(
        () => employeesQuery.data?.results ?? [],
        [employeesQuery.data?.results],
    );

    useEffect(() => {
        if (!selectedEmployeeId && employees[0]) {
            setSelectedEmployeeId(employees[0].id);
        }
    }, [employees, selectedEmployeeId]);

    const historyQuery = useQuery({
        queryKey: ["employee-attendance", selectedEmployeeId, monthKey],
        queryFn: () =>
            attendanceApi.getEmployeeAttendanceHistory(selectedEmployeeId, {
                month: monthKey,
                page_size: 40,
            }),
        enabled: Boolean(selectedEmployeeId),
    });

    const recordByDate = useMemo(() => {
        const map: Record<string, AttendanceRosterItem> = {};
        for (const r of historyQuery.data?.results ?? []) {
            map[r.attendance_date] = r;
        }
        return map;
    }, [historyQuery.data?.results]);

    const calendarCells = useMemo(() => {
        const [y, m] = monthKey.split("-").map(Number);
        const year = y ?? 2026;
        const monthIndex = (m ?? 1) - 1;
        const firstWeekday = new Date(year, monthIndex, 1).getDay();
        const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

        const cells: ({ day: number; iso: string } | null)[] = [];
        for (let i = 0; i < firstWeekday; i++) cells.push(null);
        for (let d = 1; d <= daysInMonth; d++) {
            cells.push({
                day: d,
                iso: `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
            });
        }
        return cells;
    }, [monthKey]);

    const selectedRecord = selectedDayIso ? recordByDate[selectedDayIso] : undefined;
    const summary = historyQuery.data?.summary;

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
            >
                <AppHeader
                    title="Attendance Calendar"
                    subtitle={
                        historyQuery.data
                            ? `${historyQuery.data.employee.full_name} · ${historyQuery.data.company_timezone}`
                            : "Monthly attendance overview"
                    }
                    showBack
                    onBackPress={() => router.back()}
                />

                {/* Employee Selector */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                >
                    {employees.map((emp) => {
                        const active = emp.id === selectedEmployeeId;
                        return (
                            <TouchableOpacity
                                key={emp.id}
                                onPress={() => setSelectedEmployeeId(emp.id)}
                                style={{
                                    paddingHorizontal: 13,
                                    paddingVertical: 7,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: active ? colors.primary : colors.surface,
                                    borderWidth: 1,
                                    borderColor: active ? colors.primary : colors.borderSubtle,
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
                                    {emp.full_name}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                {/* Month Switcher */}
                <View
                    className="mt-3 flex-row items-center justify-between px-2 py-2"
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
                    <TouchableOpacity
                        onPress={() => setMonthKey((m) => shiftMonth(m, -1))}
                        style={{
                            width: 36,
                            height: 36,
                            borderRadius: borderRadius.sm,
                            backgroundColor: colors.surfaceMuted,
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Ionicons name="chevron-back" size={iconSizes.sm} color={colors.textMain} />
                    </TouchableOpacity>
                    <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                        {formatMonthTitle(monthKey)}
                    </Text>
                    <TouchableOpacity
                        onPress={() => setMonthKey((m) => shiftMonth(m, 1))}
                        style={{
                            width: 36,
                            height: 36,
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

                {historyQuery.isLoading ? (
                    <View className="mt-4">
                        <LoadingState count={3} />
                    </View>
                ) : historyQuery.error ? (
                    <View className="mt-4">
                        <ErrorState
                            message="Could not load attendance calendar."
                            onRetry={() => void historyQuery.refetch()}
                        />
                    </View>
                ) : (
                    <>
                        {/* Monthly Summary Strip */}
                        {summary ? (
                            <View className="mt-3 flex-row gap-2">
                                {[
                                    {
                                        label: "Present",
                                        val: summary.present,
                                        bg: "#E8F8F0",
                                        fg: "#1B8A56",
                                    },
                                    {
                                        label: "Half Day",
                                        val: summary.half_day,
                                        bg: "#FFF6E5",
                                        fg: "#A87414",
                                    },
                                    {
                                        label: "Absent",
                                        val: summary.absent,
                                        bg: "#FDECEF",
                                        fg: "#C23B48",
                                    },
                                    {
                                        label: "Leave/Off",
                                        val: summary.leave + summary.holiday + summary.weekly_off,
                                        bg: "#EAF2FF",
                                        fg: "#2563C9",
                                    },
                                ].map((item) => (
                                    <View
                                        key={item.label}
                                        className="flex-1 items-center py-2.5"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: item.bg,
                                        }}
                                    >
                                        <Text style={[typography.cardTitle, { color: item.fg }]}>
                                            {item.val}
                                        </Text>
                                        <Text style={[typography.micro, { color: item.fg }]}>
                                            {item.label}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        ) : null}

                        {/* Calendar Grid */}
                        <View
                            className="mt-3.5 p-3"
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
                            <View className="mb-2 flex-row">
                                {WEEKDAYS.map((wd) => (
                                    <View key={wd} className="flex-1 items-center">
                                        <Text
                                            style={[
                                                typography.micro,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            {wd}
                                        </Text>
                                    </View>
                                ))}
                            </View>

                            <View className="flex-row flex-wrap">
                                {calendarCells.map((cell, idx) => {
                                    if (!cell) {
                                        return (
                                            <View
                                                key={`empty-${idx}`}
                                                style={{ width: "14.285%", height: 46 }}
                                            />
                                        );
                                    }
                                    const rec = recordByDate[cell.iso];
                                    const meta = rec ? ATTENDANCE_STATUS_META[rec.status] : null;
                                    const isSelected = selectedDayIso === cell.iso;

                                    return (
                                        <TouchableOpacity
                                            key={cell.iso}
                                            onPress={() => setSelectedDayIso(cell.iso)}
                                            activeOpacity={0.75}
                                            style={{
                                                width: "14.285%",
                                                height: 46,
                                                alignItems: "center",
                                                justifyContent: "center",
                                                borderRadius: borderRadius.sm,
                                                backgroundColor: isSelected
                                                    ? colors.primarySoft
                                                    : "transparent",
                                                borderWidth: isSelected ? 1.2 : 0,
                                                borderColor: colors.primary,
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    {
                                                        color: colors.textMain,
                                                        fontWeight: isSelected ? "700" : "500",
                                                    },
                                                ]}
                                            >
                                                {cell.day}
                                            </Text>
                                            {meta ? (
                                                <View
                                                    style={{
                                                        width: 7,
                                                        height: 7,
                                                        borderRadius: 4,
                                                        backgroundColor: meta.dotColor,
                                                        marginTop: 2,
                                                    }}
                                                />
                                            ) : null}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        {/* Selected Day Card */}
                        {selectedDayIso ? (
                            <View
                                className="mt-4 gap-2.5 p-4"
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
                                    <Text
                                        style={[typography.cardTitle, { color: colors.textMain }]}
                                    >
                                        {selectedDayIso}
                                    </Text>
                                    <StatusBadge
                                        label={
                                            selectedRecord
                                                ? ATTENDANCE_STATUS_META[selectedRecord.status]
                                                      .label
                                                : "Not Marked"
                                        }
                                        tone={selectedRecord ? "success" : "primary"}
                                    />
                                </View>

                                {selectedRecord ? (
                                    <>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            {selectedRecord.branch_name} ·{" "}
                                            {selectedRecord.check_in_display ?? "--"} →{" "}
                                            {selectedRecord.check_out_display ?? "--"} ·{" "}
                                            {formatWorkedMinutes(selectedRecord.worked_minutes)}
                                        </Text>
                                        <PrimaryButton
                                            label="View Details / Correct"
                                            onPress={() => {
                                                if (selectedRecord.id) {
                                                    router.push({
                                                        pathname: "/attendance/[id]",
                                                        params: { id: selectedRecord.id },
                                                    });
                                                }
                                            }}
                                        />
                                    </>
                                ) : (
                                    <PrimaryButton
                                        label="Mark Attendance for This Date"
                                        onPress={() =>
                                            router.push({
                                                pathname: "/attendance/manual",
                                                params: {
                                                    employeeId: selectedEmployeeId,
                                                    date: selectedDayIso,
                                                },
                                            })
                                        }
                                    />
                                )}
                            </View>
                        ) : null}
                    </>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}
