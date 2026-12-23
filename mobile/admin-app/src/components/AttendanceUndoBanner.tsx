import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

export interface FeedbackBannerState {
    message: string;
    detail: string;
    tone: "success" | "error";
}

export interface AttendanceUndoBannerProps {
    banner: FeedbackBannerState | null;
    isUndoing?: boolean;
    onUndo?: () => void;
    onDismiss: () => void;
}

export function AttendanceUndoBanner({ banner, onDismiss }: AttendanceUndoBannerProps) {
    const { colors } = useTheme();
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
                        backgroundColor: isError ? colors.danger : colors.primaryDeep,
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

                <TouchableOpacity
                    onPress={onDismiss}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss notification"
                >
                    <Ionicons name="close" size={iconSizes.sm} color={colors.textOnPrimaryMuted} />
                </TouchableOpacity>
            </View>
        </View>
    );
}
