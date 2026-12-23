import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, TouchableOpacity, View } from "react-native";
import { z } from "zod";

import { AuthWaveLayout, ConfirmationDialog, FormInput, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { borderRadius, colors, typography } from "@/theme";

const signupSchema = z.object({
    email: z.string().trim().email("Enter a valid email address."),
});

type SignupFormValues = z.infer<typeof signupSchema>;

export default function SignupScreen() {
    const [serverError, setServerError] = useState<string | null>(null);
    const [alreadyRegisteredEmail, setAlreadyRegisteredEmail] = useState<string | null>(null);

    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<SignupFormValues>({
        resolver: zodResolver(signupSchema),
        defaultValues: { email: "" },
    });

    const onSubmit = async (values: SignupFormValues) => {
        setServerError(null);
        const normalizedEmail = values.email.trim().toLowerCase();
        try {
            const res = await authApi.registerWithEmail(normalizedEmail);
            router.push({
                pathname: "/(auth)/verify-otp",
                params: {
                    email: res.email,
                    purpose: "SIGNUP",
                    cooldown: String(res.resend_cooldown_seconds),
                },
            });
        } catch (err) {
            if (err instanceof ApiClientError && err.code === "EMAIL_ALREADY_REGISTERED") {
                setAlreadyRegisteredEmail(normalizedEmail);
                return;
            }
            if (err instanceof ApiClientError) {
                setServerError(err.message);
            } else {
                setServerError("Unable to reach server. Please check your connection.");
            }
        }
    };

    return (
        <AuthWaveLayout showBack onBackPress={() => router.replace("/(auth)/welcome")}>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 28 }]}>
                Create Account
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Enter your email address to verify your identity and set up your company.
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

            <View className="mt-6 gap-5">
                <Controller
                    control={control}
                    name="email"
                    render={({ field: { onChange, value } }) => (
                        <FormInput
                            label="Work or Personal Email"
                            value={value}
                            onChangeText={onChange}
                            variant="filled"
                            icon="at-outline"
                            placeholder="owner@company.com"
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoComplete="email"
                            helperText="We will send a 6-digit verification code valid for 5 minutes."
                            {...(errors.email?.message ? { error: errors.email.message } : {})}
                        />
                    )}
                />

                <PrimaryButton
                    label="Send Verification Code"
                    loading={isSubmitting}
                    onPress={() => void handleSubmit(onSubmit)()}
                />
            </View>

            <View className="mt-8 flex-row items-center justify-center gap-1.5">
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                    Already have an account?
                </Text>
                <TouchableOpacity
                    onPress={() => router.replace("/(auth)/login")}
                    activeOpacity={0.75}
                >
                    <Text
                        style={[
                            typography.bodyMedium,
                            { color: colors.primary, fontWeight: "700" },
                        ]}
                    >
                        Login
                    </Text>
                </TouchableOpacity>
            </View>

            <ConfirmationDialog
                visible={alreadyRegisteredEmail !== null}
                title="Account Already Exists"
                message={`${alreadyRegisteredEmail ?? "This email"} is already registered. Please log in with your password.`}
                confirmLabel="Go to Login"
                cancelLabel="Anothers Email"
                onConfirm={() => {
                    const email = alreadyRegisteredEmail ?? "";
                    setAlreadyRegisteredEmail(null);
                    router.replace({ pathname: "/(auth)/login", params: { email } });
                }}
                onCancel={() => setAlreadyRegisteredEmail(null)}
            />
        </AuthWaveLayout>
    );
}
