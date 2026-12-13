import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { StatusBadge, type BadgeTone } from "./StatusBadge";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface WageCardProps {
    title: string;
    dateLabel: string;
    rateDetail: string;
    branchName?: string;
    amountLabel: string;
    direction: "credit" | "debit";
    settlementLabel?: string;
    settlementTone?: BadgeTone;
    icon?: IconName;
    onPress?: () => void;
}

export function WageCard({
    title,
    dateLabel,
    rateDetail,
    branchName,
    amountLabel,
    direction,
    settlementLabel,
    settlementTone = "primary",
    icon = "cash-outline",
    onPress,
}: WageCardProps) {
    const isCredit = direction === "credit";

    const cardContent = (
        <View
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
            <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 flex-row items-start gap-3">
                    <View
                        className="items-center justify-center"
                        style={{
                            width: 40,
                            height: 40,
                            borderRadius: borderRadius.pill,
                            backgroundColor: isCredit ? colors.primarySoft : colors.dangerSoft,
                        }}
                    >
                        <Ionicons
                            name={icon}
                            size={iconSizes.md}
                            color={isCredit ? colors.primary : colors.danger}
                        />
                    </View>

                    <View className="flex-1">
                        <Text
                            style={[typography.cardTitle, { color: colors.textMain }]}
                            numberOfLines={1}
                        >
                            {title}
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                        >
                            {dateLabel}
                            {branchName ? ` · ${branchName}` : ""}
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                        >
                            {rateDetail}
                        </Text>
                    </View>
                </View>

                <View className="items-end">
                    <Text
                        style={[
                            typography.cardTitle,
                            {
                                color: isCredit ? colors.success : colors.danger,
                                fontVariant: ["tabular-nums"],
                            },
                        ]}
                    >
                        {amountLabel}
                    </Text>
                    {settlementLabel ? (
                        <View className="mt-2">
                            <StatusBadge
                                label={settlementLabel}
                                tone={settlementTone}
                                showDot={false}
                            />
                        </View>
                    ) : null}
                </View>
            </View>
        </View>
    );

    if (onPress) {
        return (
            <TouchableOpacity onPress={onPress} activeOpacity={0.82}>
                {cardContent}
            </TouchableOpacity>
        );
    }
    return cardContent;
}
