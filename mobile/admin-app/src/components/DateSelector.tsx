import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export type DatePeriod = "day" | "week" | "month";

export interface DateSelectorProps {
    label: string;
    sublabel?: string;
    onPrev: () => void;
    onNext: () => void;
    period?: DatePeriod;
    onPeriodChange?: (period: DatePeriod) => void;
}

const PERIODS: { key: DatePeriod; label: string }[] = [
    { key: "day", label: "Day" },
    { key: "week", label: "Week" },
    { key: "month", label: "Month" },
];

export function DateSelector({
    label,
    sublabel,
    onPrev,
    onNext,
    period,
    onPeriodChange,
}: DateSelectorProps) {
    return (
        <View className="gap-2.5">
            {period && onPeriodChange ? (
                <View
                    className="flex-row p-1"
                    style={{
                        backgroundColor: colors.surfaceMuted,
                        borderRadius: borderRadius.md,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                    }}
                >
                    {PERIODS.map((item) => {
                        const active = item.key === period;
                        return (
                            <TouchableOpacity
                                key={item.key}
                                onPress={() => onPeriodChange(item.key)}
                                activeOpacity={0.8}
                                className="flex-1 items-center py-2"
                                style={{
                                    borderRadius: borderRadius.sm,
                                    backgroundColor: active ? colors.surface : "transparent",
                                    ...(active ? shadows.card : undefined),
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color: active
                                                ? colors.primaryDark
                                                : colors.textSecondary,
                                            fontWeight: active ? "700" : "500",
                                        },
                                    ]}
                                >
                                    {item.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            ) : null}

            <View
                className="flex-row items-center justify-between px-2 py-2"
                style={[
                    shadows.card,
                    {
                        backgroundColor: colors.surface,
                        borderRadius: borderRadius.md,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                    },
                ]}
            >
                <TouchableOpacity
                    onPress={onPrev}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Previous period"
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: borderRadius.sm,
                        backgroundColor: colors.surfaceMuted,
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Ionicons name="chevron-back" size={iconSizes.sm} color={colors.textMain} />
                </TouchableOpacity>

                <View className="items-center px-3">
                    <Text style={[typography.cardTitle, { color: colors.textMain }]}>{label}</Text>
                    {sublabel ? (
                        <Text style={[typography.caption, { color: colors.textSecondary }]}>
                            {sublabel}
                        </Text>
                    ) : null}
                </View>

                <TouchableOpacity
                    onPress={onNext}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Next period"
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: borderRadius.sm,
                        backgroundColor: colors.surfaceMuted,
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Ionicons name="chevron-forward" size={iconSizes.sm} color={colors.textMain} />
                </TouchableOpacity>
            </View>
        </View>
    );
}
