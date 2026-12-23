import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface SummaryMetric {
    label: string;
    value: string;
    icon?: IconName;
}

export interface SummaryCardProps {
    title: string;
    heroValue: string;
    subtitle?: string;
    badgeText?: string;
    badgeDotColor?: string;
    ringLabel?: string;
    ringValue?: string;
    metrics?: SummaryMetric[];
    actionLabel?: string;
    onActionPress?: () => void;
    variant?: "deep" | "vibrant";
}

export function SummaryCard({
    title,
    heroValue,
    subtitle,
    badgeText,
    badgeDotColor,
    ringLabel,
    ringValue,
    metrics = [],
    actionLabel,
    onActionPress,
    variant = "deep",
}: SummaryCardProps) {
    const { colors, gradients } = useTheme();
    const resolvedDotColor = badgeDotColor ?? colors.success;
    const grad = variant === "vibrant" ? gradients.heroVibrant : gradients.heroDeep;

    return (
        <View
            style={[
                shadows.hero,
                {
                    borderRadius: borderRadius.xl,
                    overflow: "hidden",
                },
            ]}
        >
            <LinearGradient
                colors={[...grad.colors]}
                start={grad.start}
                end={grad.end}
                style={{ padding: 20, position: "relative" }}
            >
                {/* Decorative subtle translucent circles inspired by reference cards */}
                <View
                    pointerEvents="none"
                    style={{
                        position: "absolute",
                        right: -36,
                        top: -36,
                        width: 140,
                        height: 140,
                        borderRadius: borderRadius.pill,
                        backgroundColor: "rgba(255, 255, 255, 0.08)",
                    }}
                />
                <View
                    pointerEvents="none"
                    style={{
                        position: "absolute",
                        right: 28,
                        bottom: -52,
                        width: 110,
                        height: 110,
                        borderRadius: borderRadius.pill,
                        backgroundColor: "rgba(169, 154, 242, 0.12)",
                    }}
                />

                <View className="flex-row items-start justify-between gap-3">
                    <View className="flex-1">
                        {badgeText ? (
                            <View
                                className="mb-2.5 flex-row items-center self-start px-2.5 py-1"
                                style={{
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: "rgba(255, 255, 255, 0.16)",
                                    gap: 6,
                                }}
                            >
                                <View
                                    style={{
                                        width: 6,
                                        height: 6,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: resolvedDotColor,
                                    }}
                                />
                                <Text style={[typography.micro, { color: colors.textOnPrimary }]}>
                                    {badgeText}
                                </Text>
                            </View>
                        ) : null}

                        <Text style={[typography.caption, { color: colors.textOnPrimaryMuted }]}>
                            {title}
                        </Text>
                        <Text
                            style={[
                                typography.displayHero,
                                { color: colors.textOnPrimary, marginTop: 4 },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                        >
                            {heroValue}
                        </Text>
                        {subtitle ? (
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textOnPrimaryMuted, marginTop: 4 },
                                ]}
                            >
                                {subtitle}
                            </Text>
                        ) : null}
                    </View>

                    {ringValue ? (
                        <View
                            className="items-center justify-center"
                            style={{
                                width: 72,
                                height: 72,
                                borderRadius: borderRadius.pill,
                                borderWidth: 3.5,
                                borderColor: "rgba(255, 255, 255, 0.88)",
                                backgroundColor: "rgba(255, 255, 255, 0.10)",
                                padding: 4,
                            }}
                        >
                            {ringLabel ? (
                                <Text
                                    style={[typography.micro, { color: colors.textOnPrimaryMuted }]}
                                >
                                    {ringLabel}
                                </Text>
                            ) : null}
                            <Text style={[typography.cardTitle, { color: colors.textOnPrimary }]}>
                                {ringValue}
                            </Text>
                        </View>
                    ) : null}
                </View>

                {metrics.length > 0 ? (
                    <View
                        className="mt-4 flex-row items-center justify-between pt-3.5"
                        style={{
                            borderTopWidth: 1,
                            borderTopColor: "rgba(255, 255, 255, 0.15)",
                            gap: 8,
                        }}
                    >
                        {metrics.map((metric, idx) => (
                            <View key={`${metric.label}-${idx}`} className="flex-1">
                                <View className="flex-row items-center gap-1">
                                    {metric.icon ? (
                                        <Ionicons
                                            name={metric.icon}
                                            size={iconSizes.xs}
                                            color={colors.textOnPrimaryMuted}
                                        />
                                    ) : null}
                                    <Text
                                        style={[
                                            typography.micro,
                                            { color: colors.textOnPrimaryMuted },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {metric.label}
                                    </Text>
                                </View>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: colors.textOnPrimary, marginTop: 2 },
                                    ]}
                                    numberOfLines={1}
                                >
                                    {metric.value}
                                </Text>
                            </View>
                        ))}
                    </View>
                ) : null}

                {actionLabel && onActionPress ? (
                    <TouchableOpacity
                        onPress={onActionPress}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        className="mt-4 flex-row items-center justify-center gap-2 py-2.5"
                        style={{
                            borderRadius: borderRadius.md,
                            backgroundColor: "rgba(255, 255, 255, 0.16)",
                            borderWidth: 1,
                            borderColor: "rgba(255, 255, 255, 0.22)",
                        }}
                    >
                        <Text style={[typography.bodyMedium, { color: colors.textOnPrimary }]}>
                            {actionLabel}
                        </Text>
                        <Ionicons
                            name="chevron-forward"
                            size={iconSizes.sm}
                            color={colors.textOnPrimary}
                        />
                    </TouchableOpacity>
                ) : null}
            </LinearGradient>
        </View>
    );
}
