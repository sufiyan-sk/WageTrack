import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Text, View } from "react-native";

import { AuthWaveLayout, PrimaryButton, StatusBadge } from "@/components";
import { useAuth } from "@/features/auth/AuthContext";
import { colors, shadows, typography } from "@/theme";

export default function OnboardingSuccessScreen() {
    const { user, finishSuccessTransition } = useAuth();

    const handleGoToDashboard = () => {
        finishSuccessTransition();
        router.replace("/");
    };

    return (
        <AuthWaveLayout>
            <View className="items-center">
                <View
                    style={[
                        shadows.hero,
                        {
                            width: 84,
                            height: 84,
                            borderRadius: 42,
                            backgroundColor: colors.success,
                            alignItems: "center",
                            justifyContent: "center",
                        },
                    ]}
                >
                    <Ionicons name="checkmark" size={44} color={colors.textOnPrimary} />
                </View>

                <View className="mt-5">
                    <StatusBadge label="COMPANY CREATED" tone="success" />
                </View>

                <Text
                    className="mt-4 text-center"
                    style={[typography.displayHero, { color: colors.textMain, fontSize: 28 }]}
                >
                    Welcome to WageTrack!
                </Text>

                <Text
                    className="mt-3 text-center"
                    style={[typography.body, { color: colors.textSecondary, maxWidth: 320 }]}
                >
                    {user?.company?.name ?? "Your company"} is ready with default settings,
                    attendance policies, and your Company Owner workspace.
                </Text>
            </View>

            <View className="mt-9">
                <PrimaryButton
                    label="Go to Admin Dashboard"
                    icon="arrow-forward"
                    onPress={handleGoToDashboard}
                />
            </View>
        </AuthWaveLayout>
    );
}
