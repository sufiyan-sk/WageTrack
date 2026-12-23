import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { EmployeeAvatar } from "./EmployeeAvatar";
import { iconSizes, shadows, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface HeaderAction {
    icon: IconName;
    onPress: () => void;
    accessibilityLabel: string;
    hasBadge?: boolean;
}

export interface AppHeaderProps {
    title: string;
    subtitle?: string;
    showBack?: boolean;
    onBackPress?: () => void;
    avatarName?: string;
    avatarImageUri?: string | null;
    avatarStatusColor?: string;
    onAvatarPress?: () => void;
    actions?: HeaderAction[];
}

export function AppHeader({
    title,
    subtitle,
    showBack = false,
    onBackPress,
    avatarName,
    avatarImageUri,
    avatarStatusColor,
    onAvatarPress,
    actions = [],
}: AppHeaderProps) {
    const { colors } = useTheme();
    const avatarElement = avatarName ? (
        <EmployeeAvatar
            name={avatarName}
            {...(avatarImageUri ? { imageUri: avatarImageUri } : {})}
            size="md"
            {...(avatarStatusColor ? { statusColor: avatarStatusColor } : {})}
        />
    ) : null;

    return (
        <View className="flex-row items-center justify-between py-3">
            <View className="flex-1 flex-row items-center gap-3 pr-2">
                {showBack && onBackPress ? (
                    <TouchableOpacity
                        onPress={onBackPress}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                        style={[
                            shadows.card,
                            {
                                width: 40,
                                height: 40,
                                borderRadius: 20,
                                backgroundColor: colors.surface,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                                alignItems: "center",
                                justifyContent: "center",
                            },
                        ]}
                    >
                        <Ionicons name="arrow-back" size={iconSizes.md} color={colors.textMain} />
                    </TouchableOpacity>
                ) : avatarElement ? (
                    onAvatarPress ? (
                        <TouchableOpacity
                            onPress={onAvatarPress}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel="Open admin profile and settings"
                        >
                            {avatarElement}
                        </TouchableOpacity>
                    ) : (
                        avatarElement
                    )
                ) : null}

                <View className="flex-1">
                    <Text
                        style={[typography.pageTitle, { color: colors.textMain }]}
                        numberOfLines={1}
                    >
                        {title}
                    </Text>
                    {subtitle ? (
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                            numberOfLines={1}
                        >
                            {subtitle}
                        </Text>
                    ) : null}
                </View>
            </View>

            {actions.length > 0 ? (
                <View className="flex-row items-center gap-2">
                    {actions.map((action, index) => (
                        <TouchableOpacity
                            key={`${action.icon}-${index}`}
                            onPress={action.onPress}
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel={action.accessibilityLabel}
                            style={{
                                width: 40,
                                height: 40,
                                borderRadius: 20,
                                backgroundColor: colors.primarySoft,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Ionicons
                                name={action.icon}
                                size={iconSizes.md}
                                color={colors.primaryDark}
                            />
                            {action.hasBadge ? (
                                <View
                                    style={{
                                        position: "absolute",
                                        top: 8,
                                        right: 9,
                                        width: 8,
                                        height: 8,
                                        borderRadius: 4,
                                        backgroundColor: colors.danger,
                                        borderWidth: 1.5,
                                        borderColor: colors.surface,
                                    }}
                                />
                            ) : null}
                        </TouchableOpacity>
                    ))}
                </View>
            ) : null}
        </View>
    );
}
