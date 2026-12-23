import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Switch, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, ErrorState, LoadingState, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { DateFormatOption, ThemeMode, UserPreferencesData } from "@/features/auth/types";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

const NOTIFICATION_TOGGLES: {
    key: keyof Pick<
        UserPreferencesData,
        | "notify_attendance"
        | "notify_employees"
        | "notify_salary_payments"
        | "notify_advances_bonuses"
        | "notify_account_alerts"
        | "notify_admin_invitations"
    >;
    label: string;
    subtitle: string;
}[] = [
    {
        key: "notify_attendance",
        label: "Attendance Reminders",
        subtitle: "Pending attendance & daily check-in alerts",
    },
    {
        key: "notify_employees",
        label: "Employee Updates",
        subtitle: "Onboarding, branch transfers & status changes",
    },
    {
        key: "notify_salary_payments",
        label: "Salary Payments",
        subtitle: "Payroll finalizations & payment confirmations",
    },
    {
        key: "notify_advances_bonuses",
        label: "Advances & Bonuses",
        subtitle: "Advance recoveries & bonus entries",
    },
    {
        key: "notify_account_alerts",
        label: "Account Security Alerts",
        subtitle: "New logins, password, email & role updates",
    },
    {
        key: "notify_admin_invitations",
        label: "Admin Invitations",
        subtitle: "Team invites accepted, resent, or revoked",
    },
];

export default function PreferencesSettingsScreen() {
    const queryClient = useQueryClient();
    const { refreshUser } = useAuth();
    const { colors, isDark, setThemeMode } = useTheme();

    const prefsQuery = useQuery({
        queryKey: ["auth", "preferences"],
        queryFn: () => authApi.getPreferences(),
    });

    const [form, setForm] = useState<UserPreferencesData | null>(null);
    const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    useEffect(() => {
        if (prefsQuery.data) {
            setForm(prefsQuery.data);
        }
    }, [prefsQuery.data]);

    const saveMutation = useMutation({
        mutationFn: (payload: Partial<UserPreferencesData>) => authApi.updatePreferences(payload),
        onSuccess: async (updated) => {
            queryClient.setQueryData(["auth", "preferences"], updated);
            setForm(updated);
            setThemeMode(updated.theme_mode);
            await refreshUser();
            setFeedback({ tone: "success", text: "Preferences saved." });
        },
        onError: (err) => {
            setFeedback({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not save preferences.",
            });
        },
    });

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <ScrollView
                className="flex-1"
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: 36,
                }}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={prefsQuery.isRefetching && !prefsQuery.isLoading}
                        onRefresh={() => void prefsQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Preferences"
                    subtitle="Notifications, language, date format & display"
                    showBack
                    onBackPress={() => router.back()}
                />

                {prefsQuery.isLoading || !form ? (
                    <LoadingState count={3} />
                ) : prefsQuery.error ? (
                    <ErrorState
                        title="Could not load preferences"
                        message="Check your connection and retry."
                        onRetry={() => void prefsQuery.refetch()}
                    />
                ) : (
                    <View className="gap-4">
                        {feedback ? (
                            <View
                                className="p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor:
                                        feedback.tone === "success"
                                            ? colors.successSoft
                                            : colors.dangerSoft,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color:
                                                feedback.tone === "success"
                                                    ? colors.success
                                                    : colors.danger,
                                        },
                                    ]}
                                >
                                    {feedback.text}
                                </Text>
                            </View>
                        ) : null}

                        {/* Notification Alerts */}
                        <View
                            className="p-4"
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
                                Notification Alerts
                            </Text>

                            <View className="mt-2">
                                {NOTIFICATION_TOGGLES.map((item, idx) => (
                                    <View
                                        key={item.key}
                                        className="flex-row items-center justify-between py-3"
                                        style={{
                                            borderBottomWidth:
                                                idx === NOTIFICATION_TOGGLES.length - 1 ? 0 : 1,
                                            borderBottomColor: colors.borderSubtle,
                                        }}
                                    >
                                        <View className="flex-1 pr-3">
                                            <Text
                                                style={[
                                                    typography.bodyMedium,
                                                    { color: colors.textMain },
                                                ]}
                                            >
                                                {item.label}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption,
                                                    { color: colors.textSecondary, marginTop: 1 },
                                                ]}
                                            >
                                                {item.subtitle}
                                            </Text>
                                        </View>
                                        <Switch
                                            value={form[item.key]}
                                            onValueChange={(val) =>
                                                setForm({ ...form, [item.key]: val })
                                            }
                                            trackColor={{
                                                false: colors.borderSubtle,
                                                true: colors.primaryLight,
                                            }}
                                            thumbColor={
                                                form[item.key]
                                                    ? colors.primary
                                                    : isDark
                                                      ? "#9D9AB5"
                                                      : "#f4f3f4"
                                            }
                                        />
                                    </View>
                                ))}
                            </View>
                        </View>

                        {/* Display & Formatting */}
                        <View
                            className="gap-3.5 p-4"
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
                                Display & Formatting
                            </Text>

                            <View>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginBottom: 6 },
                                    ]}
                                >
                                    Language
                                </Text>
                                <View className="flex-row gap-2">
                                    {(
                                        [
                                            { code: "en", label: "English" },
                                            { code: "hi", label: "Hindi" },
                                        ] as const
                                    ).map((opt) => {
                                        const active = form.preferred_language === opt.code;
                                        return (
                                            <TouchableOpacity
                                                key={opt.code}
                                                onPress={() =>
                                                    setForm({ ...form, preferred_language: opt.code })
                                                }
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: active
                                                        ? colors.primarySoft
                                                        : colors.background,
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.bodyMedium,
                                                        {
                                                            color: active
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                        },
                                                    ]}
                                                >
                                                    {opt.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginBottom: 6 },
                                    ]}
                                >
                                    Date Format
                                </Text>
                                <View className="flex-row gap-2">
                                    {(
                                        ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as DateFormatOption[]
                                    ).map((fmt) => {
                                        const active = form.date_format === fmt;
                                        return (
                                            <TouchableOpacity
                                                key={fmt}
                                                onPress={() => setForm({ ...form, date_format: fmt })}
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: active
                                                        ? colors.primarySoft
                                                        : colors.background,
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            fontWeight: "700",
                                                            color: active
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                        },
                                                    ]}
                                                >
                                                    {fmt}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginBottom: 6 },
                                    ]}
                                >
                                    Theme Preference
                                </Text>
                                <View className="flex-row gap-2">
                                    {(["LIGHT", "DARK", "SYSTEM"] as ThemeMode[]).map((mode) => {
                                        const active = form.theme_mode === mode;
                                        return (
                                            <TouchableOpacity
                                                key={mode}
                                                onPress={() => {
                                                    setForm({ ...form, theme_mode: mode });
                                                    setThemeMode(mode);
                                                }}
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: active
                                                        ? colors.primarySoft
                                                        : colors.background,
                                                    borderWidth: 1,
                                                    borderColor: active
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        {
                                                            fontWeight: "700",
                                                            color: active
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                        },
                                                    ]}
                                                >
                                                    {mode === "LIGHT"
                                                        ? "Light"
                                                        : mode === "DARK"
                                                          ? "Dark"
                                                          : "System"}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>
                        </View>

                        <PrimaryButton
                            label="Save Preferences"
                            loading={saveMutation.isPending}
                            onPress={() => saveMutation.mutate(form)}
                        />
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}
