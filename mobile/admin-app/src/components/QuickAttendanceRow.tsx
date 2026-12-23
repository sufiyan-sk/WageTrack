import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

import { formatWorkedMinutes } from "@/features/attendance/attendanceApi";
import { ATTENDANCE_STATUS_META, type AttendanceRosterItem } from "@/features/attendance/types";
import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { StatusBadge, type BadgeTone } from "./StatusBadge";

export interface QuickAttendanceRowProps {
    employee: AttendanceRosterItem;
    isMarking: boolean;
    onPressRow: (employee: AttendanceRosterItem) => void;
    onQuickMarkPresent: (employee: AttendanceRosterItem) => void;
}

const STATUS_TONE: Record<AttendanceRosterItem["status"], BadgeTone> = {
    PRESENT: "success",
    HALF_DAY: "warning",
    ABSENT: "danger",
    LEAVE: "info",
    HOLIDAY: "primary",
    WEEKLY_OFF: "neutral",
    NOT_MARKED: "primary",
};

export function QuickAttendanceRow({
    employee,
    isMarking,
    onPressRow,
    onQuickMarkPresent,
}: QuickAttendanceRowProps) {
    const { colors } = useTheme();
    const meta = ATTENDANCE_STATUS_META[employee.status];
    const isNotMarked = employee.status === "NOT_MARKED";

    return (
        <TouchableOpacity
            onPress={() => onPressRow(employee)}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel={`${employee.employee_name}, ${employee.branch_name}, status ${meta.label}`}
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    borderWidth: 1,
                    borderColor: isNotMarked ? colors.primaryBorderSoft : colors.borderSubtle,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                },
            ]}
        >
            <View className="flex-row items-center justify-between gap-2.5">
                <View className="min-w-0 flex-1 flex-row items-center gap-3">
                    <EmployeeAvatar
                        name={employee.employee_name}
                        size="md"
                        statusColor={meta.dotColor}
                        {...(employee.profile_photo_url
                            ? { imageUri: employee.profile_photo_url }
                            : {})}
                    />

                    <View className="min-w-0 flex-1">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain }]}
                            numberOfLines={1}
                        >
                            {employee.employee_name}
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 1 },
                            ]}
                            numberOfLines={1}
                        >
                            {employee.employee_code} · {employee.branch_name}
                            {employee.check_in_display ? ` · In ${employee.check_in_display}` : ""}
                        </Text>
                        <View className="mt-1.5 flex-row flex-wrap items-center gap-2">
                            <StatusBadge
                                label={meta.label}
                                tone={STATUS_TONE[employee.status]}
                                size="sm"
                            />
                            {employee.worked_minutes > 0 ? (
                                <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                    {formatWorkedMinutes(employee.worked_minutes)}
                                </Text>
                            ) : null}
                            {employee.is_overnight ? (
                                <Text style={[typography.micro, { color: colors.primary }]}>
                                    Overnight
                                </Text>
                            ) : null}
                        </View>
                    </View>
                </View>

                {isNotMarked ? (
                    <TouchableOpacity
                        onPress={() => onQuickMarkPresent(employee)}
                        disabled={isMarking}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${employee.employee_name} Present`}
                        accessibilityState={{ busy: isMarking, disabled: isMarking }}
                        style={{
                            minWidth: 94,
                            minHeight: 40,
                            borderRadius: borderRadius.md,
                            backgroundColor: colors.success,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 12,
                            gap: 5,
                            opacity: isMarking ? 0.78 : 1,
                        }}
                    >
                        {isMarking ? (
                            <ActivityIndicator size="small" color={colors.textOnPrimary} />
                        ) : (
                            <>
                                <Ionicons
                                    name="checkmark"
                                    size={iconSizes.sm}
                                    color={colors.textOnPrimary}
                                />
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textOnPrimary, fontWeight: "700" },
                                    ]}
                                >
                                    Present
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                ) : (
                    <View
                        className="items-center justify-center"
                        style={{
                            width: 34,
                            height: 34,
                            borderRadius: 17,
                            backgroundColor: colors.surfaceMuted,
                        }}
                    >
                        <Ionicons
                            name="chevron-forward"
                            size={iconSizes.sm}
                            color={colors.textSecondary}
                        />
                    </View>
                )}
            </View>
        </TouchableOpacity>
    );
}
