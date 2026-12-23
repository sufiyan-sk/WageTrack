import { zodResolver } from "@hookform/resolvers/zod";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Text, TouchableOpacity, View } from "react-native";
import { z } from "zod";

import { AuthWaveLayout, FormInput, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import { borderRadius, shadows, typography, useTheme } from "@/theme";

const loginSchema = z.object({
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(1, "Enter your password."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{ email?: string }>();
    const { loginWithPassword } = useAuth();
    const [serverError, setServerError] = useState<string | null>(null);
    const [forgotOpen, setForgotOpen] = useState(false);
    const [forgotEmail, setForgotEmail] = useState(params.email ?? "");
    const [resetToken, setResetToken] = useState("");
    const [resetNewPassword, setResetNewPassword] = useState("");
    const [resetStage, setResetStage] = useState<"request" | "confirm">("request");
    const [resetMessage, setResetMessage] = useState<string | null>(null);
    const [resetBusy, setResetBusy] = useState(false);

    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: params.email ?? "",
            password: "",
        },
    });

    const onSubmit = async (values: LoginFormValues) => {
        setServerError(null);
        try {
            await loginWithPassword(values.email.trim().toLowerCase(), values.password);
        } catch (err) {
            if (err instanceof ApiClientError) {
                setServerError(err.message);
            } else {
                setServerError("Unable to reach server. Check your connection and try again.");
            }
        }
    };

    const handleForgotRequest = async () => {
        setResetBusy(true);
        setResetMessage(null);
        try {
            const res = await authApi.forgotPassword(forgotEmail.trim().toLowerCase());
            setResetMessage(res.detail);
            setResetStage("confirm");
        } catch (err) {
            setResetMessage(
                err instanceof ApiClientError ? err.message : "Could not send reset instructions.",
            );
        } finally {
            setResetBusy(false);
        }
    };

    const handleResetConfirm = async () => {
        setResetBusy(true);
        setResetMessage(null);
        try {
            const res = await authApi.resetPassword(resetToken.trim(), resetNewPassword);
            setResetMessage(res.detail);
            setTimeout(() => {
                setForgotOpen(false);
                setResetStage("request");
                setResetToken("");
                setResetNewPassword("");
            }, 900);
        } catch (err) {
            setResetMessage(
                err instanceof ApiClientError ? err.message : "Could not reset password.",
            );
        } finally {
            setResetBusy(false);
        }
    };

    return (
        <AuthWaveLayout showBack onBackPress={() => router.replace("/(auth)/welcome")}>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 28 }]}>
                Login
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Sign in with your registered email and password
            </Text>

            {serverError ? (
                <View
                    className="mt-4 p-3.5"
                    style={{
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.dangerSoft,
                        borderWidth: 1,
                        borderColor: colors.dangerBorderSoft,
                    }}
                >
                    <Text style={[typography.caption, { color: colors.danger }]}>
                        {serverError}
                    </Text>
                </View>
            ) : null}

            <View className="mt-6 gap-4">
                <Controller
                    control={control}
                    name="email"
                    render={({ field: { onChange, value } }) => (
                        <FormInput
                            label="Email Address"
                            value={value}
                            onChangeText={onChange}
                            variant="filled"
                            icon="at-outline"
                            placeholder="admin@company.com"
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoComplete="email"
                            {...(errors.email?.message ? { error: errors.email.message } : {})}
                        />
                    )}
                />

                <Controller
                    control={control}
                    name="password"
                    render={({ field: { onChange, value } }) => (
                        <FormInput
                            label="Password"
                            value={value}
                            onChangeText={onChange}
                            variant="filled"
                            icon="lock-closed-outline"
                            placeholder="Enter your password"
                            secureTextEntry
                            autoCapitalize="none"
                            autoComplete="password"
                            {...(errors.password?.message
                                ? { error: errors.password.message }
                                : {})}
                        />
                    )}
                />

                <TouchableOpacity
                    onPress={() => {
                        setResetMessage(null);
                        setResetStage("request");
                        setForgotOpen(true);
                    }}
                    activeOpacity={0.75}
                    className="self-end"
                >
                    <Text
                        style={[typography.caption, { color: colors.primary, fontWeight: "700" }]}
                    >
                        Forgot Password?
                    </Text>
                </TouchableOpacity>

                <View className="mt-2">
                    <PrimaryButton
                        label="Login"
                        loading={isSubmitting}
                        onPress={() => void handleSubmit(onSubmit)()}
                    />
                </View>
            </View>

            <View className="mt-8 flex-row items-center justify-center gap-1.5">
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                    Not a member?
                </Text>
                <TouchableOpacity
                    onPress={() => router.replace("/(auth)/signup")}
                    activeOpacity={0.75}
                >
                    <Text
                        style={[
                            typography.bodyMedium,
                            { color: colors.primary, fontWeight: "700" },
                        ]}
                    >
                        Sign up
                    </Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity
                onPress={() => router.push("/(auth)/accept-invite")}
                activeOpacity={0.75}
                className="mt-3 items-center py-1.5"
            >
                <Text style={[typography.caption, { color: colors.primary, fontWeight: "600" }]}>
                    Invited as a company admin? Accept Invitation
                </Text>
            </TouchableOpacity>

            <Modal
                visible={forgotOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setForgotOpen(false)}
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
                                gap: 12,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            {resetStage === "request" ? "Forgot Password" : "Reset Password"}
                        </Text>

                        {resetMessage ? (
                            <Text style={[typography.caption, { color: colors.primaryDark }]}>
                                {resetMessage}
                            </Text>
                        ) : null}

                        {resetStage === "request" ? (
                            <>
                                <FormInput
                                    label="Registered Email"
                                    value={forgotEmail}
                                    onChangeText={setForgotEmail}
                                    variant="filled"
                                    icon="mail-outline"
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    placeholder="you@company.com"
                                />
                                <PrimaryButton
                                    label="Send Reset Instructions"
                                    size="md"
                                    loading={resetBusy}
                                    onPress={() => void handleForgotRequest()}
                                />
                            </>
                        ) : (
                            <>
                                <FormInput
                                    label="Reset Token"
                                    value={resetToken}
                                    onChangeText={setResetToken}
                                    variant="filled"
                                    autoCapitalize="none"
                                    placeholder="Paste token from email"
                                />
                                <FormInput
                                    label="New Strong Password"
                                    value={resetNewPassword}
                                    onChangeText={setResetNewPassword}
                                    variant="filled"
                                    secureTextEntry
                                    autoCapitalize="none"
                                    placeholder="Minimum 8 characters"
                                />
                                <PrimaryButton
                                    label="Update Password"
                                    size="md"
                                    loading={resetBusy}
                                    onPress={() => void handleResetConfirm()}
                                />
                            </>
                        )}

                        <TouchableOpacity
                            onPress={() => setForgotOpen(false)}
                            className="items-center py-2"
                        >
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Cancel
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </AuthWaveLayout>
    );
}
