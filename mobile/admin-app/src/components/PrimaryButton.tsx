import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface PrimaryButtonProps {
    label: string;
    onPress: () => void;
    icon?: IconName;
    loading?: boolean;
    disabled?: boolean;
    size?: "md" | "lg";
    variant?: "gradient" | "solid" | "danger";
    shape?: "rounded" | "circular";
    fullWidth?: boolean;
    accessibilityLabel?: string;
}

export function PrimaryButton({
    label,
    onPress,
    icon,
    loading = false,
    disabled = false,
    size = "lg",
    variant = "gradient",
    shape = "rounded",
    fullWidth = true,
    accessibilityLabel,
}: PrimaryButtonProps) {
    const { colors, gradients } = useTheme();
    const isDisabled = disabled || loading;

    if (shape === "circular") {
        return (
            <View className="items-center justify-center">
                <View
                    style={{
                        width: 156,
                        height: 156,
                        borderRadius: 78,
                        backgroundColor: colors.haloOuter,
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <View
                        style={{
                            width: 124,
                            height: 124,
                            borderRadius: 62,
                            backgroundColor: colors.haloMiddle,
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <TouchableOpacity
                            onPress={onPress}
                            disabled={isDisabled}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={accessibilityLabel ?? label}
                            style={[
                                shadows.floating,
                                {
                                    width: 94,
                                    height: 94,
                                    borderRadius: 47,
                                    backgroundColor: colors.primary,
                                    opacity: isDisabled ? 0.6 : 1,
                                },
                            ]}
                        >
                            <View
                                style={{
                                    width: 94,
                                    height: 94,
                                    borderRadius: 47,
                                    overflow: "hidden",
                                }}
                            >
                                <LinearGradient
                                    colors={[...gradients.primaryButton.colors]}
                                    start={gradients.primaryButton.start}
                                    end={gradients.primaryButton.end}
                                    style={{
                                        width: 94,
                                        height: 94,
                                        borderRadius: 47,
                                        alignItems: "center",
                                        justifyContent: "center",
                                        paddingHorizontal: 8,
                                    }}
                                >
                                    {loading ? (
                                        <ActivityIndicator color={colors.textOnPrimary} />
                                    ) : (
                                        <>
                                            {icon ? (
                                                <Ionicons
                                                    name={icon}
                                                    size={iconSizes.lg}
                                                    color={colors.textOnPrimary}
                                                    style={{ marginBottom: 4 }}
                                                />
                                            ) : null}
                                            <Text
                                                className="text-center text-white"
                                                style={typography.caption}
                                                numberOfLines={2}
                                            >
                                                {label}
                                            </Text>
                                        </>
                                    )}
                                </LinearGradient>
                            </View>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    }

    const height = size === "lg" ? 52 : 44;

    const content = (
        <View className="flex-row items-center justify-center gap-2 px-5">
            {loading ? (
                <ActivityIndicator size="small" color={colors.textOnPrimary} />
            ) : (
                <>
                    {icon ? (
                        <Ionicons name={icon} size={iconSizes.sm} color={colors.textOnPrimary} />
                    ) : null}
                    <Text className="text-white" style={typography.cardTitle}>
                        {label}
                    </Text>
                </>
            )}
        </View>
    );

    return (
        <TouchableOpacity
            onPress={onPress}
            disabled={isDisabled}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            style={[
                shadows.floating,
                {
                    height,
                    width: fullWidth ? "100%" : undefined,
                    borderRadius: borderRadius.md,
                    backgroundColor: variant === "danger" ? colors.danger : colors.primary,
                    opacity: isDisabled ? 0.55 : 1,
                },
            ]}
        >
            <View
                style={{
                    flex: 1,
                    borderRadius: borderRadius.md,
                    overflow: "hidden",
                    justifyContent: "center",
                }}
            >
                {variant === "gradient" ? (
                    <LinearGradient
                        colors={[...gradients.primaryButton.colors]}
                        start={gradients.primaryButton.start}
                        end={gradients.primaryButton.end}
                        style={{ flex: 1, justifyContent: "center" }}
                    >
                        {content}
                    </LinearGradient>
                ) : (
                    content
                )}
            </View>
        </TouchableOpacity>
    );
}
