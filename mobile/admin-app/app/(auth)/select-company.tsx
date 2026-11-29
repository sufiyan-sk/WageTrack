import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";

import { AuthWaveLayout, PrimaryButton, SecondaryButton } from "@/components";
import { useAuth } from "@/features/auth/AuthContext";
import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export default function SelectCompanyScreen() {
    const { memberships, selectCompany, signOut, user } = useAuth();
    const [selectedId, setSelectedId] = useState<string>(memberships[0]?.id ?? "");
    const [submitting, setSubmitting] = useState(false);

    const handleContinue = async () => {
        if (!selectedId) return;
        setSubmitting(true);
        try {
            await selectCompany(selectedId);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthWaveLayout>
            <Text style={[typography.displayHero, { color: colors.textMain, fontSize: 26 }]}>
                Select Company
            </Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                Signed in as {user?.email}. Choose which company workspace to open.
            </Text>

            <View className="mt-6 gap-3">
                {memberships.map((item) => {
                    const active = item.id === selectedId;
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
                            <View className="flex-1 pr-3">
                                <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                    {item.name}
                                </Text>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginTop: 2 },
                                    ]}
                                >
                                    Role: {item.role} · {item.currency_code} · {item.timezone}
                                </Text>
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
                    label="Continue to Dashboard"
                    loading={submitting}
                    disabled={!selectedId}
                    onPress={() => void handleContinue()}
                />
                <SecondaryButton label="Sign Out" tone="neutral" onPress={() => void signOut()} />
            </View>
        </AuthWaveLayout>
    );
}
