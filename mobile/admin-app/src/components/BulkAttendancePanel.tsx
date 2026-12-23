import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Switch, Text, TouchableOpacity, View } from "react-native";

import { attendanceApi } from "@/features/attendance/attendanceApi";
import { ATTENDANCE_STATUS_META, type AttendanceStatus } from "@/features/attendance/types";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

import { DatePickerField } from "./DatePickerField";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { FormInput } from "./FormInput";
import { LoadingState } from "./LoadingState";
import { PrimaryButton } from "./PrimaryButton";
import { StatusBadge } from "./StatusBadge";

const BULK_STATUSES: AttendanceStatus[] = [
    "PRESENT",
    "HALF_DAY",
    "ABSENT",
    "LEAVE",
    "HOLIDAY",
    "WEEKLY_OFF",
];

export interface BulkAttendancePanelProps {
    attendanceDate: string;
    onChangeDate: (isoDate: string) => void;
    onBackPress?: () => void;
}

export function BulkAttendancePanel({
    attendanceDate,
    onChangeDate,
    onBackPress,
}: BulkAttendancePanelProps) {
    const { colors } = useTheme();
    const queryClient = useQueryClient();

    const [bulkStatus, setBulkStatus] = useState<AttendanceStatus>("PRESENT");
    const [checkInTime, setCheckInTime] = useState("09:00");
    const [checkOutTime, setCheckOutTime] = useState("18:00");
    const [breakMinutes, setBreakMinutes] = useState("30");
    const [isOvernight, setIsOvernight] = useState(false);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    const rosterQuery = useQuery({
        queryKey: ["attendance", "bulk-roster", attendanceDate],
        queryFn: () => attendanceApi.listDailyAttendance({ date: attendanceDate, page_size: 100 }),
        enabled: /^\d{4}-\d{2}-\d{2}$/.test(attendanceDate),
    });

    const unmarkedRows = useMemo(
        () => (rosterQuery.data?.results ?? []).filter((r) => r.status === "NOT_MARKED"),
        [rosterQuery.data],
    );
    const alreadyMarkedCount = useMemo(
        () => (rosterQuery.data?.results ?? []).filter((r) => r.status !== "NOT_MARKED").length,
        [rosterQuery.data],
    );

    useEffect(() => {
        setSelectedIds(unmarkedRows.map((r) => r.employee_id));
    }, [unmarkedRows]);

    const toggleId = (id: string) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
        );
    };

    const bulkMutation = useMutation({
        mutationFn: () => {
            const includeTimes = bulkStatus === "PRESENT" || bulkStatus === "HALF_DAY";
            return attendanceApi.bulkMarkAttendance({
                attendance_date: attendanceDate,
                items: unmarkedRows
                    .filter((r) => selectedIds.includes(r.employee_id))
                    .map((r) => ({
                        employee_id: r.employee_id,
                        branch_id: r.branch_id,
                        status: bulkStatus,
                        ...(includeTimes
                            ? {
                                  ...(checkInTime.trim()
                                      ? { check_in_time: checkInTime.trim() }
                                      : {}),
                                  ...(checkOutTime.trim()
                                      ? { check_out_time: checkOutTime.trim() }
                                      : {}),
                                  break_minutes: Math.max(0, Number(breakMinutes) || 0),
                                  is_overnight: isOvernight,
                              }
                            : {}),
                    })),
            });
        },
        onSuccess: async (res) => {
            setFeedback({
                tone: "success",
                text: `Marked ${res.affected_count} employee(s) as ${ATTENDANCE_STATUS_META[bulkStatus].label}.`,
            });
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["employee-attendance"] }),
                queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
            ]);
        },
        onError: (err) => {
            setFeedback({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Bulk attendance mark failed.",
            });
        },
    });

    const showTimeInputs = bulkStatus === "PRESENT" || bulkStatus === "HALF_DAY";

    return (
        <View>
            <View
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
                <DatePickerField
                    label="Attendance Date *"
                    value={attendanceDate}
                    onChange={onChangeDate}
                    modalTitle="Select Bulk Attendance Date"
                />

                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Target Status
                </Text>
                <View className="flex-row flex-wrap gap-2">
                    {BULK_STATUSES.map((st) => {
                        const meta = ATTENDANCE_STATUS_META[st];
                        const active = bulkStatus === st;
                        return (
                            <TouchableOpacity
                                key={st}
                                onPress={() => setBulkStatus(st)}
                                style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 7,
                                    borderRadius: borderRadius.md,
                                    backgroundColor: active ? meta.bgColor : colors.surfaceMuted,
                                    borderWidth: 1.5,
                                    borderColor: active ? meta.dotColor : colors.borderSubtle,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color: active ? meta.textColor : colors.textSecondary,
                                            fontWeight: active ? "700" : "500",
                                        },
                                    ]}
                                >
                                    {meta.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {showTimeInputs ? (
                    <>
                        <View className="flex-row gap-3">
                            <View className="min-w-0 flex-1">
                                <FormInput
                                    label="Check-In"
                                    value={checkInTime}
                                    onChangeText={setCheckInTime}
                                    autoCapitalize="none"
                                />
                            </View>
                            <View className="min-w-0 flex-1">
                                <FormInput
                                    label="Check-Out"
                                    value={checkOutTime}
                                    onChangeText={setCheckOutTime}
                                    autoCapitalize="none"
                                />
                            </View>
                        </View>
                        <View className="flex-row gap-3">
                            <View className="min-w-0 flex-1">
                                <FormInput
                                    label="Break (mins)"
                                    value={breakMinutes}
                                    onChangeText={setBreakMinutes}
                                    keyboardType="number-pad"
                                />
                            </View>
                            <View className="flex-1 flex-row items-center justify-between pt-5">
                                <Text style={[typography.caption, { color: colors.textMain }]}>
                                    Overnight
                                </Text>
                                <Switch
                                    value={isOvernight}
                                    onValueChange={setIsOvernight}
                                    trackColor={{
                                        false: colors.borderDefault,
                                        true: colors.primaryLight,
                                    }}
                                    thumbColor={isOvernight ? colors.primary : colors.surface}
                                />
                            </View>
                        </View>
                    </>
                ) : null}
            </View>

            {feedback ? (
                <View
                    className="mt-4 p-3"
                    style={{
                        borderRadius: borderRadius.md,
                        backgroundColor:
                            feedback.tone === "success" ? colors.successSoft : colors.dangerSoft,
                    }}
                >
                    <Text
                        style={[
                            typography.caption,
                            {
                                color: feedback.tone === "success" ? colors.successText : colors.danger,
                            },
                        ]}
                    >
                        {feedback.text}
                    </Text>
                </View>
            ) : null}

            <View className="mt-4 flex-row items-center justify-between">
                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                    Not Marked ({unmarkedRows.length})
                </Text>
                <TouchableOpacity
                    onPress={() =>
                        setSelectedIds(
                            selectedIds.length === unmarkedRows.length
                                ? []
                                : unmarkedRows.map((r) => r.employee_id),
                        )
                    }
                >
                    <Text
                        style={[typography.caption, { color: colors.primary, fontWeight: "700" }]}
                    >
                        {selectedIds.length === unmarkedRows.length
                            ? "Clear Selection"
                            : "Select All"}
                    </Text>
                </TouchableOpacity>
            </View>

            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                {alreadyMarkedCount} already-marked record(s) are locked from bulk overwrite.
            </Text>

            <View className="mt-3 gap-2.5">
                {rosterQuery.isLoading ? (
                    <LoadingState count={3} />
                ) : rosterQuery.error ? (
                    <ErrorState
                        message="Could not load employees for this date."
                        onRetry={() => void rosterQuery.refetch()}
                    />
                ) : unmarkedRows.length === 0 ? (
                    <EmptyState
                        icon="checkmark-done-circle-outline"
                        title="All employees already marked"
                        message="There are no NOT_MARKED employees left on this date."
                        actionLabel="Back to Attendance"
                        onActionPress={onBackPress ?? (() => router.back())}
                    />
                ) : (
                    <>
                        {unmarkedRows.map((row) => {
                            const checked = selectedIds.includes(row.employee_id);
                            return (
                                <TouchableOpacity
                                    key={row.employee_id}
                                    onPress={() => toggleId(row.employee_id)}
                                    activeOpacity={0.8}
                                    className="flex-row items-center justify-between p-3.5"
                                    style={[
                                        shadows.card,
                                        {
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.lg,
                                            borderWidth: 1.5,
                                            borderColor: checked
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        },
                                    ]}
                                >
                                    <View className="flex-1 pr-3">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.textMain },
                                            ]}
                                        >
                                            {row.employee_name}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            {row.employee_code} · {row.branch_name}
                                        </Text>
                                    </View>
                                    <View className="flex-row items-center gap-2">
                                        <StatusBadge label="Not Marked" tone="primary" size="sm" />
                                        <Ionicons
                                            name={checked ? "checkbox" : "square-outline"}
                                            size={iconSizes.md}
                                            color={checked ? colors.primary : colors.textSecondary}
                                        />
                                    </View>
                                </TouchableOpacity>
                            );
                        })}

                        <View className="mt-3">
                            <PrimaryButton
                                label={`Mark ${selectedIds.length} Selected as ${ATTENDANCE_STATUS_META[bulkStatus].label}`}
                                icon="checkmark-done-outline"
                                disabled={selectedIds.length === 0}
                                loading={bulkMutation.isPending}
                                onPress={() => {
                                    setFeedback(null);
                                    bulkMutation.mutate();
                                }}
                            />
                        </View>
                    </>
                )}
            </View>
        </View>
    );
}
