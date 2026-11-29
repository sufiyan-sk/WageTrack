import { router } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, OnboardingProgress, PrimaryButton, SummaryCard } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

function generateUuidV4(): string {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

export default function OnboardingReviewScreen() {
    const { onboardingToken, onboardingStatus, completeOnboardingSession } = useAuth();
    const idempotencyKeyRef = useRef<string>(generateUuidV4());
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const admin = onboardingStatus?.admin_details;
    const company = onboardingStatus?.company_details;
    const branches = onboardingStatus?.branches_data?.branches ?? [];

    const handleCreateCompany = async () => {
        if (!onboardingToken) return;
        setSubmitting(true);
        setErrorMsg(null);
        try {
            const res = await authApi.completeOnboarding(
                onboardingToken,
                idempotencyKeyRef.current,
            );
            await completeOnboardingSession(res);
            router.replace("/(onboarding)/success");
        } catch (err) {
            setErrorMsg(
                err instanceof ApiClientError
                    ? err.message
                    : "Failed to create company. Your data is safe—please retry.",
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <SafeAreaView className="flex-1" style={{ backgroundColor: colors.background }}>
            <ScrollView
                contentContainerStyle={{
                    paddingHorizontal: spacing.screenHorizontal,
                    paddingBottom: 32,
                }}
                showsVerticalScrollIndicator={false}
            >
                <AppHeader
                    title="Review & Confirm"
                    subtitle="Step 4 · Final Check Before Creation"
                    showBack
                    onBackPress={() => router.back()}
                />

                <OnboardingProgress currentStep={4} stepTitle="Review Summary" />

                <SummaryCard
                    badgeText="READY TO CREATE"
                    title="Company Workspace"
                    heroValue={company?.company_name ?? "Your Company"}
                    subtitle={`${company?.city ?? ""}, ${company?.state ?? ""} · ${company?.currency_code ?? "INR"}`}
                    metrics={[
                        { label: "Owner", value: admin?.first_name ?? "Admin" },
                        { label: "Branches", value: `${Math.max(1, branches.length)}` },
                        { label: "Timezone", value: company?.timezone ?? "Asia/Kolkata" },
                    ]}
                />

                {errorMsg ? (
                    <View
                        className="mt-4 p-3.5"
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

                {/* Admin Summary */}
                <View
                    className="mt-4 p-4"
                    style={[
                        shadows.card,
                        {
                            backgroundColor: colors.surface,
                            borderRadius: borderRadius.lg,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        },
                    ]}
                >
                    <View className="flex-row items-center justify-between">
                        <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                            Admin Personal Details
                        </Text>
                        <TouchableOpacity
                            onPress={() => router.push("/(onboarding)/admin-details")}
                        >
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.primary, fontWeight: "700" },
                                ]}
                            >
                                Edit
                            </Text>
                        </TouchableOpacity>
                    </View>
                    <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                        {admin?.first_name} {admin?.last_name}
                    </Text>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                    >
                        {onboardingStatus?.verified_email} · {admin?.phone}
                    </Text>
                </View>

                {/* Company Summary */}
                <View
                    className="mt-3 p-4"
                    style={[
                        shadows.card,
                        {
                            backgroundColor: colors.surface,
                            borderRadius: borderRadius.lg,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        },
                    ]}
                >
                    <View className="flex-row items-center justify-between">
                        <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                            Company Information
                        </Text>
                        <TouchableOpacity
                            onPress={() => router.push("/(onboarding)/company-details")}
                        >
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.primary, fontWeight: "700" },
                                ]}
                            >
                                Edit
                            </Text>
                        </TouchableOpacity>
                    </View>
                    <Text style={[typography.body, { color: colors.textSecondary, marginTop: 6 }]}>
                        {company?.company_name}
                        {company?.industry ? ` · ${company.industry}` : ""}
                    </Text>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                    >
                        {company?.address}, {company?.city}, {company?.state} {company?.postal_code}
                    </Text>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                    >
                        {company?.phone} · {company?.country} · {company?.currency_code}
                    </Text>
                </View>

                {/* Branches Summary */}
                <View
                    className="mt-3 p-4"
                    style={[
                        shadows.card,
                        {
                            backgroundColor: colors.surface,
                            borderRadius: borderRadius.lg,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        },
                    ]}
                >
                    <View className="flex-row items-center justify-between">
                        <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                            Initial Branches ({Math.max(1, branches.length)})
                        </Text>
                        <TouchableOpacity onPress={() => router.push("/(onboarding)/branches")}>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.primary, fontWeight: "700" },
                                ]}
                            >
                                Edit
                            </Text>
                        </TouchableOpacity>
                    </View>
                    {branches.length === 0 ? (
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 6 },
                            ]}
                        >
                            Default branch: {company?.company_name}
                        </Text>
                    ) : (
                        branches.map((br, idx) => (
                            <Text
                                key={idx}
                                style={[
                                    typography.caption,
                                    { color: colors.textSecondary, marginTop: 4 },
                                ]}
                            >
                                • {br.name}
                                {br.city ? ` (${br.city})` : ""}
                            </Text>
                        ))
                    )}
                </View>

                <View className="mt-6">
                    <PrimaryButton
                        label="Create My Company"
                        icon="checkmark-circle-outline"
                        loading={submitting}
                        onPress={() => void handleCreateCompany()}
                    />
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
