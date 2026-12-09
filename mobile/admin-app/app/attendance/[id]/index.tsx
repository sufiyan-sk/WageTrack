import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    EmployeeAvatar,
    ErrorState,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
    type BadgeTone,
} from "@/components";
import { attendanceApi, formatWorkedMinutes } from "@/features/attendance/attendanceApi";
import { ATTENDANCE_STATUS_META, type AttendanceStatus } from "@/features/attendance/types";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const STATUS_TONE: Record<AttendanceStatus, BadgeTone> = {
    PRESENT: "success",
    HALF_DAY: "warning",
    ABSENT: "danger",
    LEAVE: "info",
    HOLIDAY: "primary",
    WEEKLY_OFF: "neutral",
    NOT_MARKED: "primary",
};

export default function AttendanceDetailScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const attendanceId = typeof params.id === "string" ? params.id : "";

    const detailQuery = useQuery({
        queryKey: ["attendance", "detail", attendanceId],
        queryFn: () => attendanceApi.getAttendanceDetail(attendanceId),
        enabled: Boolean(attendanceId),
    });

    const record = detailQuery.data;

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
                refreshControl={
                    <RefreshControl
                        refreshing={detailQuery.isRefetching}
                        onRefresh={() => void detailQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Attendance Details"
                    subtitle={
                        record
                            ? `${record.attendance_date} · ${record.company_timezone}`
                            : "Loading record..."
                    }
                    showBack
                    onBackPress={() => router.back()}
                    actions={
                        record
                            ? [
                                  {
                                      icon: "create-outline",
                                      accessibilityLabel: "Correct attendance",
                                      onPress: () =>
                                          router.push({
                                              pathname: "/attendance/[id]/correct",
                                              params: { id: record.id },
                                          }),
                                  },
                              ]
                            : []
                    }
                />

                {detailQuery.isLoading ? (
                    <LoadingState count={4} />
                ) : detailQuery.error || !record ? (
                    <ErrorState
                        title="Could not load attendance record"
                        message={
                            detailQuery.error instanceof ApiClientError
                                ? detailQuery.error.message
                                : "Check your connection and retry."
                        }
                        onRetry={() => void detailQuery.refetch()}
                    />
                ) : (
                    <View className="gap-4">
                        {/* Employee & Status Card */}
                        <View
                            className="p-4"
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
                            <View className="flex-row items-center justify-between gap-3">
                                <View className="min-w-0 flex-1 flex-row items-center gap-3">
                                    <EmployeeAvatar
                                        name={record.employee_name}
                                        size="lg"
                                        statusColor={ATTENDANCE_STATUS_META[record.status].dotColor}
                                        {...(record.profile_photo_url
                                            ? { imageUri: record.profile_photo_url }
                                            : {})}
                                    />
                                    <View className="min-w-0 flex-1">
                                        <Text
                                            style={[
                                                typography.sectionTitle,
                                                { color: colors.textMain },
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {record.employee_name}
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary, marginTop: 2 },
                                            ]}
                                        >
                                            {record.employee_code} · {record.branch_name}
                                        </Text>
                                    </View>
                                </View>
                                <StatusBadge
                                    label={ATTENDANCE_STATUS_META[record.status].label}
                                    tone={STATUS_TONE[record.status]}
                                />
                            </View>

                            {/* Timestamps & Hours Grid */}
                            <View
                                className="mt-4 flex-row justify-between pt-3"
                                style={{
                                    borderTopWidth: 1,
                                    borderTopColor: colors.borderSubtle,
                                }}
                            >
                                <View className="flex-1">
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        CHECK IN ({record.company_timezone})
                                    </Text>
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.textMain, marginTop: 2 },
                                        ]}
                                    >
                                        {record.check_in_display ?? "--"}
                                    </Text>
                                </View>
                                <View className="flex-1">
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        CHECK OUT
                                    </Text>
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.textMain, marginTop: 2 },
                                        ]}
                                    >
                                        {record.check_out_display ?? "--"}
                                        {record.is_overnight ? " (+1d)" : ""}
                                    </Text>
                                </View>
                                <View className="flex-1 items-end">
                                    <Text
                                        style={[typography.micro, { color: colors.textSecondary }]}
                                    >
                                        WORKED
                                    </Text>
                                    <Text
                                        style={[
                                            typography.cardTitle,
                                            { color: colors.primaryDark, marginTop: 2 },
                                        ]}
                                    >
                                        {formatWorkedMinutes(record.worked_minutes)}
                                    </Text>
                                </View>
                            </View>

                            <View className="mt-3 flex-row flex-wrap items-center gap-3">
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Break:{" "}
                                    <Text style={{ color: colors.textMain }}>
                                        {record.break_minutes}m
                                    </Text>
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Overtime:{" "}
                                    <Text style={{ color: colors.textMain }}>
                                        {formatWorkedMinutes(record.overtime_minutes)}
                                    </Text>
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Version:{" "}
                                    <Text style={{ color: colors.textMain }}>
                                        v{record.version}
                                    </Text>
                                </Text>
                            </View>

                            {record.check_in_at ? (
                                <Text
                                    style={[
                                        typography.micro,
                                        { color: colors.textSecondary, marginTop: 6 },
                                    ]}
                                >
                                    UTC Stored: {record.check_in_at}
                                    {record.check_out_at ? ` → ${record.check_out_at}` : ""}
                                </Text>
                            ) : null}

                            {record.notes ? (
                                <View
                                    className="mt-3 p-2.5"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: colors.surfaceMuted,
                                    }}
                                >
                                    <Text style={[typography.caption, { color: colors.textMain }]}>
                                        Notes: {record.notes}
                                    </Text>
                                </View>
                            ) : null}
                        </View>

                        {/* Action Buttons */}
                        <View className="flex-row gap-3">
                            <View className="flex-1">
                                <SecondaryButton
                                    label="Calendar"
                                    icon="calendar-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/attendance/calendar",
                                            params: { employeeId: record.employee_id },
                                        })
                                    }
                                />
                            </View>
                            <View className="flex-1">
                                <PrimaryButton
                                    label="Edit / Correct"
                                    icon="create-outline"
                                    onPress={() =>
                                        router.push({
                                            pathname: "/attendance/[id]/correct",
                                            params: { id: record.id },
                                        })
                                    }
                                />
                            </View>
                        </View>

                        {/* Event History */}
                        <View
                            className="p-4"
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
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Attendance Event History ({record.events.length})
                            </Text>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textSecondary, marginTop: 2 },
                                ]}
                            >
                                Immutable log in UTC and {record.company_timezone}
                            </Text>

                            <View className="mt-3 gap-2.5">
                                {record.events.map((ev) => (
                                    <View
                                        key={ev.id}
                                        className="flex-row items-start gap-2.5 p-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: colors.surfaceMuted,
                                        }}
                                    >
                                        <Ionicons
                                            name={
                                                ev.event_type === "CHECK_IN"
                                                    ? "log-in-outline"
                                                    : ev.event_type === "CHECK_OUT"
                                                      ? "log-out-outline"
                                                      : ev.event_type === "CORRECTED"
                                                        ? "create-outline"
                                                        : "checkmark-circle-outline"
                                            }
                                            size={iconSizes.md}
                                            color={colors.primary}
                                        />
                                        <View className="flex-1">
                                            <View className="flex-row items-center justify-between">
                                                <Text
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {ev.event_type}
                                                </Text>
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.primaryDark,
                                                            fontWeight: "700",
                                                        },
                                                    ]}
                                                >
                                                    {ev.event_time_display ?? ""}
                                                </Text>
                                            </View>
                                            {ev.notes ? (
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            color: colors.textSecondary,
                                                            marginTop: 2,
                                                        },
                                                    ]}
                                                >
                                                    {ev.notes}
                                                </Text>
                                            ) : null}
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary, marginTop: 2 },
                                                ]}
                                            >
                                                {ev.recorded_by_name ?? "Admin"} · UTC:{" "}
                                                {ev.event_time}
                                            </Text>
                                        </View>
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* Correction Audit Logs */}
                        <View
                            className="p-4"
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
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Correction Audit Logs ({record.correction_logs.length})
                            </Text>

                            {record.correction_logs.length === 0 ? (
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginTop: 6 },
                                    ]}
                                >
                                    No corrections recorded on this attendance entry.
                                </Text>
                            ) : (
                                <View className="mt-3 gap-2.5">
                                    {record.correction_logs.map((log) => (
                                        <View
                                            key={log.id}
                                            className="p-3"
                                            style={{
                                                borderRadius: borderRadius.md,
                                                backgroundColor: colors.primarySoft,
                                                borderWidth: 1,
                                                borderColor: "#DCD5FA",
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    { color: colors.primaryDark },
                                                ]}
                                            >
                                                {String(log.previous_state.status ?? "")} →{" "}
                                                {String(log.new_state.status ?? "")}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMain, marginTop: 3 },
                                                ]}
                                            >
                                                Reason: {log.reason}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.textSecondary, marginTop: 2 },
                                                ]}
                                            >
                                                By {log.corrected_by_name ?? "Admin"} ·{" "}
                                                {log.created_at}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}
