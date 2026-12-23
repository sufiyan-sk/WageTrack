import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { AuthWaveLayout, OtpCodeInput, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { OTPPurpose } from "@/features/auth/types";
import { borderRadius, colors, typography } from "@/theme";

export default function VerifyOTPScreen() {
    const params = useLocalSearchParams<{
        email?: string;
        purpose?: OTPPurpose;
        cooldown?: string;
    }>();
    const { startOnboardingSession } = useAuth();

    const email = (params.email ?? "").trim().toLowerCase();
    const purpose: OTPPurpose = params.purpose ?? "SIGNUP";
    const initialCooldown = Number(params.cooldown ?? "45") || 45;

    const [otp, setOtp] = useState("");
    const [countdown, setCountdown] = useState(initialCooldown);
    const [verifying, setVerifying] = useState(false);
    const [resending, setResending] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [infoMessage, setInfoMessage] = useState<string | null>(null);

    useEffect(() => {
        if (countdown <= 0) return;
        const timer = setInterval(() => {
            setCountdown((prev) => Math.max(0, prev - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [countdown]);

    const handleVerify = async () => {
        if (otp.length !== 6) {
            setErrorMessage("Enter the complete 6-digit verification code.");
            return;
        }
        setVerifying(true);
        setErrorMessage(null);
        setInfoMessage(null);
        try {
            const res = await authApi.verifyOtp(email, otp, purpose);
            if (res.onboarding_token) {
                await startOnboardingSession(res.onboarding_token);
                if (res.has_password) {
                    router.replace("/(onboarding)/admin-details");
                } else {
                    router.replace("/(onboarding)/set-password");
                }
            }
        } catch (err) {
            if (err instanceof ApiClientError) {
                setErrorMessage(err.message);
            } else {
                setErrorMessage("Verification failed. Please check your connection and try again.");
            }
        } finally {
            setVerifying(false);
        }
    };

    const handleResend = async () => {
        if (countdown > 0 || resending) return;
        setResending(true);
        setErrorMessage(null);
        setInfoMessage(null);
        try {
            await authApi.resendOtp(email, purpose);
            setCountdown(45);
            setOtp("");
            setInfoMessage("A new 6-digit code has been sent to your email.");
        } catch (err) {
            if (err instanceof ApiClientError) {
                setErrorMessage(err.message);
            } else {
                setErrorMessage("Could not resend verification code.");
            }
        } finally {
            setResending(false);
        }
    };

    return (
        <AuthWaveLayout showBack onBackPress={() => router.replace("/(auth)/signup")}>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 26 }]}>
                OTP Authentication
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 8 }]}>
                An authentication code has been sent to{" "}
                <Text style={{ color: colors.primaryDark, fontWeight: "700" }}>{email}</Text>
            </Text>

            {infoMessage ? (
                <View
                    className="mt-4 p-3"
                    style={{
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.successSoft,
                    }}
                >
                    <Text style={[typography.caption, { color: colors.successText }]}>
                        {infoMessage}
                    </Text>
                </View>
            ) : null}

            <View className="mt-6">
                <OtpCodeInput
                    value={otp}
                    onChange={(code) => {
                        setOtp(code);
                        if (errorMessage) setErrorMessage(null);
                    }}
                    length={6}
                    {...(errorMessage ? { error: errorMessage } : {})}
                />
            </View>

            <View className="mt-5 flex-row items-center justify-center gap-1.5">
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Didn&apos;t receive the code?
                </Text>
                <TouchableOpacity
                    onPress={() => void handleResend()}
                    disabled={countdown > 0 || resending}
                    activeOpacity={0.75}
                >
                    <Text
                        style={[
                            typography.caption,
                            {
                                color: countdown > 0 ? colors.textMuted : colors.primary,
                                fontWeight: "700",
                            },
                        ]}
                    >
                        {resending
                            ? "Sending..."
                            : countdown > 0
                              ? `Resend (${countdown}s)`
                              : "Resend"}
                    </Text>
                </TouchableOpacity>
            </View>

            <View className="mt-7">
                <PrimaryButton
                    label="Continue"
                    loading={verifying}
                    disabled={otp.length !== 6}
                    onPress={() => void handleVerify()}
                />
            </View>

            <TouchableOpacity
                onPress={() => router.replace("/(auth)/signup")}
                activeOpacity={0.75}
                className="mt-5 items-center py-2"
            >
                <Text style={[typography.caption, { color: colors.primary, fontWeight: "700" }]}>
                    Change Email Address
                </Text>
            </TouchableOpacity>
        </AuthWaveLayout>
    );
}
