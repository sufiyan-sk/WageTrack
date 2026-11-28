import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { StatusBadge, type BadgeTone } from "./StatusBadge";
import type { AttendanceStatus, QuickAttendanceEmployee } from "@/features/attendance/types";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface QuickAttendanceRowProps {
    employee: QuickAttendanceEmployee;
    isMarking: boolean;
    onPressRow: (employee: QuickAttendanceEmployee) => void;
    onQuickMarkPresent: (employee: QuickAttendanceEmployee) => void;
}

const STATUS_META: Record<AttendanceStatus, { label: string; tone: BadgeTone; dotColor: string }> =
    {
        PRESENT: { label: "Present", tone: "success", dotColor: colors.success },
        HALF_DAY: { label: "Half Day", tone: "warning", dotColor: colors.warning },
        ABSENT: { label: "Absent", tone: "danger", dotColor: colors.danger },
        LEAVE: { label: "Leave", tone: "info", dotColor: colors.info },
        UNMARKED: { label: "Unmarked", tone: "primary", dotColor: colors.primaryLight },
    };

export function QuickAttendanceRow({
    employee,
    isMarking,
    onPressRow,
    onQuickMarkPresent,
}: QuickAttendanceRowProps) {
    const meta = STATUS_META[employee.status];
    const isUnmarked = employee.status === "UNMARKED";

    return (
        <TouchableOpacity
            onPress={() => onPressRow(employee)}
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel={`${employee.employeeName}, ${employee.branchName}, status ${meta.label}`}
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    borderWidth: 1,
                    borderColor: isUnmarked ? "#DCD5FA" : colors.borderSubtle,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                },
            ]}
        >
            <View className="flex-row items-center justify-between gap-2.5">
                <View className="flex-1 flex-row items-center gap-3">
                    <EmployeeAvatar
                        name={employee.employeeName}
                        size="md"
                        statusColor={meta.dotColor}
                        {...(employee.avatarUri ? { imageUri: employee.avatarUri } : {})}
                    />

                    <View className="flex-1">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain }]}
                            numberOfLines={1}
                        >
                            {employee.employeeName}
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 1 },
                            ]}
                            numberOfLines={1}
                        >
                            {employee.branchName}
                            {employee.checkInTime ? ` · In ${employee.checkInTime}` : ""}
                        </Text>
                        <View className="mt-1.5 flex-row items-center gap-2">
                            <StatusBadge label={meta.label} tone={meta.tone} size="sm" />
                            {employee.location ? (
                                <View className="flex-row items-center gap-0.5">
                                    <Ionicons
                                        name="location-outline"
                                        size={iconSizes.xs}
                                        color={colors.primary}
                                    />
                                    <Text style={[typography.micro, { color: colors.primary }]}>
                                        GPS
                                    </Text>
                                </View>
                            ) : null}
                        </View>
                    </View>
                </View>

                {isUnmarked ? (
                    <TouchableOpacity
                        onPress={() => onQuickMarkPresent(employee)}
                        disabled={isMarking}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${employee.employeeName} Present`}
                        accessibilityState={{ busy: isMarking, disabled: isMarking }}
                        style={{
                            minWidth: 96,
                            minHeight: 42,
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
