import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";

import { AuthWaveLayout, PrimaryButton, SecondaryButton } from "@/components";
import { borderRadius, shadows, typography, useTheme } from "@/theme";

export default function WelcomeScreen() {
    const { colors } = useTheme();
    const [legalDoc, setLegalDoc] = useState<"privacy" | "terms" | null>(null);

    return (
        <AuthWaveLayout>
            <View className="items-center">
                {/* Brand Logo */}
                <View
                    style={[
                        shadows.hero,
                        {
                            width: 76,
                            height: 76,
                            borderRadius: 24,
                            backgroundColor: colors.primary,
                            alignItems: "center",
                            justifyContent: "center",
                        },
                    ]}
                >
                    <Ionicons name="wallet-outline" size={36} color={colors.textOnPrimary} />
                </View>

                <Text
                    style={[
                        typography.displayHero,
                        { color: colors.primaryDark, marginTop: 20, fontSize: 30 },
                    ]}
                >
                    WageTrack
                </Text>
                <Text style={[typography.bodyMedium, { color: colors.primary, marginTop: 4 }]}>
                    Attendance &amp; Salary Tracker
                </Text>

                <Text
                    className="mt-4 text-center"
                    style={[typography.body, { color: colors.textSecondary, maxWidth: 310 }]}
                >
                    Manage daily attendance, partial wages, advances, and payroll across all your
                    branches in one place.
                </Text>
            </View>

            <View className="mt-10 gap-3.5">
                <PrimaryButton
                    label="Log In"
                    icon="log-in-outline"
                    onPress={() => router.push("/(auth)/login")}
                />
                <SecondaryButton
                    label="Create Account"
                    icon="person-add-outline"
                    onPress={() => router.push("/(auth)/signup")}
                />
                <TouchableOpacity
                    onPress={() => router.push("/(auth)/accept-invite")}
                    activeOpacity={0.75}
                    className="items-center py-2"
                >
                    <Text style={[typography.bodyMedium, { color: colors.primary }]}>
                        Have a team invitation link or code? Accept Invite
                    </Text>
                </TouchableOpacity>
            </View>

            <View className="mt-8 flex-row items-center justify-center gap-3">
                <TouchableOpacity onPress={() => setLegalDoc("privacy")} activeOpacity={0.7}>
                    <Text style={[typography.caption, { color: colors.primary }]}>
                        Privacy Policy
                    </Text>
                </TouchableOpacity>
                <Text style={[typography.caption, { color: colors.textMuted }]}>•</Text>
                <TouchableOpacity onPress={() => setLegalDoc("terms")} activeOpacity={0.7}>
                    <Text style={[typography.caption, { color: colors.primary }]}>
                        Terms &amp; Conditions
                    </Text>
                </TouchableOpacity>
            </View>

            <Modal
                visible={legalDoc !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setLegalDoc(null)}
            >
                <View
                    className="flex-1 items-center justify-center px-6"
                    style={{ backgroundColor: colors.overlay }}
                >
                    <View
                        style={[
                            shadows.hero,
                            {
                                width: "100%",
                                maxWidth: 380,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                padding: 20,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            {legalDoc === "privacy" ? "Privacy Policy" : "Terms & Conditions"}
                        </Text>
                        <Text
                            style={[
                                typography.body,
                                { color: colors.textSecondary, marginTop: 10 },
                            ]}
                        >
                            {legalDoc === "privacy"
                                ? "WageTrack collects company, attendance, location, and payroll data solely for workforce attendance and salary tracking within your isolated company workspace. Verification codes and tokens are encrypted and never shared."
                                : "By creating a WageTrack company account, you confirm you are authorized to register your organization and manage employee attendance and wage records in compliance with applicable labor laws."}
                        </Text>
                        <View className="mt-5">
                            <PrimaryButton
                                label="Close"
                                size="md"
                                onPress={() => setLegalDoc(null)}
                            />
                        </View>
                    </View>
                </View>
            </Modal>
        </AuthWaveLayout>
    );
}
