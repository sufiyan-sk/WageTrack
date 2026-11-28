import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { UndoBannerState } from "@/features/attendance/useQuickAttendance";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface AttendanceUndoBannerProps {
    banner: UndoBannerState | null;
    isUndoing: boolean;
    onUndo: () => void;
    onDismiss: () => void;
}

export function AttendanceUndoBanner({
    banner,
    isUndoing,
    onUndo,
    onDismiss,
}: AttendanceUndoBannerProps) {
    const insets = useSafeAreaInsets();

    if (!banner) return null;

    const isError = banner.tone === "error";

    return (
        <View
            pointerEvents="box-none"
            style={{
                position: "absolute",
                left: 16,
                right: 16,
                bottom: Math.max(insets.bottom, 10) + 78,
            }}
        >
            <View
                className="flex-row items-center justify-between gap-2.5 px-3.5 py-3"
                style={[
                    shadows.hero,
                    {
                        backgroundColor: isError ? colors.danger : colors.primaryDark,
                        borderRadius: borderRadius.lg,
                    },
                ]}
            >
                <Ionicons
                    name={isError ? "alert-circle" : "checkmark-circle"}
                    size={iconSizes.md}
                    color={isError ? colors.textOnPrimary : colors.success}
                />

                <View className="flex-1">
                    <Text
                        style={[
                            typography.caption,
                            { color: colors.textOnPrimary, fontWeight: "700" },
                        ]}
                        numberOfLines={1}
                    >
                        {banner.message}
                    </Text>
                    <Text
                        style={[
                            typography.micro,
                            { color: colors.textOnPrimaryMuted, marginTop: 2 },
                        ]}
                        numberOfLines={1}
                    >
                        {banner.detail}
                    </Text>
                </View>

                {banner.undoPayload ? (
                    <TouchableOpacity
                        onPress={onUndo}
                        disabled={isUndoing}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Undo last attendance action"
                        style={{
                            minHeight: 34,
                            minWidth: 64,
                            borderRadius: borderRadius.sm,
                            backgroundColor: "rgba(255, 255, 255, 0.18)",
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 10,
                        }}
                    >
                        {isUndoing ? (
                            <ActivityIndicator size="small" color={colors.textOnPrimary} />
                        ) : (
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textOnPrimary, fontWeight: "700" },
                                ]}
                            >
                                Undo
                            </Text>
                        )}
                    </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                    onPress={onDismiss}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss notification"
                    hitSlop={8}
                >
                    <Ionicons name="close" size={iconSizes.sm} color={colors.textOnPrimaryMuted} />
                </TouchableOpacity>
            </View>
        </View>
    );
}
