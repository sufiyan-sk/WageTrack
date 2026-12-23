import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useState, type ComponentProps } from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ConfirmationDialog,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { useAuth } from "@/features/auth/AuthContext";
import { getRoleLabel, hasAnyPermission, hasPermission } from "@/features/auth/permissions";
import { borderRadius, shadows, spacing, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

function SettingsRow({
    icon,
    title,
    subtitle,
    badge,
    onPress,
    isLast = false,
}: {
    icon: IconName;
    title: string;
    subtitle?: string;
    badge?: string;
    onPress: () => void;
    isLast?: boolean;
}) {
    const { colors } = useTheme();
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.8}
            className="flex-row items-center justify-between px-4 py-3.5"
            style={{
                borderBottomWidth: isLast ? 0 : 1,
                borderBottomColor: colors.borderSubtle,
            }}
        >
            <View className="flex-1 flex-row items-center gap-3 pr-2">
                <View
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.primarySoft,
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Ionicons name={icon} size={18} color={colors.primaryDark} />
                </View>
                <View className="flex-1">
                    <Text style={[typography.bodyMedium, { color: colors.textMain }]}>
                        {title}
                    </Text>
                    {subtitle ? (
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 1 },
                            ]}
                            numberOfLines={1}
                        >
                            {subtitle}
                        </Text>
                    ) : null}
                </View>
            </View>
            <View className="flex-row items-center gap-2">
                {badge ? <StatusBadge label={badge} tone="primary" /> : null}
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
        </TouchableOpacity>
    );
}

function SectionGroup({ title, children }: { title: string; children: React.ReactNode }) {
    const { colors } = useTheme();
    return (
        <View className="mt-4">
            <Text
                style={[
                    typography.caption,
                    {
                        color: colors.textSecondary,
                        fontWeight: "700",
                        textTransform: "uppercase",
                        letterSpacing: 0.7,
                        marginBottom: 8,
                        marginLeft: 4,
                    },
                ]}
            >
                {title}
            </Text>
            <View
                className="overflow-hidden"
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
                {children}
            </View>
        </View>
    );
}

