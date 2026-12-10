import "../global.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "@/features/auth/AuthContext";
import { PortalProvider } from "@/components/PortalHost";
import { queryClient } from "@/lib/queryClient";
import { colors, typography } from "@/theme";

function AuthGateNavigator() {
    const { status, onboardingStatus, justCompletedOnboarding } = useAuth();
    const segments = useSegments();

    const group = segments[0];
    const inAuthGroup = group === "(auth)";
    const inOnboardingGroup = group === "(onboarding)";
    const onSelectCompany = segments.join("/") === "(auth)/select-company";
    const onSuccessScreen = segments.join("/") === "(onboarding)/success";

    useEffect(() => {
        if (status === "loading") return;

        if (status === "unauthenticated" && !inAuthGroup) {
            router.replace("/(auth)/welcome");
            return;
        }

        if (status === "needs_company_selection" && !onSelectCompany) {
            router.replace("/(auth)/select-company");
            return;
        }

        if (status === "onboarding" && !inOnboardingGroup) {
            if (onboardingStatus && !onboardingStatus.has_password) {
                router.replace("/(onboarding)/set-password");
            } else {
                router.replace("/(onboarding)/admin-details");
            }
            return;
        }

        if (status === "authenticated") {
            if (justCompletedOnboarding) {
                if (!onSuccessScreen) {
                    router.replace("/(onboarding)/success");
                }
                return;
            }
            if (inAuthGroup || inOnboardingGroup) {
                router.replace("/");
            }
        }
    }, [
        status,
        inAuthGroup,
        inOnboardingGroup,
        onSelectCompany,
        onSuccessScreen,
        onboardingStatus,
        justCompletedOnboarding,
    ]);

    if (status === "loading") {
        return (
            <View
                className="flex-1 items-center justify-center"
                style={{ backgroundColor: colors.surface }}
            >
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[typography.body, { color: colors.textSecondary, marginTop: 12 }]}>
                    Preparing WageTrack...
                </Text>
            </View>
        );
    }

    return (
        <Stack
            screenOptions={{
                headerShown: false,
                animation: "fade",
            }}
        />
    );
}

export default function RootLayout() {
    return (
        <SafeAreaProvider>
            <QueryClientProvider client={queryClient}>
                <AuthProvider>
                    <PortalProvider>
                        <StatusBar style="dark" />
                        <AuthGateNavigator />
                    </PortalProvider>
                </AuthProvider>
            </QueryClientProvider>
        </SafeAreaProvider>
    );
}
