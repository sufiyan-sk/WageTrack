import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";

import { AppHeader, FormInput, OnboardingProgress, PrimaryButton } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { UploadImageFile } from "@/features/auth/types";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const companySchema = z.object({
    company_name: z.string().trim().min(2, "Company name is required."),
    industry: z.string().trim(),
    phone: z
        .string()
        .trim()
        .regex(/^\+?[1-9]\d{7,14}$/, "Enter a valid company phone number."),
    email: z.string().trim().email("Enter a valid email.").or(z.literal("")),
    address: z.string().trim().min(3, "Company address is required."),
    country: z.string().trim().min(2, "Country is required."),
    state: z.string().trim().min(2, "State is required."),
    city: z.string().trim().min(2, "City is required."),
    postal_code: z.string().trim().min(4, "Postal code is required."),
    timezone: z.string().trim().min(2, "Timezone is required."),
    currency_code: z.string().trim().length(3, "Use 3-letter currency code (e.g. INR)."),
});

type CompanyFormValues = z.infer<typeof companySchema>;

export default function CompanyDetailsScreen() {
    const { onboardingToken, onboardingStatus, refreshOnboardingStatus } = useAuth();
    const [logoFile, setLogoFile] = useState<UploadImageFile | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);

    const saved = onboardingStatus?.company_details;

    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<CompanyFormValues>({
        resolver: zodResolver(companySchema),
        defaultValues: {
            company_name: saved?.company_name ?? "",
            industry: saved?.industry ?? "",
            phone: saved?.phone ?? "+91",
            email: saved?.email ?? "",
            address: saved?.address ?? "",
            country: saved?.country ?? "India",
            state: saved?.state ?? "",
            city: saved?.city ?? "",
            postal_code: saved?.postal_code ?? "",
            timezone: saved?.timezone ?? "Asia/Kolkata",
            currency_code: saved?.currency_code ?? "INR",
        },
    });

    const pickLogo = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7,
        });
        const asset = res.assets?.[0];
        if (!res.canceled && asset) {
            setLogoFile({
                uri: asset.uri,
                fileName: asset.fileName ?? null,
                mimeType: asset.mimeType ?? null,
                file: (asset as { file?: Blob | null }).file ?? null,
            });
        }
    };

    const onSubmit = async (values: CompanyFormValues) => {
        if (!onboardingToken) return;
        setServerError(null);
        try {
            await authApi.saveCompanyDetails(onboardingToken, {
                ...values,
                phone: values.phone.replace(/[\s\-()]/g, ""),
                currency_code: values.currency_code.toUpperCase(),
                logo_file: logoFile,
            });
            await refreshOnboardingStatus();
            router.push("/(onboarding)/branches");
        } catch (err) {
            setServerError(
                err instanceof ApiClientError ? err.message : "Could not save company details.",
            );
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
                        title="Company Details"
                        subtitle="Step 2 · Organization & Regional Settings"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    <OnboardingProgress currentStep={2} stepTitle="Company Profile" />

                    {/* Optional Company Logo */}
                    <TouchableOpacity
                        onPress={() => void pickLogo()}
                        activeOpacity={0.85}
                        className="mb-4 flex-row items-center gap-3.5 p-3.5"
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
                        <View
                            style={{
                                width: 52,
                                height: 52,
                                borderRadius: 16,
                                backgroundColor: colors.primarySoft,
                                alignItems: "center",
                                justifyContent: "center",
                                overflow: "hidden",
                            }}
                        >
                            {logoFile ? (
                                <Image
                                    source={{ uri: logoFile.uri }}
                                    style={{ width: 52, height: 52 }}
                                />
                            ) : (
                                <Ionicons
                                    name="business-outline"
                                    size={iconSizes.lg}
                                    color={colors.primary}
                                />
                            )}
                        </View>
                        <View className="flex-1">
                            <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                {logoFile ? "Company Logo Selected" : "Upload Company Logo"}
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Optional · Shown on payslips and reports
                            </Text>
                        </View>
                        <Ionicons
                            name="chevron-forward"
                            size={iconSizes.sm}
                            color={colors.primary}
                        />
                    </TouchableOpacity>

                    {serverError ? (
                        <View
                            className="mb-4 p-3"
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

                    <View
                        className="gap-4 p-4"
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
                        <Controller
                            control={control}
                            name="company_name"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Company Name *"
                                    value={value}
                                    onChangeText={onChange}
                                    placeholder="e.g. Apex Build & Logistics"
                                    {...(errors.company_name?.message
                                        ? { error: errors.company_name.message }
                                        : {})}
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="industry"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Business Type / Industry"
                                    value={value}
                                    onChangeText={onChange}
                                    placeholder="e.g. Construction, Manufacturing, Retail"
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="phone"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Company Phone *"
                                    value={value}
                                    onChangeText={onChange}
                                    keyboardType="phone-pad"
                                    placeholder="+919820100000"
                                    {...(errors.phone?.message
                                        ? { error: errors.phone.message }
                                        : {})}
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="email"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Company Email (Optional)"
                                    value={value}
                                    onChangeText={onChange}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    placeholder="accounts@company.com"
                                    {...(errors.email?.message
                                        ? { error: errors.email.message }
                                        : {})}
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="address"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Registered Address *"
                                    value={value}
                                    onChangeText={onChange}
                                    multiline
                                    placeholder="Street, Industrial Area / Landmark"
                                    {...(errors.address?.message
                                        ? { error: errors.address.message }
                                        : {})}
                                />
                            )}
                        />

                        <View className="flex-row gap-3">
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="city"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="City *"
                                            value={value}
                                            onChangeText={onChange}
                                            placeholder="Mumbai"
                                            {...(errors.city?.message
                                                ? { error: errors.city.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="state"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="State *"
                                            value={value}
                                            onChangeText={onChange}
                                            placeholder="Maharashtra"
                                            {...(errors.state?.message
                                                ? { error: errors.state.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                        </View>

                        <View className="flex-row gap-3">
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="postal_code"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="Postal Code *"
                                            value={value}
                                            onChangeText={onChange}
                                            placeholder="400001"
                                            {...(errors.postal_code?.message
                                                ? { error: errors.postal_code.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="country"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="Country *"
                                            value={value}
                                            onChangeText={onChange}
                                            placeholder="India"
                                            {...(errors.country?.message
                                                ? { error: errors.country.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                        </View>

                        <View className="flex-row gap-3">
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="currency_code"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="Currency *"
                                            value={value}
                                            onChangeText={onChange}
                                            autoCapitalize="characters"
                                            placeholder="INR"
                                            {...(errors.currency_code?.message
                                                ? { error: errors.currency_code.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                            <View className="min-w-0 flex-1">
                                <Controller
                                    control={control}
                                    name="timezone"
                                    render={({ field: { onChange, value } }) => (
                                        <FormInput
                                            label="Timezone *"
                                            value={value}
                                            onChangeText={onChange}
                                            autoCapitalize="none"
                                            placeholder="Asia/Kolkata"
                                            {...(errors.timezone?.message
                                                ? { error: errors.timezone.message }
                                                : {})}
                                        />
                                    )}
                                />
                            </View>
                        </View>

                        <View className="mt-2">
                            <PrimaryButton
                                label="Next: Branch Setup"
                                icon="arrow-forward"
                                loading={isSubmitting}
                                onPress={() => void handleSubmit(onSubmit)()}
                            />
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