export default function SettingsHubScreen() {
    const { user, memberships, signOut } = useAuth();
    const { colors } = useTheme();
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [legalDoc, setLegalDoc] = useState<"privacy" | "terms" | null>(null);

    const canManageTeam = hasAnyPermission(user, ["admins.invite", "admins.manage"]);
    const canManageCompany = hasPermission(user, "company.settings.manage");
    const appVersion = Constants.expoConfig?.version ?? "1.0.0";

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
            >
                <AppHeader
                    title="Settings"
                    subtitle={`${user?.company?.name ?? "Workspace"} · ${getRoleLabel(user?.active_membership?.role ?? user?.role)}`}
                    showBack
                    onBackPress={() => router.back()}
                />

                <SectionGroup title="Account & Security">
                    <SettingsRow
                        icon="person-outline"
                        title="Edit Profile & Photo"
                        subtitle={user?.full_name || "Update personal details"}
                        onPress={() => router.push("/settings/account?tab=profile")}
                    />
                    <SettingsRow
                        icon="mail-outline"
                        title="Change Email Address"
                        subtitle={user?.email ?? "Verified via email OTP"}
                        onPress={() => router.push("/settings/account?tab=email")}
                    />
                    <SettingsRow
                        icon="call-outline"
                        title="Change Phone Number"
                        subtitle={user?.phone || "Add or update verified mobile"}
                        onPress={() => router.push("/settings/account?tab=phone")}
                    />
                    <SettingsRow
                        icon="shield-checkmark-outline"
                        title="Password & Active Sessions"
                        subtitle="Manage password, devices & login history"
                        isLast
                        onPress={() => router.push("/settings/security")}
                    />
                </SectionGroup>

                <SectionGroup title="Company & Access">
                    <SettingsRow
                        icon="business-outline"
                        title="Company Settings & Branches"
                        subtitle="Company profile, policies, currency, timezone & branches"
                        {...(!canManageCompany ? { badge: "View Only" } : {})}
                        onPress={() => router.push("/company-settings")}
                    />
                    {canManageTeam ? (
                        <SettingsRow
                            icon="people-outline"
                            title="Admin Users & Permissions"
                            subtitle="Invite admins, manage roles, suspend or transfer ownership"
                            onPress={() => router.push("/settings/team")}
                        />
                    ) : null}
                    {memberships.length > 1 ? (
                        <SettingsRow
                            icon="swap-horizontal-outline"
                            title="Switch Company Workspace"
                            subtitle={`Active: ${user?.company?.name ?? "Selected"}`}
                            onPress={() => router.push("/(auth)/select-company?mode=switch")}
                        />
                    ) : null}
                    <SettingsRow
                        icon="key-outline"
                        title="Accept Team Invitation"
                        subtitle="Join another company using an invite code"
                        isLast
                        onPress={() => router.push("/(auth)/accept-invite")}
                    />
                </SectionGroup>

                <SectionGroup title="App Preferences">
                    <SettingsRow
                        icon="options-outline"
                        title="Notifications, Language & Display"
                        subtitle="Alerts, English/Hindi, date format & theme mode"
                        isLast
                        onPress={() => router.push("/settings/preferences")}
                    />
                </SectionGroup>

                <SectionGroup title="Help, Feedback & About">
                    <SettingsRow
                        icon="bug-outline"
                        title="Report a Bug"
                        subtitle="Send issue details with optional screenshot"
                        onPress={() => router.push("/settings/support?tab=bug")}
                    />
                    <SettingsRow
                        icon="bulb-outline"
                        title="Send Feature Suggestion"
                        subtitle="Share product feedback with our team"
                        onPress={() => router.push("/settings/support?tab=feature")}
                    />
                    <SettingsRow
                        icon="help-circle-outline"
                        title="Help & FAQ"
                        subtitle="Guides & support contact"
                        onPress={() => router.push("/settings/support?tab=faq")}
                    />
                    <SettingsRow
                        icon="document-text-outline"
                        title="Privacy Policy"
                        onPress={() => setLegalDoc("privacy")}
                    />
                    <SettingsRow
                        icon="reader-outline"
                        title="Terms & Conditions"
                        onPress={() => setLegalDoc("terms")}
                    />
                    <SettingsRow
                        icon="information-circle-outline"
                        title="App Version"
                        subtitle={`WageTrack Admin v${appVersion}`}
                        isLast
                        onPress={() => {}}
                    />
                </SectionGroup>

                <View className="mt-5">
                    <SecondaryButton
                        label="Log Out"
                        icon="log-out-outline"
                        tone="danger"
                        onPress={() => setLogoutOpen(true)}
                    />
                </View>
            </ScrollView>

            <ConfirmationDialog
                visible={logoutOpen}
                title="Log Out of WageTrack?"
                message="Your local session will be cleared cleanly on this device."
                confirmLabel="Log Out"
                tone="danger"
                onCancel={() => setLogoutOpen(false)}
                onConfirm={() => {
                    setLogoutOpen(false);
                    void signOut();
                }}
            />

            <Modal
                visible={legalDoc !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setLegalDoc(null)}
            >
                <View
                    className="flex-1 items-center justify-center px-6"
                    style={{ backgroundColor: colors.overlay }}
                >
                    <View
                        style={[
                            shadows.hero,
                            {
                                width: "100%",
                                maxWidth: 380,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.xl,
                                padding: 20,
                            },
                        ]}
                    >
                        <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                            {legalDoc === "privacy" ? "Privacy Policy" : "Terms & Conditions"}
                        </Text>
                        <Text
                            style={[
                                typography.body,
                                { color: colors.textSecondary, marginTop: 10 },
                            ]}
                        >
                            {legalDoc === "privacy"
                                ? "WageTrack isolates every company's employee, attendance, wage, advance, and payment records inside strict server-enforced tenant boundaries. Tokens and verification codes are encrypted and audited."
                                : "Access to company administration is granted solely through verified company memberships and assigned permissions. All sensitive actions are recorded in the company audit log."}
                        </Text>
                        <View className="mt-5">
                            <PrimaryButton
                                label="Close"
                                size="md"
                                onPress={() => setLegalDoc(null)}
                            />
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}
