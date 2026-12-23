import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

import { borderRadius, iconSizes, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface SecondaryButtonProps {
    label: string;
    onPress: () => void;
    icon?: IconName;
    loading?: boolean;
    disabled?: boolean;
    tone?: "neutral" | "lavender" | "danger";
    size?: "md" | "lg";
    fullWidth?: boolean;
    accessibilityLabel?: string;
}

export function SecondaryButton({
    label,
    onPress,
    icon,
    loading = false,
    disabled = false,
    tone = "lavender",
    size = "lg",
    fullWidth = true,
    accessibilityLabel,
}: SecondaryButtonProps) {
    const { colors } = useTheme();
    const isDisabled = disabled || loading;
    const height = size === "lg" ? 52 : 42;

    const palette =
        tone === "danger"
            ? {
                  bg: colors.dangerSoft,
                  border: colors.dangerBorderSoft,
                  text: colors.danger,
              }
            : tone === "neutral"
              ? {
                    bg: colors.surface,
                    border: colors.borderDefault,
                    text: colors.textMain,
                }
              : {
                    bg: colors.primarySoft,
                    border: colors.primaryBorderSoft,
                    text: colors.primary,
                };

    return (
        <TouchableOpacity
            onPress={onPress}
            disabled={isDisabled}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            style={{
                height,
                width: fullWidth ? "100%" : undefined,
                borderRadius: borderRadius.md,
                backgroundColor: palette.bg,
                borderWidth: 1,
                borderColor: palette.border,
                justifyContent: "center",
                paddingHorizontal: 16,
                opacity: isDisabled ? 0.55 : 1,
            }}
        >
            <View className="flex-row items-center justify-center gap-2">
                {loading ? (
                    <ActivityIndicator size="small" color={palette.text} />
                ) : (
                    <>
                        {icon ? (
                            <Ionicons name={icon} size={iconSizes.sm} color={palette.text} />
                        ) : null}
                        <Text style={[typography.cardTitle, { color: palette.text }]}>{label}</Text>
                    </>
                )}
            </View>
        </TouchableOpacity>
    );
}
