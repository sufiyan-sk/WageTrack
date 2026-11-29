import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";
import { z } from "zod";

import { AuthWaveLayout, FormInput, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import { borderRadius, colors, typography } from "@/theme";

const passwordSchema = z
    .object({
        password: z
            .string()
            .min(8, "Password must be at least 8 characters.")
            .regex(/[A-Za-z]/, "Include at least one letter.")
            .regex(/[0-9]/, "Include at least one number."),
        confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: "Passwords do not match.",
        path: ["confirmPassword"],
    });

type PasswordFormValues = z.infer<typeof passwordSchema>;

export default function SetOnboardingPasswordScreen() {
    const { onboardingToken, onboardingStatus, refreshOnboardingStatus } = useAuth();
    const [serverError, setServerError] = useState<string | null>(null);

    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<PasswordFormValues>({
        resolver: zodResolver(passwordSchema),
        defaultValues: { password: "", confirmPassword: "" },
    });

    const onSubmit = async (values: PasswordFormValues) => {
        if (!onboardingToken) return;
        setServerError(null);
        try {
            await authApi.setOnboardingPassword(onboardingToken, values.password);
            await refreshOnboardingStatus();
            router.replace("/(onboarding)/admin-details");
        } catch (err) {
            setServerError(
                err instanceof ApiClientError ? err.message : "Could not save password.",
            );
        }
    };

    return (
        <AuthWaveLayout>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 26 }]}>
                Create Strong Password
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Verified email:{" "}
                <Text style={{ color: colors.primaryDark, fontWeight: "700" }}>
                    {onboardingStatus?.verified_email}
                </Text>
            </Text>

            {serverError ? (
                <View
                    className="mt-4 p-3"
                    style={{
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.dangerSoft,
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
                    name="password"
                    render={({ field: { onChange, value } }) => (
                        <FormInput
                            label="Password"
                            value={value}
                            onChangeText={onChange}
                            variant="filled"
                            icon="lock-closed-outline"
                            placeholder="Minimum 8 characters"
                            secureTextEntry
                            autoCapitalize="none"
                            helperText="Use at least 8 characters with letters and numbers."
                            {...(errors.password?.message
                                ? { error: errors.password.message }
                                : {})}
                        />
                    )}
                />

                <Controller
                    control={control}
                    name="confirmPassword"
                    render={({ field: { onChange, value } }) => (
                        <FormInput
                            label="Confirm Password"
                            value={value}
                            onChangeText={onChange}
                            variant="filled"
                            icon="shield-checkmark-outline"
                            placeholder="Re-enter password"
                            secureTextEntry
                            autoCapitalize="none"
                            {...(errors.confirmPassword?.message
                                ? { error: errors.confirmPassword.message }
                                : {})}
                        />
                    )}
                />

                <View className="mt-2">
                    <PrimaryButton
                        label="Continue to Company Setup"
                        loading={isSubmitting}
                        onPress={() => void handleSubmit(onSubmit)()}
                    />
                </View>
            </View>
        </AuthWaveLayout>
    );
}
