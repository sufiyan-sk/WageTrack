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

import { AppHeader, FormInput, OnboardingProgress, PrimaryButton, StatusBadge } from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { UploadImageFile } from "@/features/auth/types";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const adminSchema = z.object({
    first_name: z.string().trim().min(1, "First name is required."),
    last_name: z.string().trim(),
    phone: z
        .string()
        .trim()
        .regex(/^\+?[1-9]\d{7,14}$/, "Enter a valid phone number (e.g. +919820144120)."),
});

type AdminFormValues = z.infer<typeof adminSchema>;

export default function AdminDetailsScreen() {
    const { onboardingToken, onboardingStatus, refreshOnboardingStatus, signOut } = useAuth();
    const [photoFile, setPhotoFile] = useState<UploadImageFile | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);

    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<AdminFormValues>({
        resolver: zodResolver(adminSchema),
        defaultValues: {
            first_name: onboardingStatus?.admin_details?.first_name ?? "",
            last_name: onboardingStatus?.admin_details?.last_name ?? "",
            phone: onboardingStatus?.admin_details?.phone ?? "+91",
        },
    });

    const pickPhoto = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7,
        });
        const asset = res.assets?.[0];
        if (!res.canceled && asset) {
            setPhotoFile({
                uri: asset.uri,
                fileName: asset.fileName ?? null,
                mimeType: asset.mimeType ?? null,
                file: (asset as { file?: Blob | null }).file ?? null,
            });
        }
    };

    const onSubmit = async (values: AdminFormValues) => {
        if (!onboardingToken) return;
        setServerError(null);
        try {
            await authApi.saveAdminDetails(onboardingToken, {
                first_name: values.first_name,
                last_name: values.last_name,
                phone: values.phone.replace(/[\s\-()]/g, ""),
                profile_image_file: photoFile,
            });
            await refreshOnboardingStatus();
            router.push("/(onboarding)/company-details");
        } catch (err) {
            setServerError(
                err instanceof ApiClientError ? err.message : "Could not save personal details.",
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
                        title="Admin Details"
                        subtitle="Step 1 · Company Owner Profile"
                        actions={[
                            {
                                icon: "log-out-outline",
                                accessibilityLabel: "Cancel onboarding and sign out",
                                onPress: () => void signOut(),
                            },
                        ]}
                    />

                    <OnboardingProgress currentStep={1} stepTitle="Personal Details" />

                    {/* Optional Profile Photo + Verified Email Card */}
                    <View
                        className="mb-4 flex-row items-center gap-4 p-4"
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
                        <TouchableOpacity
                            onPress={() => void pickPhoto()}
                            activeOpacity={0.8}
                            style={{
                                width: 64,
                                height: 64,
                                borderRadius: 32,
                                backgroundColor: colors.primarySoft,
                                alignItems: "center",
                                justifyContent: "center",
                                overflow: "hidden",
                            }}
                        >
                            {photoFile ? (
                                <Image
                                    source={{ uri: photoFile.uri }}
                                    style={{ width: 64, height: 64 }}
                                />
                            ) : (
                                <Ionicons
                                    name="camera-outline"
                                    size={iconSizes.lg}
                                    color={colors.primary}
                                />
                            )}
                        </TouchableOpacity>

                        <View className="flex-1">
                            <StatusBadge label="Email Verified" tone="success" />
                            <Text
                                style={[
                                    typography.bodyMedium,
                                    { color: colors.textMain, marginTop: 4 },
                                ]}
                                numberOfLines={1}
                            >
                                {onboardingStatus?.verified_email}
                            </Text>
                            <TouchableOpacity onPress={() => void pickPhoto()} activeOpacity={0.7}>
                                <Text
                                    style={[
                                        typography.micro,
                                        { color: colors.primary, marginTop: 4 },
                                    ]}
                                >
                                    {photoFile ? "Change Photo" : "Add Profile Photo (Optional)"}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>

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
                        <FormInput
                            label="Verified Email (Read-only)"
                            value={onboardingStatus?.verified_email ?? ""}
                            onChangeText={() => undefined}
                            editable={false}
                            icon="mail-outline"
                        />

                        <Controller
                            control={control}
                            name="first_name"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="First Name *"
                                    value={value}
                                    onChangeText={onChange}
                                    placeholder="e.g. Aarav"
                                    autoCapitalize="words"
                                    {...(errors.first_name?.message
                                        ? { error: errors.first_name.message }
                                        : {})}
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="last_name"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Last Name"
                                    value={value}
                                    onChangeText={onChange}
                                    placeholder="e.g. Mehta"
                                    autoCapitalize="words"
                                />
                            )}
                        />

                        <Controller
                            control={control}
                            name="phone"
                            render={({ field: { onChange, value } }) => (
                                <FormInput
                                    label="Mobile Number *"
                                    value={value}
                                    onChangeText={onChange}
                                    placeholder="+919820144120"
                                    keyboardType="phone-pad"
                                    icon="call-outline"
                                    {...(errors.phone?.message
                                        ? { error: errors.phone.message }
                                        : {})}
                                />
                            )}
                        />

                        <View className="mt-2">
                            <PrimaryButton
                                label="Next: Company Details"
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
