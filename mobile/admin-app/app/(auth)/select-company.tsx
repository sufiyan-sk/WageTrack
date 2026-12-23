import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import {
    AuthWaveLayout,
    EmployeeAvatar,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { ApiClientError } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import { getRoleLabel } from "@/features/auth/permissions";
import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

export default function SelectCompanyScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{ mode?: string }>();
    const isSwitchMode = params.mode === "switch";
    const { memberships, activeCompanyId, selectCompany, signOut, user } = useAuth();
    const [selectedId, setSelectedId] = useState<string>(
        activeCompanyId ?? memberships[0]?.id ?? "",
    );
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const handleContinue = async () => {
        if (!selectedId) return;
        setSubmitting(true);
        setErrorMsg(null);
        try {
            await selectCompany(selectedId);
            router.replace("/");
        } catch (err) {
            setErrorMsg(
                err instanceof ApiClientError
                    ? err.message
                    : "Unable to open this company workspace.",
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthWaveLayout
            showBack={isSwitchMode}
            onBackPress={() => router.back()}
        >
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 26 }]}>
                {isSwitchMode ? "Switch Company" : "Select Company"}
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Signed in as {user?.email}. Choose which company workspace to open.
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

            <View className="mt-6 gap-3">
                {memberships.map((item) => {
                    const active = item.id === selectedId;
                    const isCurrent = isSwitchMode && item.id === activeCompanyId;
                    return (
                        <TouchableOpacity
                            key={item.id}
                            onPress={() => setSelectedId(item.id)}
                            activeOpacity={0.85}
                            className="flex-row items-center justify-between p-4"
                            style={[
                                shadows.card,
                                {
                                    borderRadius: borderRadius.lg,
                                    backgroundColor: active ? colors.primarySoft : colors.surface,
                                    borderWidth: 1.5,
                                    borderColor: active ? colors.primary : colors.borderSubtle,
                                },
                            ]}
                        >
                            <View className="flex-1 flex-row items-center gap-3 pr-3">
                                <EmployeeAvatar
                                    name={item.name}
                                    {...(item.logo_url ? { imageUri: item.logo_url } : {})}
                                    size="md"
                                />
                                <View className="flex-1">
                                    <View className="flex-row items-center gap-2">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.textMain, flexShrink: 1 },
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {item.name}
                                        </Text>
                                        {isCurrent ? (
                                            <StatusBadge label="Current" tone="success" />
                                        ) : null}
                                    </View>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary, marginTop: 3 },
                                        ]}
                                        numberOfLines={1}
                                    >
                                        {getRoleLabel(item.role)} · {item.currency_code} ·{" "}
                                        {item.timezone}
                                    </Text>
                                </View>
                            </View>
                            <Ionicons
                                name={active ? "checkmark-circle" : "ellipse-outline"}
                                size={iconSizes.lg}
                                color={active ? colors.primary : colors.textMuted}
                            />
                        </TouchableOpacity>
                    );
                })}
            </View>

            <View className="mt-6 gap-3">
                <PrimaryButton
                    label={isSwitchMode ? "Switch to Selected Company" : "Continue to Dashboard"}
                    loading={submitting}
                    disabled={!selectedId}
                    onPress={() => void handleContinue()}
                />
                {isSwitchMode ? (
                    <SecondaryButton
                        label="Cancel"
                        tone="neutral"
                        onPress={() => router.back()}
                    />
                ) : (
                    <SecondaryButton
                        label="Sign Out"
                        tone="neutral"
                        onPress={() => void signOut()}
                    />
                )}
            </View>
        </AuthWaveLayout>
    );
}
