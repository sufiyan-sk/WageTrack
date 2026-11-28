import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, Modal, Text, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, gradients, iconSizes, shadows, typography } from "@/theme";

export interface QuickBulkActionCardProps {
    unmarkedCount: number;
    totalCount: number;
    isLoading: boolean;
    quickModeActive?: boolean;
    onBulkMarkPress: () => void;
}

export function QuickBulkActionCard({
    unmarkedCount,
    totalCount,
    isLoading,
    quickModeActive = false,
    onBulkMarkPress,
}: QuickBulkActionCardProps) {
    const [infoOpen, setInfoOpen] = useState(false);
    const hasEligible = unmarkedCount > 0;

    return (
        <>
            <View
                style={[
                    shadows.hero,
                    {
                        borderRadius: borderRadius.lg,
                        overflow: "hidden",
                        borderWidth: quickModeActive ? 2 : 0,
                        borderColor: quickModeActive ? colors.success : "transparent",
                    },
                ]}
            >
                <LinearGradient
                    colors={[...gradients.heroDeep.colors]}
                    start={gradients.heroDeep.start}
                    end={gradients.heroDeep.end}
                    style={{
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                        position: "relative",
                    }}
                >
                    <View className="flex-row items-center justify-between gap-2">
                        <View
                            style={{
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: borderRadius.pill,
                                backgroundColor: quickModeActive
                                    ? "rgba(50, 184, 121, 0.25)"
                                    : "rgba(255, 255, 255, 0.16)",
                            }}
                        >
                            <Text style={[typography.micro, { color: colors.textOnPrimary }]}>
                                {quickModeActive ? "QUICK ATTENDANCE MODE" : "ONE-TAP BULK ACTION"}
                            </Text>
                        </View>

                        <TouchableOpacity
                            onPress={() => setInfoOpen(true)}
                            activeOpacity={0.78}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Quick attendance info"
                            style={{
                                width: 28,
                                height: 28,
                                borderRadius: 14,
                                backgroundColor: "rgba(255, 255, 255, 0.18)",
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Ionicons
                                name="information"
                                size={iconSizes.sm}
                                color={colors.textOnPrimary}
                            />
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                        onPress={onBulkMarkPress}
                        disabled={!hasEligible || isLoading}
                        activeOpacity={0.86}
                        accessibilityRole="button"
                        accessibilityLabel="Mark All Present"
                        accessibilityState={{ disabled: !hasEligible || isLoading }}
                        style={{
                            marginTop: 10,
                            minHeight: 44,
                            borderRadius: borderRadius.md,
                            backgroundColor: hasEligible
                                ? colors.success
                                : "rgba(255, 255, 255, 0.18)",
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 12,
                            gap: 8,
                            opacity: isLoading ? 0.85 : 1,
                        }}
                    >
                        {isLoading ? (
                            <>
                                <ActivityIndicator size="small" color={colors.textOnPrimary} />
                                <Text
                                    style={[typography.cardTitle, { color: colors.textOnPrimary }]}
                                >
                                    Confirming with server...
                                </Text>
                            </>
                        ) : (
                            <>
                                <Ionicons
                                    name={
                                        hasEligible ? "checkmark-done-circle" : "checkmark-circle"
                                    }
                                    size={iconSizes.md}
                                    color={colors.textOnPrimary}
                                />
                                <Text
                                    style={[typography.cardTitle, { color: colors.textOnPrimary }]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                >
                                    {hasEligible
                                        ? `Mark All Present (${unmarkedCount})`
                                        : "No Unmarked Employees Remaining"}
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                </LinearGradient>
            </View>

            <Modal
                visible={infoOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setInfoOpen(false)}
            >
                <TouchableOpacity
                    activeOpacity={1}
                    onPress={() => setInfoOpen(false)}
                    className="flex-1 items-center justify-center px-6"
                    style={{ backgroundColor: colors.overlay }}
                >
                    <View
                        style={[
                            shadows.hero,
                            {
                                width: "100%",
                                maxWidth: 360,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                padding: 20,
                            },
                        ]}
                    >
                        <View className="flex-row items-center gap-2.5">
                            <View
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 18,
                                    backgroundColor: colors.primarySoft,
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <Ionicons
                                    name="information-circle-outline"
                                    size={iconSizes.md}
                                    color={colors.primary}
                                />
                            </View>
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Quick Attendance Info
                            </Text>
                        </View>

                        <Text
                            style={[
                                typography.bodyMedium,
                                { color: colors.textMain, marginTop: 12 },
                            ]}
                        >
                            {hasEligible
                                ? `${unmarkedCount} of ${totalCount} employees are currently unmarked.`
                                : `All ${totalCount} eligible employees have already been marked.`}
                        </Text>
                        <Text
                            style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}
                        >
                            Tapping &quot;Mark All Present&quot; marks only
                            unmarked employees. Existing Present, Half Day, Absent, and Leave
                            records stay untouched.
                        </Text>

                        <TouchableOpacity
                            onPress={() => setInfoOpen(false)}
                            activeOpacity={0.85}
                            style={{
                                marginTop: 18,
                                minHeight: 42,
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.primary,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Text style={[typography.cardTitle, { color: colors.textOnPrimary }]}>
                                Got It
                            </Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>
        </>
    );
}
