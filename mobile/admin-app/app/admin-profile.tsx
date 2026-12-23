import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState, type ComponentProps } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    ConfirmationDialog,
    EmployeeAvatar,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { useAuth } from "@/features/auth/AuthContext";
import { getEffectiveRole, getRoleLabel } from "@/features/auth/permissions";
import { borderRadius, iconSizes, shadows, spacing, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

function ProfileActionRow({
    icon,
    label,
    subtitle,
    onPress,
    accent = false,
}: {
    icon: IconName;
    label: string;
    subtitle?: string;
    onPress: () => void;
    accent?: boolean;
}) {
    const { colors } = useTheme();
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.82}
            className="flex-row items-center justify-between px-4 py-3.5"
            style={{
                backgroundColor: accent ? colors.primarySoft : colors.surface,
                borderBottomWidth: 1,
                borderBottomColor: colors.borderSubtle,
            }}
        >
            <View className="flex-1 flex-row items-center gap-3 pr-3">
                <View
                    style={{
                        width: 38,
                        height: 38,
                        borderRadius: borderRadius.md,
                        backgroundColor: accent ? colors.primary : colors.primarySoft,
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Ionicons
                        name={icon}
                        size={iconSizes.md}
                        color={accent ? colors.textOnPrimary : colors.primaryDark}
                    />
                </View>
                <View className="flex-1">
                    <Text
                        style={[
                            typography.cardTitle,
                            { color: accent ? colors.primaryDark : colors.textMain },
                        ]}
                    >
                        {label}
                    </Text>
                    {subtitle ? (
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.textSecondary, marginTop: 2 },
                            ]}
                            numberOfLines={1}
                        >
                            {subtitle}
                        </Text>
                    ) : null}
                </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

export default function AdminProfileScreen() {
    const { user, memberships, signOut } = useAuth();
    const { colors } = useTheme();
    const [logoutOpen, setLogoutOpen] = useState(false);
    const effectiveRole = getEffectiveRole(user);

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
                    title="My Profile"
                    subtitle="Personal account & workspace info"
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Open Settings",
                            onPress: () => router.push("/settings"),
                        },
                    ]}
                />

                {/* Identity Hero Card */}
                <View
                    className="mt-2 items-center p-5"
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
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push("/settings/account?tab=profile")}
                        style={{ position: "relative" }}
                    >
                        <EmployeeAvatar
                            name={user?.full_name ?? "Admin"}
                            {...(user?.profile_image_url
                                ? { imageUri: user.profile_image_url }
                                : {})}
                            size="xl"
                        />
                        <View
                            style={{
                                position: "absolute",
                                right: -2,
                                bottom: -2,
                                width: 28,
                                height: 28,
                                borderRadius: 14,
                                backgroundColor: colors.primary,
                                borderWidth: 2,
                                borderColor: colors.surface,
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Ionicons name="camera" size={14} color={colors.textOnPrimary} />
                        </View>
                    </TouchableOpacity>

                    <Text
                        style={[typography.sectionTitle, { color: colors.textMain, marginTop: 12 }]}
                    >
                        {user?.full_name || "Administrator"}
                    </Text>

                    <View className="mt-2 flex-row flex-wrap items-center justify-center gap-2">
                        <StatusBadge label={getRoleLabel(effectiveRole)} tone="primary" />
                        <StatusBadge
                            label={user?.account_status === "ACTIVE" ? "Active" : (user?.account_status ?? "Active")}
                            tone="success"
                        />
                    </View>

                    {/* Read-only details */}
                    <View
                        className="mt-4 w-full gap-2.5 p-3.5"
                        style={{
                            borderRadius: borderRadius.lg,
                            backgroundColor: colors.background,
                        }}
                    >
                        <View className="flex-row items-center justify-between gap-2">
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Email
                            </Text>
                            <Text
                                style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}
                                numberOfLines={1}
                            >
                                {user?.email ?? "—"}
                            </Text>
                        </View>
                        <View className="flex-row items-center justify-between gap-2">
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Phone
                            </Text>
                            <Text
                                style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}
                            >
                                {user?.phone || "Not set"}
                            </Text>
                        </View>
                        <View className="flex-row items-center justify-between gap-2">
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                                Workspace
                            </Text>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.primaryDark, fontWeight: "700" },
                                ]}
                                numberOfLines={1}
                            >
                                {user?.company?.name ?? "No active company"}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Primary Actions */}
                <View
                    className="mt-4 overflow-hidden"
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
                    <ProfileActionRow
                        icon="settings-outline"
                        label="Settings"
                        subtitle="Account, security, team admins, company & preferences"
                        accent
                        onPress={() => router.push("/settings")}
                    />
                    <ProfileActionRow
                        icon="person-outline"
                        label="Edit Profile & Photo"
                        subtitle="Update name, profile photo, or preferred language"
                        onPress={() => router.push("/settings/account?tab=profile")}
                    />
                    <ProfileActionRow
                        icon="lock-closed-outline"
                        label="Change Password & Sessions"
                        subtitle="Password updates, active devices & login history"
                        onPress={() => router.push("/settings/security")}
                    />
                    {memberships.length > 1 ? (
                        <ProfileActionRow
                            icon="swap-horizontal-outline"
                            label="Switch Company Workspace"
                            subtitle={`${memberships.length} active company workspaces`}
                            onPress={() => router.push("/(auth)/select-company?mode=switch")}
                        />
                    ) : null}
                    <ProfileActionRow
                        icon="mail-open-outline"
                        label="Join Another Company"
                        subtitle="Accept an admin invitation code or link"
                        onPress={() => router.push("/(auth)/accept-invite")}
                    />
                    <ProfileActionRow
                        icon="help-circle-outline"
                        label="Help & Support"
                        subtitle="Report a bug, suggest a feature, or browse FAQ"
                        onPress={() => router.push("/settings/support")}
                    />
                </View>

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
                message="You will need to sign in again to access your company workspace."
                confirmLabel="Log Out"
                tone="danger"
                onCancel={() => setLogoutOpen(false)}
                onConfirm={() => {
                    setLogoutOpen(false);
                    void signOut();
                }}
            />
        </SafeAreaView>
    );
}
