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
    locationLabel?: string;
    onPress?: () => void;
    onMapPress?: () => void;
}

export function AttendanceCard({
    employeeName,
    branchName,
    statusLabel,
    statusTone,
    checkInTime,
    checkOutTime,
    workedDuration,
    locationLabel,
    onPress,
    onMapPress,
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

            {locationLabel ? (
                <View className="mt-3 flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center gap-1.5 pr-2">
                        <Ionicons name="location" size={iconSizes.xs} color={colors.primary} />
                        <Text
                            style={[typography.caption, { color: colors.textSecondary }]}
                            numberOfLines={1}
                        >
                            {locationLabel}
                        </Text>
                    </View>
                    {onMapPress ? (
                        <TouchableOpacity
                            onPress={onMapPress}
                            activeOpacity={0.78}
                            className="flex-row items-center gap-1 px-2.5 py-1"
                            style={{
                                borderRadius: borderRadius.pill,
                                backgroundColor: colors.primarySoft,
                            }}
                        >
                            <Ionicons
                                name="map-outline"
                                size={iconSizes.xs}
                                color={colors.primary}
                            />
                            <Text style={[typography.micro, { color: colors.primary }]}>
                                Google Maps
                            </Text>
                        </TouchableOpacity>
                    ) : null}
                </View>
            ) : null}
        </TouchableOpacity>
    );
}
