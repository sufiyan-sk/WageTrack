import { ActivityIndicator, Text, View } from "react-native";

import { borderRadius, typography, useTheme } from "@/theme";

export interface LoadingStateProps {
    message?: string;
    variant?: "skeleton" | "spinner";
    count?: number;
}

export function LoadingState({
    message = "Loading records...",
    variant = "skeleton",
    count = 3,
}: LoadingStateProps) {
    const { colors } = useTheme();
    if (variant === "spinner") {
        return (
            <View className="items-center justify-center py-10">
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[typography.body, { color: colors.textSecondary, marginTop: 12 }]}>
                    {message}
                </Text>
            </View>
        );
    }

    return (
        <View className="gap-3">
            {Array.from({ length: count }).map((_, index) => (
                <View
                    key={index}
                    className="p-4"
                    style={{
                        backgroundColor: colors.surface,
                        borderRadius: borderRadius.lg,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                    }}
                >
                    <View className="flex-row items-center gap-3">
                        <View
                            style={{
                                width: 44,
                                height: 44,
                                borderRadius: borderRadius.pill,
                                backgroundColor: colors.primarySoft,
                            }}
                        />
                        <View className="flex-1 gap-2">
                            <View
                                style={{
                                    height: 14,
                                    width: "62%",
                                    borderRadius: borderRadius.xs,
                                    backgroundColor: colors.surfaceMuted,
                                }}
                            />
                            <View
                                style={{
                                    height: 11,
                                    width: "40%",
                                    borderRadius: borderRadius.xs,
                                    backgroundColor: colors.surfaceMuted,
                                }}
                            />
                        </View>
                    </View>
                </View>
            ))}
        </View>
    );
}
