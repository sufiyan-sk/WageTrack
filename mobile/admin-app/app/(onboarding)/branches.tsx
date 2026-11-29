import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    FormInput,
    OnboardingProgress,
    PrimaryButton,
    SecondaryButton,
} from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { OnboardingBranchItem } from "@/features/auth/types";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

function emptyBranch(): OnboardingBranchItem {
    return {
        name: "",
        address: "",
        city: "",
        state: "",
        postal_code: "",
        latitude: "",
        longitude: "",
    };
}

export default function BranchesSetupScreen() {
    const { onboardingToken, onboardingStatus, refreshOnboardingStatus } = useAuth();
    const saved = onboardingStatus?.branches_data;
    const companyInfo = onboardingStatus?.company_details;

    const [hasMultiple, setHasMultiple] = useState<boolean>(saved?.has_multiple_branches ?? false);
    const [branches, setBranches] = useState<OnboardingBranchItem[]>(
        saved?.branches && saved.branches.length > 0 ? saved.branches : [emptyBranch()],
    );
    const [saving, setSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const updateBranchField = (index: number, field: keyof OnboardingBranchItem, value: string) => {
        setBranches((prev) =>
            prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
        );
    };

    const handleContinue = async () => {
        if (!onboardingToken) return;
        setErrorMsg(null);

        if (hasMultiple) {
            const invalid = branches.some((b) => b.name.trim().length === 0);
            if (invalid || branches.length === 0) {
                setErrorMsg("Enter a branch name for each branch.");
                return;
            }
        }

        setSaving(true);
        try {
            const payloadBranches = hasMultiple
                ? branches.map((b) => ({
                      ...b,
                      latitude: b.latitude?.trim() ? b.latitude.trim() : null,
                      longitude: b.longitude?.trim() ? b.longitude.trim() : null,
                  }))
                : [];

            await authApi.saveBranches(onboardingToken, {
                has_multiple_branches: hasMultiple,
                branches: payloadBranches,
            });
            await refreshOnboardingStatus();
            router.push("/(onboarding)/review");
        } catch (err) {
            setErrorMsg(
                err instanceof ApiClientError ? err.message : "Could not save branch setup.",
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <SafeAreaView className="flex-1" style={{ backgroundColor: colors.background }}>
            <KeyboardAvoidingView
                className="flex-1"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                <ScrollView
                    contentContainerStyle={{
                        paddingHorizontal: spacing.screenHorizontal,
                        paddingBottom: 32,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <AppHeader
                        title="Branch Setup"
                        subtitle="Step 3 · Workplaces & Sites"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    <OnboardingProgress currentStep={3} stepTitle="Initial Branches" />

                    <View
                        className="p-4"
                        style={[
                            shadows.card,
                            {
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                borderWidth: 1,
                                borderColor: colors.borderSubtle,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            Does your company have multiple branches?
                        </Text>
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 4 },
                            ]}
                        >
                            You can always add or edit branches later in Settings.
                        </Text>

                        <View className="mt-4 flex-row gap-3">
                            {[
                                { label: "No, Single Location", val: false },
                                { label: "Yes, Multiple", val: true },
                            ].map((opt) => {
                                const active = hasMultiple === opt.val;
                                return (
                                    <TouchableOpacity
                                        key={opt.label}
                                        onPress={() => setHasMultiple(opt.val)}
                                        activeOpacity={0.8}
                                        className="flex-1 items-center py-3"
                                        style={{
                                            borderRadius: borderRadius.md,
                                            backgroundColor: active
                                                ? colors.primarySoft
                                                : colors.surfaceMuted,
                                            borderWidth: 1.5,
                                            borderColor: active
                                                ? colors.primary
                                                : colors.borderSubtle,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                {
                                                    color: active
                                                        ? colors.primaryDark
                                                        : colors.textSecondary,
                                                    fontWeight: active ? "700" : "500",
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

                    {errorMsg ? (
                        <View
                            className="mt-4 p-3"
                            style={{
                                borderRadius: borderRadius.md,
                                backgroundColor: colors.dangerSoft,
                            }}
                        >
                            <Text style={[typography.caption, { color: colors.danger }]}>
                                {errorMsg}
                            </Text>
                        </View>
                    ) : null}

                    {!hasMultiple ? (
                        <View
                            className="mt-4 p-4"
                            style={[
                                shadows.card,
                                {
                                    backgroundColor: colors.primarySoft,
                                    borderRadius: borderRadius.lg,
                                    borderWidth: 1,
                                    borderColor: "#DCD5FA",
                                },
                            ]}
                        >
                            <Text style={[typography.micro, { color: colors.primary }]}>
                                AUTO-DEFAULT BRANCH
                            </Text>
                            <Text
                                style={[
                                    typography.cardTitle,
                                    { color: colors.primaryDark, marginTop: 4 },
                                ]}
                            >
                                {companyInfo?.company_name || "Main Branch"}
                            </Text>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textSecondary, marginTop: 2 },
                                ]}
                            >
                                {companyInfo?.city
                                    ? `${companyInfo.address}, ${companyInfo.city}, ${companyInfo.state}`
                                    : "Created automatically using your company details"}
                            </Text>
                        </View>
                    ) : (
                        <View className="mt-4 gap-4">
                            {branches.map((branch, idx) => (
                                <View
                                    key={idx}
                                    className="gap-3 p-4"
                                    style={[
                                        shadows.card,
                                        {
                                            backgroundColor: colors.surface,
                                            borderRadius: borderRadius.xl,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                        },
                                    ]}
                                >
                                    <View className="flex-row items-center justify-between">
                                        <Text
                                            style={[
                                                typography.cardTitle,
                                                { color: colors.primaryDark },
                                            ]}
                                        >
                                            Branch #{idx + 1}
                                        </Text>
                                        {branches.length > 1 ? (
                                            <TouchableOpacity
                                                onPress={() =>
                                                    setBranches((prev) =>
                                                        prev.filter((_, i) => i !== idx),
                                                    )
                                                }
                                            >
                                                <Ionicons
                                                    name="trash-outline"
                                                    size={iconSizes.md}
                                                    color={colors.danger}
                                                />
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>

                                    <FormInput
                                        label="Branch Name *"
                                        value={branch.name}
                                        onChangeText={(t) => updateBranchField(idx, "name", t)}
                                        placeholder="e.g. North Depot"
                                    />
                                    <FormInput
                                        label="Address"
                                        value={branch.address}
                                        onChangeText={(t) => updateBranchField(idx, "address", t)}
                                        placeholder="Plot / Street"
                                    />
                                    <View className="flex-row gap-2.5">
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="City"
                                                value={branch.city}
                                                onChangeText={(t) =>
                                                    updateBranchField(idx, "city", t)
                                                }
                                                placeholder="City"
                                            />
                                        </View>
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="State"
                                                value={branch.state}
                                                onChangeText={(t) =>
                                                    updateBranchField(idx, "state", t)
                                                }
                                                placeholder="State"
                                            />
                                        </View>
                                    </View>
                                    <FormInput
                                        label="Postal Code"
                                        value={branch.postal_code}
                                        onChangeText={(t) =>
                                            updateBranchField(idx, "postal_code", t)
                                        }
                                        placeholder="400001"
                                    />
                                    <View className="flex-row gap-2.5">
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="Latitude (Optional)"
                                                value={branch.latitude ?? ""}
                                                onChangeText={(t) =>
                                                    updateBranchField(idx, "latitude", t)
                                                }
                                                keyboardType="decimal-pad"
                                                placeholder="19.0760"
                                            />
                                        </View>
                                        <View className="min-w-0 flex-1">
                                            <FormInput
                                                label="Longitude (Optional)"
                                                value={branch.longitude ?? ""}
                                                onChangeText={(t) =>
                                                    updateBranchField(idx, "longitude", t)
                                                }
                                                keyboardType="decimal-pad"
                                                placeholder="72.8777"
                                            />
                                        </View>
                                    </View>
                                </View>
                            ))}

                            <SecondaryButton
                                label="Add Another Branch"
                                icon="add-circle-outline"
                                onPress={() => setBranches((prev) => [...prev, emptyBranch()])}
                            />
                        </View>
                    )}

                    <View className="mt-6">
                        <PrimaryButton
                            label="Next: Review & Confirm"
                            icon="arrow-forward"
                            loading={saving}
                            onPress={() => void handleContinue()}
                        />
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
