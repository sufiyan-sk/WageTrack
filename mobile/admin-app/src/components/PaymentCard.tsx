import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { StatusBadge } from "./StatusBadge";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface PaymentCardProps {
    title: string;
    employeeName?: string;
    dateLabel: string;
    methodLabel: string;
    referenceLabel?: string;
    allocationSummary?: string;
    amountLabel: string;
    status: "posted" | "reversed";
    onPress?: () => void;
    onReversePress?: () => void;
}

export function PaymentCard({
    title,
    employeeName,
    dateLabel,
    methodLabel,
    referenceLabel,
    allocationSummary,
    amountLabel,
    status,
    onPress,
    onReversePress,
}: PaymentCardProps) {
    const isReversed = status === "reversed";

    return (
        <Pressable
            onPress={onPress}
            disabled={!onPress}
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    padding: 14,
                    opacity: isReversed ? 0.78 : 1,
                },
            ]}
        >
            <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 flex-row items-start gap-3">
                    <View
                        className="items-center justify-center"
                        style={{
                            width: 40,
                            height: 40,
                            borderRadius: borderRadius.pill,
                            backgroundColor: isReversed ? colors.dangerSoft : colors.successSoft,
                        }}
                    >
                        <Ionicons
                            name={isReversed ? "return-up-back-outline" : "checkmark-done-outline"}
                            size={iconSizes.md}
                            color={isReversed ? colors.danger : colors.success}
                        />
                    </View>

                    <View className="flex-1">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain }]}
                            numberOfLines={1}
                        >
                            {title}
                        </Text>
                        {employeeName ? (
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.primaryDark, marginTop: 1 },
                                ]}
                            >
                                {employeeName}
                            </Text>
                        ) : null}
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                        >
                            {dateLabel} · {methodLabel}
                            {referenceLabel ? ` · ${referenceLabel}` : ""}
                        </Text>
                        {allocationSummary ? (
                            <Text
                                style={[typography.micro, { color: colors.primary, marginTop: 3 }]}
                            >
                                {allocationSummary}
                            </Text>
                        ) : null}
                    </View>
                </View>

                <View className="items-end">
                    <Text
                        style={[
                            typography.cardTitle,
                            {
                                color: isReversed ? colors.textSecondary : colors.textMain,
                                textDecorationLine: isReversed ? "line-through" : "none",
                                fontVariant: ["tabular-nums"],
                            },
                        ]}
                    >
                        {amountLabel}
                    </Text>
                    <View className="mt-1.5">
                        <StatusBadge
                            label={isReversed ? "Reversed" : "Posted"}
                            tone={isReversed ? "danger" : "success"}
                        />
                    </View>
                </View>
            </View>

            {!isReversed && onReversePress ? (
                <View
                    className="mt-3 flex-row justify-end pt-2.5"
                    style={{ borderTopWidth: 1, borderTopColor: colors.borderSubtle }}
                >
                    <Pressable
                        onPress={onReversePress}
                        className="flex-row items-center gap-1 px-2.5 py-1"
                        style={{
                            borderRadius: borderRadius.sm,
                            backgroundColor: colors.dangerSoft,
                        }}
                    >
                        <Ionicons
                            name="refresh-outline"
                            size={iconSizes.xs}
                            color={colors.danger}
                        />
                        <Text style={[typography.micro, { color: colors.danger }]}>
                            Reverse Transaction
                        </Text>
                    </Pressable>
                </View>
            ) : null}
        </Pressable>
    );
}
