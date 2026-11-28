import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";

import { SecondaryButton } from "./SecondaryButton";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface ErrorStateProps {
    title?: string;
    message: string;
    retryLabel?: string;
    onRetry?: () => void;
}

export function ErrorState({
    title = "Something went wrong",
    message,
    retryLabel = "Try Again",
    onRetry,
}: ErrorStateProps) {
    return (
        <View
            className="items-center px-6 py-7"
            style={[
                shadows.card,
                {
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.xl,
                    borderWidth: 1,
                    borderColor: "#F5D2D6",
                },
            ]}
        >
            <View
                className="items-center justify-center"
                style={{
                    width: 56,
                    height: 56,
                    borderRadius: borderRadius.pill,
                    backgroundColor: colors.dangerSoft,
                }}
            >
                <Ionicons name="alert-circle-outline" size={iconSizes.xl} color={colors.danger} />
            </View>
            <Text
                style={[typography.sectionTitle, { color: colors.textMain, marginTop: 12 }]}
                className="text-center"
            >
                {title}
            </Text>
            <Text
                style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}
                className="text-center"
            >
                {message}
            </Text>
            {onRetry ? (
                <View className="mt-5 w-full">
                    <SecondaryButton
                        label={retryLabel}
                        onPress={onRetry}
                        tone="danger"
                        icon="refresh-outline"
                        size="md"
                    />
                </View>
            ) : null}
        </View>
    );
}
