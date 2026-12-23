import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    RefreshControl,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ConfirmationDialog,
    ErrorState,
    FormInput,
    LoadingState,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import type { ActiveSessionItem } from "@/features/auth/types";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

function formatShortTimestamp(iso: string | null | undefined): string {
    if (!iso) return "—";
    try {
        return new Date(iso).toLocaleString();
    } catch {
        return iso;
    }
}

export default function SecuritySettingsScreen() {
    const { colors } = useTheme();
    const queryClient = useQueryClient();

    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [pwFeedback, setPwFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );
    const [sessionFeedback, setSessionFeedback] = useState<string | null>(null);
    const [revokeAllOpen, setRevokeAllOpen] = useState(false);
    const [pendingRevokeSession, setPendingRevokeSession] = useState<ActiveSessionItem | null>(
        null,
    );

    const sessionsQuery = useQuery({
        queryKey: ["auth", "sessions"],
        queryFn: () => authApi.getSessions(),
    });

    const changePwMutation = useMutation({
        mutationFn: () => authApi.changePassword(currentPassword, newPassword),
        onSuccess: (res) => {
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
            setPwFeedback({ tone: "success", text: res.detail });
        },
        onError: (err) => {
            setPwFeedback({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not change password.",
            });
        },
    });

    const revokeOneMutation = useMutation({
        mutationFn: (sessionId: string) => authApi.revokeSession(sessionId),
        onSuccess: async () => {
            setPendingRevokeSession(null);
            setSessionFeedback("Device session revoked.");
            await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
        },
    });

    const revokeOthersMutation = useMutation({
        mutationFn: () => authApi.revokeOtherSessions(),
        onSuccess: async (res) => {
            setRevokeAllOpen(false);
            setSessionFeedback(res.detail);
            await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
        },
    });

    const handlePasswordSubmit = () => {
        setPwFeedback(null);
        if (!currentPassword || !newPassword) {
            setPwFeedback({ tone: "error", text: "Enter your current and new password." });
            return;
        }
        if (newPassword.length < 8) {
            setPwFeedback({ tone: "error", text: "New password must be at least 8 characters." });
            return;
        }
        if (newPassword !== confirmPassword) {
            setPwFeedback({ tone: "error", text: "New passwords do not match." });
            return;
        }
        changePwMutation.mutate();
    };

    const sessionsData = sessionsQuery.data;

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <KeyboardAvoidingView
                className="flex-1"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                <ScrollView
                    className="flex-1"
                    contentContainerStyle={{
                        paddingHorizontal: spacing.screenHorizontal,
                        paddingBottom: 36,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={sessionsQuery.isRefetching && !sessionsQuery.isLoading}
                            onRefresh={() => void sessionsQuery.refetch()}
                            tintColor={colors.primary}
                        />
                    }
                >
                    <AppHeader
                        title="Security & Sessions"
                        subtitle="Password, logged-in devices & login history"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {/* Change Password */}
                    <View
                        className="mt-2 gap-3 p-4"
                        style={[
                            shadows.card,
                            {
                                borderRadius: borderRadius.xl,
                                backgroundColor: colors.surface,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Change Password
                        </Text>

                        {pwFeedback ? (
                            <View
                                className="p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor:
                                        pwFeedback.tone === "success"
                                            ? colors.successSoft
                                            : colors.dangerSoft,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color:
                                                pwFeedback.tone === "success"
                                                    ? colors.success
                                                    : colors.danger,
                                        },
                                    ]}
                                >
                                    {pwFeedback.text}
                                </Text>
                            </View>
                        ) : null}

                        <FormInput
                            label="Current Password"
                            value={currentPassword}
                            onChangeText={setCurrentPassword}
                            secureTextEntry
                            autoCapitalize="none"
                            icon="lock-closed-outline"
                            placeholder="Enter current password"
                        />
                        <FormInput
                            label="New Password"
                            value={newPassword}
                            onChangeText={setNewPassword}
                            secureTextEntry
                            autoCapitalize="none"
                            icon="key-outline"
                            placeholder="Minimum 8 characters"
                        />
                        <FormInput
                            label="Confirm New Password"
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            secureTextEntry
                            autoCapitalize="none"
                            icon="checkmark-circle-outline"
                            placeholder="Re-enter new password"
                        />

                        <PrimaryButton
                            label="Update Password"
                            size="md"
                            loading={changePwMutation.isPending}
                            onPress={handlePasswordSubmit}
                        />
                    </View>

                    {/* Active Sessions */}
                    <View
                        className="mt-4 gap-3 p-4"
                        style={[
                            shadows.card,
                            {
                                borderRadius: borderRadius.xl,
                                backgroundColor: colors.surface,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            },
                        ]}
                    >
                        <View className="flex-row items-center justify-between gap-2">
                            <View className="flex-1">
                                <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                    Active Devices
                                </Text>
                                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                    Sign out of unrecognized devices immediately.
                                </Text>
                            </View>
                        </View>

                        {sessionFeedback ? (
                            <View
                                className="p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: colors.successSoft,
                                }}
                            >
                                <Text style={[typography.caption, { color: colors.success }]}>
                                    {sessionFeedback}
                                </Text>
                            </View>
                        ) : null}

                        {sessionsQuery.isLoading ? (
                            <LoadingState count={2} />
                        ) : sessionsQuery.error || !sessionsData ? (
                            <ErrorState
                                title="Could not load sessions"
                                message="Check your connection and retry."
                                onRetry={() => void sessionsQuery.refetch()}
                            />
                        ) : (
                            <>
                                {sessionsData.active_sessions.map((sess) => (
                                    <View
                                        key={sess.id}
                                        className="flex-row items-center justify-between p-3"
                                        style={{
                                            borderRadius: borderRadius.lg,
                                            backgroundColor: colors.background,
                                            borderWidth: 1,
                                            borderColor: sess.is_current
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        }}
                                    >
                                        <View className="flex-1 pr-2">
                                            <View className="flex-row items-center gap-2">
                                                <Ionicons
                                                    name={
                                                        sess.platform === "web"
                                                            ? "globe-outline"
                                                            : "phone-portrait-outline"
                                                    }
                                                    size={16}
                                                    color={colors.primaryDark}
                                                />
                                                <Text
                                                    style={[
                                                        typography.bodyMedium,
                                                        { color: colors.textMain, flexShrink: 1 },
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {sess.device_name}
                                                </Text>
                                                {sess.is_current ? (
                                                    <StatusBadge label="This Device" tone="success" />
                                                ) : null}
                                            </View>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 3 },
                                                ]}
                                            >
                                                {sess.active_company_name ?? "Account Session"} ·{" "}
                                                {sess.ip_address || "IP unavailable"}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textMuted, marginTop: 1 },
                                                ]}
                                            >
                                                Active: {formatShortTimestamp(sess.last_active_at)}
                                            </Text>
                                        </View>

                                        {!sess.is_current ? (
                                            <TouchableOpacity
                                                onPress={() => setPendingRevokeSession(sess)}
                                                activeOpacity={0.8}
                                                className="px-3 py-1.5"
                                                style={{
                                                    borderRadius: borderRadius.pill,
                                                    backgroundColor: colors.dangerSoft,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.danger, fontWeight: "700" },
                                                    ]}
                                                >
                                                    Revoke
                                                </Text>
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                ))}

                                {sessionsData.active_sessions.some((s) => !s.is_current) ? (
                                    <SecondaryButton
                                        label="Logout From All Other Devices"
                                        tone="danger"
                                        size="md"
                                        loading={revokeOthersMutation.isPending}
                                        onPress={() => setRevokeAllOpen(true)}
                                    />
                                ) : null}
                            </>
                        )}
                    </View>

                    {/* Login History */}
                    {sessionsData && sessionsData.login_history.length > 0 ? (
                        <View
                            className="mt-4 gap-2.5 p-4"
                            style={[
                                shadows.card,
                                {
                                    borderRadius: borderRadius.xl,
                                    backgroundColor: colors.surface,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                },
                            ]}
                        >
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Recent Login History
                            </Text>
                            {sessionsData.login_history.slice(0, 8).map((entry) => (
                                <View
                                    key={entry.id}
                                    className="flex-row items-center justify-between py-2"
                                    style={{
                                        borderBottomWidth: 1,
                                        borderBottomColor: colors.borderSubtle,
                                    }}
                                >
                                    <View className="flex-1 pr-2">
                                        <Text
                                            style={[typography.bodyMedium, { color: colors.textMain }]}
                                        >
                                            {entry.company_name ?? "Account Sign In"} (
                                            {entry.method})
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary, marginTop: 1 },
                                            ]}
                                        >
                                            {formatShortTimestamp(entry.created_at)}
                                        </Text>
                                    </View>
                                    <Text style={[typography.caption, { color: colors.textMuted }]}>
                                        {entry.ip_address || "—"}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    ) : null}
                </ScrollView>
            </KeyboardAvoidingView>

            <ConfirmationDialog
                visible={pendingRevokeSession !== null}
                title="Revoke Device Session?"
                message={`Sign out ${pendingRevokeSession?.device_name ?? "this device"} immediately?`}
                confirmLabel="Revoke Session"
                tone="danger"
                onCancel={() => setPendingRevokeSession(null)}
                onConfirm={() => {
                    if (pendingRevokeSession) {
                        revokeOneMutation.mutate(pendingRevokeSession.id);
                    }
                }}
            />

            <ConfirmationDialog
                visible={revokeAllOpen}
                title="Log Out All Other Devices?"
                message="All other active sessions and refresh tokens will be invalidated immediately."
                confirmLabel="Log Out Others"
                tone="danger"
                onCancel={() => setRevokeAllOpen(false)}
                onConfirm={() => revokeOthersMutation.mutate()}
            />
        </SafeAreaView>
    );
}
