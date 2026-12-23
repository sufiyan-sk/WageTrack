import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { iconSizes, shadows, useTheme } from "@/theme";

export interface AuthWaveLayoutProps {
    children: ReactNode;
    showBack?: boolean;
    onBackPress?: () => void;
}

export function AuthWaveLayout({ children, showBack = false, onBackPress }: AuthWaveLayoutProps) {
    const { colors } = useTheme();
    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.surface, overflow: "hidden" }}
        >
            {/* Top layered purple curve inspired by reference auth UI */}
            <View
                pointerEvents="none"
                style={{
                    position: "absolute",
                    top: -95,
                    right: -60,
                    width: 280,
                    height: 170,
                    borderBottomLeftRadius: 180,
                    borderBottomRightRadius: 120,
                    backgroundColor: colors.primaryLavender,
                    transform: [{ rotate: "-10deg" }],
                }}
            />
            <View
                pointerEvents="none"
                style={{
                    position: "absolute",
                    top: -115,
                    right: -30,
                    width: 240,
                    height: 150,
                    borderBottomLeftRadius: 160,
                    backgroundColor: colors.primary,
                    opacity: 0.9,
                    transform: [{ rotate: "-12deg" }],
                }}
            />

            {/* Bottom layered purple wave accent */}
            <View
                pointerEvents="none"
                style={{
                    position: "absolute",
                    bottom: -105,
                    left: -50,
                    width: 300,
                    height: 165,
                    borderTopRightRadius: 200,
                    borderTopLeftRadius: 120,
                    backgroundColor: colors.primaryLavender,
                    transform: [{ rotate: "-6deg" }],
                }}
            />
            <View
                pointerEvents="none"
                style={{
                    position: "absolute",
                    bottom: -125,
                    left: -20,
                    width: 250,
                    height: 145,
                    borderTopRightRadius: 180,
                    backgroundColor: colors.primary,
                    opacity: 0.85,
                    transform: [{ rotate: "-8deg" }],
                }}
            />

            <KeyboardAvoidingView
                className="flex-1"
                behavior={
                    Platform.OS === "ios"
                        ? "padding"
                        : Platform.OS === "android"
                          ? "height"
                          : undefined
                }
            >
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{
                        flexGrow: 1,
                        paddingHorizontal: 24,
                        paddingTop: 12,
                        paddingBottom: 36,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    {showBack && onBackPress ? (
                        <TouchableOpacity
                            onPress={onBackPress}
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel="Go back"
                            style={[
                                shadows.card,
                                {
                                    width: 40,
                                    height: 40,
                                    borderRadius: 20,
                                    backgroundColor: colors.surface,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginBottom: 12,
                                },
                            ]}
                        >
                            <Ionicons
                                name="arrow-back"
                                size={iconSizes.md}
                                color={colors.textMain}
                            />
                        </TouchableOpacity>
                    ) : (
                        <View style={{ height: 24 }} />
                    )}

                    <View className="flex-1 justify-center">{children}</View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
