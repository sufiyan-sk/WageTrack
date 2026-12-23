import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, Text, View } from "react-native";

import { PrimaryButton } from "./PrimaryButton";
import { SecondaryButton } from "./SecondaryButton";
import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

export interface ConfirmationDialogProps {
    visible: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: "primary" | "danger";
    loading?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

export function ConfirmationDialog({
    visible,
    title,
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    tone = "primary",
    loading = false,
    onConfirm,
    onCancel,
}: ConfirmationDialogProps) {
    const { colors } = useTheme();
    const isDanger = tone === "danger";

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
            <Pressable
                onPress={onCancel}
                className="flex-1 items-center justify-center px-6"
                style={{ backgroundColor: colors.overlay }}
            >
                <Pressable
                    onPress={() => undefined}
                    style={[
                        shadows.hero,
                        {
                            width: "100%",
                            maxWidth: 380,
                            backgroundColor: colors.surface,
                            borderRadius: borderRadius.xl,
                            padding: 22,
                        },
                    ]}
                >
                    <View
                        className="items-center justify-center self-center"
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: borderRadius.pill,
                            backgroundColor: isDanger ? colors.dangerSoft : colors.primarySoft,
                        }}
                    >
                        <Ionicons
                            name={isDanger ? "warning-outline" : "shield-checkmark-outline"}
                            size={iconSizes.xl}
                            color={isDanger ? colors.danger : colors.primary}
                        />
                    </View>

                    <Text
                        style={[typography.sectionTitle, { color: colors.textMain, marginTop: 14 }]}
                        className="text-center"
                    >
                        {title}
                    </Text>
                    <Text
                        style={[typography.body, { color: colors.textSecondary, marginTop: 8 }]}
                        className="text-center"
                    >
                        {message}
                    </Text>

                    <View className="mt-6 flex-row gap-3">
                        <View className="flex-1">
                            <SecondaryButton
                                label={cancelLabel}
                                onPress={onCancel}
                                tone="neutral"
                                size="md"
                            />
                        </View>
                        <View className="flex-1">
                            <PrimaryButton
                                label={confirmLabel}
                                onPress={onConfirm}
                                loading={loading}
                                variant={isDanger ? "danger" : "gradient"}
                                size="md"
                            />
                        </View>
                    </View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}
