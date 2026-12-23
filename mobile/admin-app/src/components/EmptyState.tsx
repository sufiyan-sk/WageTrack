import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Text, View } from "react-native";

import { SecondaryButton } from "./SecondaryButton";
import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface EmptyStateProps {
    title: string;
    message: string;
    icon?: IconName;
    actionLabel?: string;
    onActionPress?: () => void;
}

export function EmptyState({
    title,
    message,
    icon = "folder-open-outline",
    actionLabel,
    onActionPress,
}: EmptyStateProps) {
    const { colors } = useTheme();
    return (
        <View
            className="items-center px-6 py-8"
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
            <View
                className="items-center justify-center"
                style={{
                    width: 64,
                    height: 64,
                    borderRadius: borderRadius.pill,
                    backgroundColor: colors.primarySoft,
                }}
            >
                <Ionicons name={icon} size={iconSizes.xl} color={colors.primary} />
            </View>
            <Text
                style={[typography.sectionTitle, { color: colors.textMain, marginTop: 14 }]}
                className="text-center"
            >
                {title}
            </Text>
            <Text
                style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}
                className="text-center"
            >
                {message}
            </Text>
            {actionLabel && onActionPress ? (
                <View className="mt-5 w-full">
                    <SecondaryButton label={actionLabel} onPress={onActionPress} size="md" />
                </View>
            ) : null}
        </View>
    );
}
