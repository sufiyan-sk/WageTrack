import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { StatusBadge, type BadgeTone } from "./StatusBadge";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceCardProps {
    employeeName: string;
    branchName: string;
    statusLabel: string;
    statusTone: BadgeTone;
    checkInTime: string;
    checkOutTime: string;
    workedDuration: string;
    onPress?: () => void;
}

export function AttendanceCard({
    employeeName,
    branchName,
    statusLabel,
    statusTone,
    checkInTime,
    checkOutTime,
    workedDuration,
    onPress,
}: AttendanceCardProps) {
    return (
        <TouchableOpacity
            onPress={onPress}
            disabled={!onPress}
            activeOpacity={0.88}
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    padding: 15,
                },
            ]}
        >
            <View className="flex-row items-center justify-between gap-2">
                <View className="flex-1 flex-row items-center gap-3">
                    <EmployeeAvatar name={employeeName} size="md" />
                    <View className="flex-1">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain }]}
                            numberOfLines={1}
                        >
                            {employeeName}
                        </Text>
                        <View className="mt-0.5 flex-row items-center gap-1">
                            <Ionicons
                                name="business-outline"
                                size={iconSizes.xs}
                                color={colors.textSecondary}
                            />
                            <Text
                                style={[typography.caption, { color: colors.textSecondary }]}
                                numberOfLines={1}
                            >
                                {branchName}
                            </Text>
                        </View>
                    </View>
                </View>
                <StatusBadge label={statusLabel} tone={statusTone} />
            </View>

            <View
                className="mt-3.5 flex-row items-center justify-between px-3 py-2.5"
                style={{
                    backgroundColor: colors.surfaceMuted,
                    borderRadius: borderRadius.sm,
                }}
            >
                <View>
                    <Text style={[typography.micro, { color: colors.textSecondary }]}>IN TIME</Text>
                    <Text style={[typography.bodyMedium, { color: colors.textMain, marginTop: 2 }]}>
                        {checkInTime}
                    </Text>
                </View>
                <View>
                    <Text style={[typography.micro, { color: colors.textSecondary }]}>
                        OUT TIME
                    </Text>
                    <Text style={[typography.bodyMedium, { color: colors.textMain, marginTop: 2 }]}>
                        {checkOutTime}
                    </Text>
                </View>
                <View className="items-end">
                    <Text style={[typography.micro, { color: colors.textSecondary }]}>WORKED</Text>
                    <Text
                        style={[typography.bodyMedium, { color: colors.primaryDark, marginTop: 2 }]}
                    >
                        {workedDuration}
                    </Text>
                </View>
            </View>
        </TouchableOpacity>
    );
}
