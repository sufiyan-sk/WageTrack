import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import {
    AuthWaveLayout,
    EmployeeAvatar,
    FormInput,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { ApiClientError } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import { getRoleLabel } from "@/features/auth/permissions";
import { teamApi } from "@/features/auth/teamApi";
import { tokenStorage } from "@/features/auth/tokenStorage";
import type { InvitationPreviewResponse } from "@/features/auth/types";
import { borderRadius, shadows, typography, useTheme } from "@/theme";

function extractTokenValue(rawInput: string): string {
    const trimmed = rawInput.trim();
    const match = trimmed.match(/[?&]token=([A-Za-z0-9_\-]+)/);
    return match?.[1] ?? trimmed;
}

export default function AcceptInviteScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{ token?: string }>();
    const initialToken = typeof params.token === "string" ? params.token : "";
    const { user, status, completeAuthenticatedSession } = useAuth();

    const [tokenInput, setTokenInput] = useState(initialToken);
    const [preview, setPreview] = useState<InvitationPreviewResponse | null>(null);
    const [loadingPreview, setLoadingPreview] = useState(Boolean(initialToken));
    const [fullName, setFullName] = useState("");
    const [phone, setPhone] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const loadPreview = async (rawToken: string) => {
        const cleanToken = extractTokenValue(rawToken);
        if (!cleanToken) {
            setErrorMsg("Paste your invitation link or token to continue.");
            return;
        }
        setLoadingPreview(true);
        setErrorMsg(null);
        try {
            const info = await teamApi.previewInvitation(cleanToken);
            setPreview(info);
            setTokenInput(cleanToken);
            if (!fullName && info.invitee_name) {
                setFullName(info.invitee_name);
            }
        } catch (err) {
            setPreview(null);
            setErrorMsg(
                err instanceof ApiClientError
                    ? err.message
                    : "Invitation token is invalid or has expired.",
            );
        } finally {
            setLoadingPreview(false);
        }
    };

    useEffect(() => {
        if (initialToken) {
            void loadPreview(initialToken);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialToken]);

    const canAcceptDirectly =
        Boolean(preview?.user_exists) &&
        status === "authenticated" &&
        Boolean(user?.email);

    const handleAccept = async () => {
        if (!preview) return;
        setErrorMsg(null);

        if (!canAcceptDirectly && !password) {
            setErrorMsg(
                preview.user_exists
                    ? "Enter your existing WageTrack account password to confirm."
                    : "Create a strong password (at least 8 characters).",
            );
            return;
        }
        if (!preview.user_exists && password !== confirmPassword) {
            setErrorMsg("Passwords do not match.");
            return;
        }

        setSubmitting(true);
        try {
            const tokens = canAcceptDirectly ? await tokenStorage.getTokens() : null;
            const res = await teamApi.acceptInvitation(
                {
                    token: extractTokenValue(tokenInput),
                    ...(password ? { password } : {}),
                    ...(!preview.user_exists && fullName.trim()
                        ? { full_name: fullName.trim() }
                        : {}),
                    ...(!preview.user_exists && phone.trim() ? { phone: phone.trim() } : {}),
                },
                tokens?.access ?? null,
            );
            await completeAuthenticatedSession(res);
            router.replace("/");
        } catch (err) {
            setErrorMsg(
                err instanceof ApiClientError
                    ? err.message
                    : "Could not accept invitation. Please verify your details.",
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthWaveLayout showBack onBackPress={() => router.back()}>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 25 }]}>
                Accept Team Invitation
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Join your company workspace with your personal administrator account.
            </Text>

            {errorMsg ? (
                <View
                    className="mt-4 p-3.5"
                    style={{
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.dangerSoft,
                        borderWidth: 1,
                        borderColor: colors.dangerBorderSoft,
                    }}
                >
                    <Text style={[typography.caption, { color: colors.danger }]}>{errorMsg}</Text>
                </View>
            ) : null}

            {!preview ? (
                <View className="mt-6 gap-4">
                    <FormInput
                        label="Invitation Link or Token"
                        value={tokenInput}
                        onChangeText={setTokenInput}
                        variant="filled"
                        icon="key-outline"
                        autoCapitalize="none"
                        placeholder="Paste invitation token or link"
                    />
                    {loadingPreview ? (
                        <View className="items-center py-4">
                            <ActivityIndicator color={colors.primary} />
                        </View>
                    ) : (
                        <PrimaryButton
                            label="Verify Invitation"
                            icon="checkmark-circle-outline"
                            onPress={() => void loadPreview(tokenInput)}
                        />
                    )}
                </View>
            ) : (
                <View className="mt-5 gap-4">
                    <View
                        className="p-4"
                        style={[
                            shadows.card,
                            {
                                borderRadius: borderRadius.lg,
                                backgroundColor: colors.primarySoft,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            },
                        ]}
                    >
                        <View className="flex-row items-center gap-3">
                            <EmployeeAvatar
                                name={preview.company_name}
                                {...(preview.company_logo_url
                                    ? { imageUri: preview.company_logo_url }
                                    : {})}
                                size="md"
                            />
                            <View className="flex-1">
                                <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                    {preview.company_name}
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Invited as {preview.masked_email}
                                </Text>
                            </View>
                            <StatusBadge label={getRoleLabel(preview.role)} tone="primary" />
                        </View>
                    </View>

                    {canAcceptDirectly ? (
                        <View
                            className="flex-row items-center gap-2.5 p-3.5"
                            style={{
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.successSoft,
                            }}
                        >
                            <Ionicons
                                name="shield-checkmark-outline"
                                size={20}
                                color={colors.success}
                            />
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textMain, flex: 1 },
                                ]}
                            >
                                Signed in as {user?.email}. Tap below to connect this workspace to
                                your existing account.
                            </Text>
                        </View>
                    ) : preview.user_exists ? (
                        <FormInput
                            label="Existing Account Password"
                            value={password}
                            onChangeText={setPassword}
                            variant="filled"
                            icon="lock-closed-outline"
                            secureTextEntry
                            autoCapitalize="none"
                            placeholder="Enter your WageTrack password"
                            helperText="An account already exists for this email. Confirm your password to join."
                        />
                    ) : (
                        <>
                            <FormInput
                                label="Full Name"
                                value={fullName}
                                onChangeText={setFullName}
                                variant="filled"
                                icon="person-outline"
                                placeholder="Your full name"
                            />
                            <FormInput
                                label="Phone Number (Optional)"
                                value={phone}
                                onChangeText={setPhone}
                                variant="filled"
                                icon="call-outline"
                                keyboardType="phone-pad"
                                placeholder="+919800000000"
                            />
                            <FormInput
                                label="Create Password"
                                value={password}
                                onChangeText={setPassword}
                                variant="filled"
                                icon="lock-closed-outline"
                                secureTextEntry
                                autoCapitalize="none"
                                placeholder="Minimum 8 characters"
                            />
                            <FormInput
                                label="Confirm Password"
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                variant="filled"
                                icon="lock-closed-outline"
                                secureTextEntry
                                autoCapitalize="none"
                                placeholder="Re-enter password"
                            />
                        </>
                    )}

                    <PrimaryButton
                        label={`Accept & Join ${preview.company_name}`}
                        loading={submitting}
                        onPress={() => void handleAccept()}
                    />
                    <SecondaryButton
                        label="Use a Different Token"
                        tone="neutral"
                        onPress={() => {
                            setPreview(null);
                            setPassword("");
                            setConfirmPassword("");
                            setErrorMsg(null);
                        }}
                    />
                </View>
            )}
        </AuthWaveLayout>
    );
}
