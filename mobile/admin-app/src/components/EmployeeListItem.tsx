import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { StatusBadge, type BadgeTone } from "./StatusBadge";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface EmployeeListItemProps {
    name: string;
    role: string;
    branchSummary: string;
    rateLabel: string;
    outstandingLabel?: string;
    statusLabel: string;
    statusTone?: BadgeTone;
    avatarUri?: string;
    avatarStatusColor?: string;
    onPress?: () => void;
}

export function EmployeeListItem({
    name,
    role,
    branchSummary,
    rateLabel,
    outstandingLabel,
    statusLabel,
    statusTone = "success",
    avatarUri,
    avatarStatusColor,
    onPress,
}: EmployeeListItemProps) {
    return (
        <TouchableOpacity
            onPress={onPress}
            disabled={!onPress}
            activeOpacity={0.85}
            accessibilityRole={onPress ? "button" : "none"}
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    padding: 14,
                },
            ]}
        >
            <View className="flex-row items-center gap-3">
                <EmployeeAvatar
                    name={name}
                    size="md"
                    {...(avatarUri ? { imageUri: avatarUri } : {})}
                    {...(avatarStatusColor ? { statusColor: avatarStatusColor } : {})}
                />

                <View className="flex-1">
                    <View className="flex-row items-center justify-between gap-2">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain, flex: 1 }]}
                            numberOfLines={1}
                        >
                            {name}
                        </Text>
                        <Text style={[typography.cardTitle, { color: colors.primaryDark }]}>
                            {rateLabel}
                        </Text>
                    </View>

                    <View className="mt-1 flex-row items-center justify-between gap-2">
                        <Text
                            style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}
                            numberOfLines={1}
                        >
                            {role} · {branchSummary}
                        </Text>
                        {outstandingLabel ? (
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.danger, fontWeight: "600" },
                                ]}
                            >
                                {outstandingLabel}
                            </Text>
                        ) : null}
                    </View>

                    <View className="mt-2.5 flex-row items-center justify-between">
                        <StatusBadge label={statusLabel} tone={statusTone} />
                        {onPress ? (
                            <View className="flex-row items-center gap-1">
                                <Text style={[typography.micro, { color: colors.primary }]}>
                                    View
                                </Text>
                                <Ionicons
                                    name="chevron-forward"
                                    size={iconSizes.xs}
                                    color={colors.primary}
                                />
                            </View>
                        ) : null}
                    </View>
                </View>
            </View>
        </TouchableOpacity>
    );
}
