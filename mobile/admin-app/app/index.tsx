import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    AttendanceCard,
    BottomNavigation,
    ConfirmationDialog,
    EmptyState,
    ErrorState,
    LoadingState,
    PrimaryButton,
    StatusBadge,
    SummaryCard,
} from "@/components";
import { DEV_ADMIN, DEV_ATTENDANCE_LIST, DEV_BRANCHES } from "@/data/devSampleData";
import { useAuth } from "@/features/auth/AuthContext";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

type StateShowcase = "normal" | "loading" | "empty" | "error";

export default function AdminDashboardPreviewScreen() {
    const { user, signOut } = useAuth();
    const [selectedBranch, setSelectedBranch] = useState("All Branches");
    const [statePreview, setStatePreview] = useState<StateShowcase>("normal");
    const [bulkDialogVisible, setBulkDialogVisible] = useState(false);

    const displayName = user?.first_name || DEV_ADMIN.name.split(" ")[0];
    const displayFullName = user?.full_name || DEV_ADMIN.name;
    const displayCompany = user?.company?.name || DEV_ADMIN.company;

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
                    paddingBottom: spacing.bottomNavClearance,
                }}
                showsVerticalScrollIndicator={false}
            >
                <AppHeader
                    title={`Hello, ${displayName}`}
                    subtitle={displayCompany}
                    avatarName={displayFullName}
                    avatarStatusColor={colors.success}
                    actions={[
                        {
                            icon: "person-outline",
                            accessibilityLabel: "Preview Employee Profile",
                            onPress: () => router.push("/profile"),
                        },
                        {
                            icon: "log-out-outline",
                            accessibilityLabel: "Sign out",
                            onPress: () => void signOut(),
                        },
                    ]}
                />

                {/* Quick Navigation Strip to inspect all 6 UI preview screens */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mb-4 mt-1"
                    contentContainerStyle={{ gap: 8 }}
                >
                    {[
                        { label: "1. Dashboard", route: "/" as const, active: true },
                        { label: "2. Directory", route: "/directory" as const, active: false },
                        { label: "3. Attendance", route: "/attendance" as const, active: false },
                        { label: "4. Profile", route: "/profile" as const, active: false },
                        { label: "5. Wages", route: "/wages" as const, active: false },
                        { label: "6. Payments", route: "/payments" as const, active: false },
                    ].map((screen) => (
                        <Pressable
                            key={screen.label}
                            onPress={() => {
                                if (!screen.active) router.push(screen.route);
                            }}
                            style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: borderRadius.pill,
                                backgroundColor: screen.active ? colors.primary : colors.surface,
                                borderWidth: 1,
                                borderColor: screen.active ? colors.primary : colors.borderSubtle,
                            }}
                        >
                            <Text
                                style={[
                                    typography.micro,
                                    {
                                        color: screen.active
                                            ? colors.textOnPrimary
                                            : colors.textSecondary,
                                    },
                                ]}
                            >
                                {screen.label}
                            </Text>
                        </Pressable>
                    ))}
                </ScrollView>

                <SummaryCard
                    badgeText="LIVE OVERVIEW · SAMPLE DATA"
                    badgeDotColor={colors.success}
                    title="Today's Attendance & Payable"
                    heroValue="42 / 48 Present"
                    subtitle={DEV_ADMIN.dateLabel}
                    ringLabel="Rate"
                    ringValue="87%"
                    metrics={[
                        { label: "Earned Today", value: "₹31,400", icon: "trending-up-outline" },
                        { label: "Outstanding", value: "₹46,850", icon: "wallet-outline" },
                        { label: "Branches", value: "3 Active", icon: "business-outline" },
                    ]}
                    actionLabel="Open Wage Summary"
                    onActionPress={() => router.push("/wages")}
                />

                {/* Concentric Circular Primary Action inspired by Check-In reference */}
                <View
                    className="mt-5 items-center px-5 py-6"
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
                    <StatusBadge label="Quick Admin Action" tone="primary" />
                    <Text
                        style={[typography.sectionTitle, { color: colors.textMain, marginTop: 10 }]}
                    >
                        Mark Daily Attendance
                    </Text>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}
                        className="text-center"
                    >
                        Tap the circular button to preview bulk attendance confirmation
                    </Text>
                    <View className="mt-4">
                        <PrimaryButton
                            label="Mark All"
                            icon="checkmark-done"
                            shape="circular"
                            onPress={() => setBulkDialogVisible(true)}
                        />
                    </View>
                </View>

                {/* 2x2 KPI Grid inspired by reference dashboards */}
                <View className="mt-5 flex-row flex-wrap justify-between gap-y-3">
                    {[
                        {
                            label: "Present Today",
                            value: "42",
                            sub: "Across 3 branches",
                            icon: "checkmark-circle-outline" as const,
                            bg: colors.successSoft,
                            tint: colors.success,
                        },
                        {
                            label: "Half Day",
                            value: "3",
                            sub: "Prorated wages",
                            icon: "time-outline" as const,
                            bg: colors.warningSoft,
                            tint: colors.warning,
                        },
                        {
                            label: "Absent",
                            value: "3",
                            sub: "2 unpaid · 1 leave",
                            icon: "close-circle-outline" as const,
                            bg: colors.dangerSoft,
                            tint: colors.danger,
                        },
                        {
                            label: "Advances Out",
                            value: "₹6,500",
                            sub: "4 employees",
                            icon: "cash-outline" as const,
                            bg: colors.primarySoft,
                            tint: colors.primary,
                        },
                    ].map((tile) => (
                        <View
                            key={tile.label}
                            style={[
                                shadows.card,
                                {
                                    width: "48.2%",
                                    backgroundColor: colors.surface,
                                    borderRadius: borderRadius.lg,
                                    borderWidth: 1,
                                    borderColor: colors.borderSubtle,
                                    padding: 14,
                                },
                            ]}
                        >
                            <View
                                className="items-center justify-center"
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: tile.bg,
                                }}
                            >
                                <Ionicons name={tile.icon} size={iconSizes.md} color={tile.tint} />
                            </View>
                            <Text
                                style={[
                                    typography.metricValue,
                                    { color: colors.textMain, marginTop: 10 },
                                ]}
                            >
                                {tile.value}
                            </Text>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textMain, marginTop: 2 },
                                ]}
                            >
                                {tile.label}
                            </Text>
                            <Text
                                style={[
                                    typography.micro,
                                    { color: colors.textSecondary, marginTop: 2 },
                                ]}
                            >
                                {tile.sub}
                            </Text>
                        </View>
                    ))}
                </View>

                {/* Branch Filter Pills */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-5"
                    contentContainerStyle={{ gap: 8 }}
                >
                    {DEV_BRANCHES.map((branch) => {
                        const active = branch === selectedBranch;
                        return (
                            <Pressable
                                key={branch}
                                onPress={() => setSelectedBranch(branch)}
                                style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 8,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: active ? colors.primaryDark : colors.surface,
                                    borderWidth: 1,
                                    borderColor: active ? colors.primaryDark : colors.borderSubtle,
                                }}
                            >
                                <Text
                                    style={[
                                        typography.caption,
                                        {
                                            color: active
                                                ? colors.textOnPrimary
                                                : colors.textSecondary,
                                        },
                                    ]}
                                >
                                    {branch}
                                </Text>
                            </Pressable>
                        );
                    })}
                </ScrollView>

                {/* State Components Preview Switcher */}
                <View className="mt-5 flex-row items-center justify-between">
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Recent Check-Ins
                    </Text>
                    <View className="flex-row gap-1.5">
                        {(["normal", "loading", "empty", "error"] as StateShowcase[]).map(
                            (mode) => (
                                <Pressable
                                    key={mode}
                                    onPress={() => setStatePreview(mode)}
                                    style={{
                                        paddingHorizontal: 8,
                                        paddingVertical: 4,
                                        borderRadius: borderRadius.xs,
                                        backgroundColor:
                                            statePreview === mode
                                                ? colors.primarySoft
                                                : colors.surface,
                                        borderWidth: 1,
                                        borderColor: colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.micro,
                                            {
                                                color:
                                                    statePreview === mode
                                                        ? colors.primary
                                                        : colors.textSecondary,
                                            },
                                        ]}
                                    >
                                        {mode}
                                    </Text>
                                </Pressable>
                            ),
                        )}
                    </View>
                </View>

                <View className="mt-3 gap-3">
                    {statePreview === "loading" ? (
                        <LoadingState count={2} />
                    ) : statePreview === "empty" ? (
                        <EmptyState
                            title="No Attendance Marked"
                            message="No check-ins recorded for this branch filter yet."
                            actionLabel="Reset to Sample List"
                            onActionPress={() => setStatePreview("normal")}
                        />
                    ) : statePreview === "error" ? (
                        <ErrorState
                            message="Preview error state: Unable to sync attendance feed."
                            onRetry={() => setStatePreview("normal")}
                        />
                    ) : (
                        DEV_ATTENDANCE_LIST.slice(0, 3).map((item) => (
                            <AttendanceCard
                                key={item.id}
                                employeeName={item.employeeName}
                                branchName={item.branchName}
                                statusLabel={item.statusLabel}
                                statusTone={item.statusTone}
                                checkInTime={item.checkInTime}
                                checkOutTime={item.checkOutTime}
                                workedDuration={item.workedDuration}
                                locationLabel={item.locationLabel}
                                onPress={() => router.push("/attendance")}
                                onMapPress={() => router.push("/attendance")}
                            />
                        ))
                    )}
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="dashboard"
                onSelect={navigateToPreviewTab}
            />

            <ConfirmationDialog
                visible={bulkDialogVisible}
                title="Confirm Bulk Attendance?"
                message="This previews the ConfirmationDialog component for marking 42 active employees Present for Nov 28, 2026."
                confirmLabel="Confirm Mark"
                onConfirm={() => setBulkDialogVisible(false)}
                onCancel={() => setBulkDialogVisible(false)}
            />
        </SafeAreaView>
    );
}
