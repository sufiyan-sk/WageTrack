import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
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
    EmployeeAvatar,
    FormInput,
    OtpCodeInput,
    PrimaryButton,
    SecondaryButton,
} from "@/components";
import { ApiClientError, authApi } from "@/features/auth/authApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { UploadImageFile } from "@/features/auth/types";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

type AccountTab = "profile" | "email" | "phone";

export default function AccountSettingsScreen() {
    const { colors } = useTheme();
    const params = useLocalSearchParams<{ tab?: string }>();
    const initialTab: AccountTab =
        params.tab === "email" || params.tab === "phone" ? params.tab : "profile";
    const { user, refreshUser, signOut } = useAuth();

    const [activeTab, setActiveTab] = useState<AccountTab>(initialTab);

    // Profile state
    const [firstName, setFirstName] = useState(user?.first_name ?? "");
    const [lastName, setLastName] = useState(user?.last_name ?? "");
    const [preferredLang, setPreferredLang] = useState<"en" | "hi">(
        user?.preferred_language ?? "en",
    );
    const [photoFile, setPhotoFile] = useState<UploadImageFile | null>(null);
    const [profileBusy, setProfileBusy] = useState(false);
    const [profileMsg, setProfileMsg] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    // Email change state
    const [newEmail, setNewEmail] = useState("");
    const [emailOtp, setEmailOtp] = useState("");
    const [emailStep, setEmailStep] = useState<"input" | "verify" | "done">("input");
    const [emailBusy, setEmailBusy] = useState(false);
    const [emailMsg, setEmailMsg] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    // Phone change state
    const [newPhone, setNewPhone] = useState("+91");
    const [phoneOtp, setPhoneOtp] = useState("");
    const [phoneStep, setPhoneStep] = useState<"input" | "verify">("input");
    const [phoneBusy, setPhoneBusy] = useState(false);
    const [phoneMsg, setPhoneMsg] = useState<{ tone: "success" | "error"; text: string } | null>(
        null,
    );

    useEffect(() => {
        if (params.tab === "email" || params.tab === "phone" || params.tab === "profile") {
            setActiveTab(params.tab);
        }
    }, [params.tab]);

    const pickProfilePhoto = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.75,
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

    const handleSaveProfile = async () => {
        setProfileMsg(null);
        if (!firstName.trim()) {
            setProfileMsg({ tone: "error", text: "First name is required." });
            return;
        }
        setProfileBusy(true);
        try {
            await authApi.updateProfile({
                first_name: firstName.trim(),
                last_name: lastName.trim(),
                preferred_language: preferredLang,
                ...(photoFile ? { profile_image_file: photoFile } : {}),
            });
            setPhotoFile(null);
            await refreshUser();
            setProfileMsg({ tone: "success", text: "Profile updated successfully." });
        } catch (err) {
            setProfileMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not update profile.",
            });
        } finally {
            setProfileBusy(false);
        }
    };

    const handleRequestEmailOtp = async () => {
        setEmailMsg(null);
        if (!newEmail.trim()) {
            setEmailMsg({ tone: "error", text: "Enter your new email address." });
            return;
        }
        setEmailBusy(true);
        try {
            const res = await authApi.requestEmailChangeOtp(newEmail.trim().toLowerCase());
            setEmailMsg({ tone: "success", text: res.detail });
            setEmailStep("verify");
        } catch (err) {
            setEmailMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not send email OTP.",
            });
        } finally {
            setEmailBusy(false);
        }
    };

    const handleVerifyEmailChange = async () => {
        setEmailMsg(null);
        if (emailOtp.length !== 6) {
            setEmailMsg({ tone: "error", text: "Enter the 6-digit verification code." });
            return;
        }
        setEmailBusy(true);
        try {
            const res = await authApi.verifyEmailChange(newEmail.trim().toLowerCase(), emailOtp);
            setEmailMsg({
                tone: "success",
                text: `${res.detail} Please sign in again with ${res.email}.`,
            });
            setEmailStep("done");
        } catch (err) {
            setEmailMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Invalid verification code.",
            });
        } finally {
            setEmailBusy(false);
        }
    };

    const handleRequestPhoneOtp = async () => {
        setPhoneMsg(null);
        if (!newPhone.trim()) {
            setPhoneMsg({ tone: "error", text: "Enter your new phone number." });
            return;
        }
        setPhoneBusy(true);
        try {
            const res = await authApi.requestPhoneChangeOtp(newPhone.trim());
            setPhoneMsg({ tone: "success", text: res.detail });
            setPhoneStep("verify");
        } catch (err) {
            setPhoneMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Could not send phone change OTP.",
            });
        } finally {
            setPhoneBusy(false);
        }
    };

    const handleVerifyPhoneChange = async () => {
        setPhoneMsg(null);
        if (phoneOtp.length !== 6) {
            setPhoneMsg({ tone: "error", text: "Enter the 6-digit verification code." });
            return;
        }
        setPhoneBusy(true);
        try {
            await authApi.verifyPhoneChange(newPhone.trim(), phoneOtp);
            await refreshUser();
            setPhoneOtp("");
            setPhoneStep("input");
            setPhoneMsg({ tone: "success", text: "Phone number updated and verified." });
        } catch (err) {
            setPhoneMsg({
                tone: "error",
                text: err instanceof ApiClientError ? err.message : "Invalid verification code.",
            });
        } finally {
            setPhoneBusy(false);
        }
    };

    const avatarPreviewUri = photoFile?.uri ?? user?.profile_image_url ?? null;

    const renderFeedback = (msg: { tone: "success" | "error"; text: string } | null) =>
        msg ? (
            <View
                className="p-3"
                style={{
                    borderRadius: borderRadius.md,
                    backgroundColor: msg.tone === "success" ? colors.successSoft : colors.dangerSoft,
                }}
            >
                <Text
                    style={[
                        typography.caption,
                        { color: msg.tone === "success" ? colors.success : colors.danger },
                    ]}
                >
                    {msg.text}
                </Text>
            </View>
        ) : null;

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
                >
                    <AppHeader
                        title="Account Settings"
                        subtitle="Manage your personal profile & verified contacts"
                        showBack
                        onBackPress={() => router.back()}
                    />

                    {/* Section Tabs */}
                    <View
                        className="mt-1 flex-row gap-2 p-1"
                        style={{
                            borderRadius: borderRadius.lg,
                            backgroundColor: colors.surface,
                            borderWidth: 1,
                            borderColor: colors.borderSubtle,
                        }}
                    >
                        {(
                            [
                                { key: "profile", label: "Profile" },
                                { key: "email", label: "Email" },
                                { key: "phone", label: "Phone" },
                            ] as const
                        ).map((tab) => {
                            const selected = activeTab === tab.key;
                            return (
                                <TouchableOpacity
                                    key={tab.key}
                                    onPress={() => setActiveTab(tab.key)}
                                    activeOpacity={0.8}
                                    className="flex-1 items-center py-2.5"
                                    style={{
                                        borderRadius: borderRadius.md,
                                        backgroundColor: selected ? colors.primary : "transparent",
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.bodyMedium,
                                            {
                                                color: selected
                                                    ? colors.textOnPrimary
                                                    : colors.textSecondary,
                                            },
                                        ]}
                                    >
                                        {tab.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {activeTab === "profile" ? (
                        <View
                            className="mt-4 gap-3.5 p-4"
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
                            <View className="flex-row items-center gap-4">
                                <EmployeeAvatar
                                    name={`${firstName} ${lastName}`.trim() || "Admin"}
                                    {...(avatarPreviewUri ? { imageUri: avatarPreviewUri } : {})}
                                    size="lg"
                                />
                                <View className="flex-1">
                                    <TouchableOpacity
                                        onPress={() => void pickProfilePhoto()}
                                        activeOpacity={0.8}
                                        className="flex-row items-center self-start gap-2 px-3.5 py-2"
                                        style={{
                                            borderRadius: borderRadius.pill,
                                            backgroundColor: colors.primarySoft,
                                        }}
                                    >
                                        <Ionicons
                                            name="camera-outline"
                                            size={16}
                                            color={colors.primaryDark}
                                        />
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.primaryDark, fontWeight: "700" },
                                            ]}
                                        >
                                            {photoFile ? "Change Selected Photo" : "Upload Photo"}
                                        </Text>
                                    </TouchableOpacity>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textMuted, marginTop: 4 },
                                        ]}
                                    >
                                        JPG, PNG, or WEBP up to 5 MB
                                    </Text>
                                </View>
                            </View>

                            {renderFeedback(profileMsg)}

                            <FormInput
                                label="First Name *"
                                value={firstName}
                                onChangeText={setFirstName}
                                icon="person-outline"
                                placeholder="First name"
                            />
                            <FormInput
                                label="Last Name"
                                value={lastName}
                                onChangeText={setLastName}
                                icon="person-outline"
                                placeholder="Last name"
                            />

                            <View>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginBottom: 8 },
                                    ]}
                                >
                                    Preferred Language
                                </Text>
                                <View className="flex-row gap-2.5">
                                    {(
                                        [
                                            { code: "en", label: "English" },
                                            { code: "hi", label: "Hindi" },
                                        ] as const
                                    ).map((lang) => {
                                        const selected = preferredLang === lang.code;
                                        return (
                                            <TouchableOpacity
                                                key={lang.code}
                                                onPress={() => setPreferredLang(lang.code)}
                                                className="flex-1 items-center py-2.5"
                                                style={{
                                                    borderRadius: borderRadius.md,
                                                    backgroundColor: selected
                                                        ? colors.primarySoft
                                                        : colors.background,
                                                    borderWidth: 1,
                                                    borderColor: selected
                                                        ? colors.primary
                                                        : colors.borderSubtle,
                                                }}
                                            >
                                                <Text
                                                    style={[
                                                        typography.bodyMedium,
                                                        {
                                                            color: selected
                                                                ? colors.primaryDark
                                                                : colors.textSecondary,
                                                        },
                                                    ]}
                                                >
                                                    {lang.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <PrimaryButton
                                label="Save Profile"
                                size="md"
                                loading={profileBusy}
                                onPress={() => void handleSaveProfile()}
                            />
                        </View>
                    ) : null}

                    {activeTab === "email" ? (
                        <View
                            className="mt-4 gap-3.5 p-4"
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
                                Change Verified Email
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Current email: {user?.email ?? "—"}
                            </Text>

                            {renderFeedback(emailMsg)}

                            {emailStep === "input" ? (
                                <>
                                    <FormInput
                                        label="New Email Address"
                                        value={newEmail}
                                        onChangeText={setNewEmail}
                                        icon="mail-outline"
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        placeholder="new.email@company.com"
                                    />
                                    <PrimaryButton
                                        label="Send Verification OTP"
                                        size="md"
                                        loading={emailBusy}
                                        onPress={() => void handleRequestEmailOtp()}
                                    />
                                </>
                            ) : emailStep === "verify" ? (
                                <>
                                    <Text
                                        style={[typography.caption, { color: colors.textSecondary }]}
                                    >
                                        Enter the 6-digit OTP sent to {newEmail}
                                    </Text>
                                    <OtpCodeInput value={emailOtp} onChange={setEmailOtp} />
                                    <PrimaryButton
                                        label="Verify & Update Email"
                                        size="md"
                                        loading={emailBusy}
                                        onPress={() => void handleVerifyEmailChange()}
                                    />
                                    <SecondaryButton
                                        label="Change New Email"
                                        tone="neutral"
                                        size="md"
                                        onPress={() => {
                                            setEmailStep("input");
                                            setEmailOtp("");
                                        }}
                                    />
                                </>
                            ) : (
                                <PrimaryButton
                                    label="Sign In With New Email"
                                    size="md"
                                    onPress={() => void signOut()}
                                />
                            )}
                        </View>
                    ) : null}

                    {activeTab === "phone" ? (
                        <View
                            className="mt-4 gap-3.5 p-4"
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
                                Change Phone Number
                            </Text>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Current phone: {user?.phone || "Not set"}. A verification code will
                                be sent to {user?.email}.
                            </Text>

                            {renderFeedback(phoneMsg)}

                            {phoneStep === "input" ? (
                                <>
                                    <FormInput
                                        label="New Mobile Number"
                                        value={newPhone}
                                        onChangeText={setNewPhone}
                                        icon="call-outline"
                                        keyboardType="phone-pad"
                                        placeholder="+919820144120"
                                    />
                                    <PrimaryButton
                                        label="Send Verification OTP"
                                        size="md"
                                        loading={phoneBusy}
                                        onPress={() => void handleRequestPhoneOtp()}
                                    />
                                </>
                            ) : (
                                <>
                                    <OtpCodeInput value={phoneOtp} onChange={setPhoneOtp} />
                                    <PrimaryButton
                                        label="Verify & Update Phone"
                                        size="md"
                                        loading={phoneBusy}
                                        onPress={() => void handleVerifyPhoneChange()}
                                    />
                                    <SecondaryButton
                                        label="Edit Phone Number"
                                        tone="neutral"
                                        size="md"
                                        onPress={() => {
                                            setPhoneStep("input");
                                            setPhoneOtp("");
                                        }}
                                    />
                                </>
                            )}
                        </View>
                    ) : null}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
