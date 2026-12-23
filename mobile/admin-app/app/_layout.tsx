import "../global.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { router, Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorState } from "@/components/ErrorState";
import { PortalProvider } from "@/components/PortalHost";
import { SecondaryButton } from "@/components/SecondaryButton";
import { authApi } from "@/features/auth/authApi";
import { AuthProvider, useAuth } from "@/features/auth/AuthContext";
import { queryClient } from "@/lib/queryClient";
import { ThemeProvider, typography, useTheme } from "@/theme";

function AuthGateNavigator() {
    const {
        status,
        bootstrapError,
        retryBootstrap,
        signOut,
        onboardingStatus,
        justCompletedOnboarding,
    } = useAuth();
    const { colors, isDark, setThemeMode } = useTheme();
    const segments = useSegments();

    useEffect(() => {
        if (status !== "authenticated") return;
        let mounted = true;
        void authApi
            .getPreferences()
            .then((prefs) => {
                if (mounted && prefs.theme_mode) {
                    setThemeMode(prefs.theme_mode);
                }
            })
            .catch(() => {
                // Keep locally cached theme preference if offline
            });
        return () => {
            mounted = false;
        };
    }, [status, setThemeMode]);

    const group = segments[0];
    const inAuthGroup = group === "(auth)";
    const inOnboardingGroup = group === "(onboarding)";
    const onSelectCompany = segments.join("/") === "(auth)/select-company";
    const onAcceptInvite = segments.join("/") === "(auth)/accept-invite";
    const onSuccessScreen = segments.join("/") === "(onboarding)/success";

    useEffect(() => {
        if (status === "loading" || status === "connection_error") return;

        if (status === "unauthenticated" && !inAuthGroup) {
            router.replace("/(auth)/welcome");
            return;
        }

        if (status === "needs_company_selection" && !onSelectCompany && !onAcceptInvite) {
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
            if ((inAuthGroup && !onSelectCompany && !onAcceptInvite) || inOnboardingGroup) {
                router.replace("/");
            }
        }
    }, [
        status,
        inAuthGroup,
        inOnboardingGroup,
        onSelectCompany,
        onAcceptInvite,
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

    if (status === "connection_error") {
        return (
            <View
                className="flex-1 justify-center px-5"
                style={{ backgroundColor: colors.background }}
            >
                <ErrorState
                    title="Could not verify session"
                    message={
                        bootstrapError ??
                        "Unable to reach the server. Check your internet connection and try again."
                    }
                    onRetry={() => void retryBootstrap()}
                />
                <View className="mt-4">
                    <SecondaryButton
                        label="Sign Out"
                        tone="danger"
                        onPress={() => void signOut()}
                    />
                </View>
            </View>
        );
    }

    return (
        <>
            <StatusBar style={isDark ? "light" : "dark"} />
            <Stack
                screenOptions={{
                    headerShown: false,
                    animation: "fade",
                    contentStyle: { backgroundColor: colors.background },
                }}
            />
        </>
    );
}

export default function RootLayout() {
    return (
        <SafeAreaProvider>
            <ThemeProvider>
                <QueryClientProvider client={queryClient}>
                    <AuthProvider>
                        <PortalProvider>
                            <AuthGateNavigator />
                        </PortalProvider>
                    </AuthProvider>
                </QueryClientProvider>
            </ThemeProvider>
        </SafeAreaProvider>
    );
}
