import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    EmployeeAvatar,
    PrimaryButton,
    SecondaryButton,
    StatusBadge,
} from "@/components";
import { DEV_ATTENDANCE_DOTS, DEV_EMPLOYEES, DEV_WAGE_RATE_TIMELINE } from "@/data/devSampleData";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, gradients, iconSizes, shadows, spacing, typography } from "@/theme";

export default function EmployeeProfilePreviewScreen() {
    const employee = DEV_EMPLOYEES[0]!;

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
                    title="Employee Profile"
                    subtitle={`${employee.code} · Sample Profile`}
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "create-outline",
                            accessibilityLabel: "Edit employee preview",
                            onPress: () => router.push("/wages"),
                        },
                    ]}
                />

                {/* Profile Hero Card */}
                <View
                    style={[
                        shadows.hero,
                        {
                            borderRadius: borderRadius.xl,
                            overflow: "hidden",
                        },
                    ]}
                >
                    <LinearGradient
                        colors={[...gradients.heroDeep.colors]}
                        start={gradients.heroDeep.start}
                        end={gradients.heroDeep.end}
                        style={{ padding: 20, alignItems: "center" }}
                    >
                        <EmployeeAvatar
                            name={employee.name}
                            size="xl"
                            statusColor={employee.avatarStatusColor}
                        />
                        <Text
                            style={[
                                typography.pageTitle,
                                { color: colors.textOnPrimary, marginTop: 12 },
                            ]}
                        >
                            {employee.name}
                        </Text>
                        <Text
                            style={[
                                typography.body,
                                { color: colors.textOnPrimaryMuted, marginTop: 2 },
                            ]}
                        >
                            {employee.role} · {employee.phone}
                        </Text>

                        <View className="mt-3 flex-row flex-wrap justify-center gap-2">
                            {employee.branches.map((branch) => (
                                <View
                                    key={branch}
                                    className="flex-row items-center gap-1 px-3 py-1"
                                    style={{
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: "rgba(255,255,255,0.16)",
                                    }}
                                >
                                    <Ionicons
                                        name="business-outline"
                                        size={iconSizes.xs}
                                        color="#FFFFFF"
                                    />
                                    <Text style={[typography.micro, { color: "#FFFFFF" }]}>
                                        {branch}
                                    </Text>
                                </View>
                            ))}
                        </View>

                        <View
                            className="mt-4 w-full flex-row justify-between pt-4"
                            style={{ borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.16)" }}
                        >
                            <View className="flex-1 items-center">
                                <Text
                                    style={[typography.micro, { color: colors.textOnPrimaryMuted }]}
                                >
                                    EARNED
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: "#FFFFFF", marginTop: 2 },
                                    ]}
                                >
                                    {employee.earnedTotal}
                                </Text>
                            </View>
                            <View className="flex-1 items-center">
                                <Text
                                    style={[typography.micro, { color: colors.textOnPrimaryMuted }]}
                                >
                                    PAID
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: "#FFFFFF", marginTop: 2 },
                                    ]}
                                >
                                    {employee.paidTotal}
                                </Text>
                            </View>
                            <View className="flex-1 items-center">
                                <Text
                                    style={[typography.micro, { color: colors.textOnPrimaryMuted }]}
                                >
                                    OUTSTANDING
                                </Text>
                                <Text
                                    style={[
                                        typography.cardTitle,
                                        { color: "#FFE380", marginTop: 2 },
                                    ]}
                                >
                                    {employee.outstandingAmount}
                                </Text>
                            </View>
                        </View>
                    </LinearGradient>
                </View>

                {/* Attendance Consistency Dot Grid (inspired by Profile reference) */}
                <View
                    className="mt-5 p-4"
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
                        <View>
                            <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                                Attendance Pattern
                            </Text>
                            <Text
                                style={[
                                    typography.caption,
                                    { color: colors.textSecondary, marginTop: 2 },
                                ]}
                            >
                                Last 10 weeks · {employee.attendanceRate} on-time rate
                            </Text>
                        </View>
                        <StatusBadge label="Active" tone="success" />
                    </View>

                    <View className="mt-4 gap-2">
                        {DEV_ATTENDANCE_DOTS.map((row, rIdx) => (
                            <View key={rIdx} className="flex-row justify-between">
                                {row.map((val, cIdx) => (
                                    <View
                                        key={`${rIdx}-${cIdx}`}
                                        style={{
                                            width: 14,
                                            height: 14,
                                            borderRadius: borderRadius.pill,
                                            backgroundColor:
                                                val === 1
                                                    ? colors.primary
                                                    : val === 2
                                                      ? colors.primaryLight
                                                      : colors.borderSubtle,
                                        }}
                                    />
                                ))}
                            </View>
                        ))}
                    </View>
                </View>

                {/* Effective-Dated Wage Structure Timeline */}
                <View
                    className="mt-5 p-4"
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
                    <Text style={[typography.sectionTitle, { color: colors.textMain }]}>
                        Wage Rate History
                    </Text>
                    <Text
                        style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                    >
                        Effective-dated structure preserves historical daily wages
                    </Text>

                    <View className="mt-3.5 gap-3">
                        {DEV_WAGE_RATE_TIMELINE.map((item) => (
                            <View
                                key={item.id}
                                className="p-3"
                                style={{
                                    borderRadius: borderRadius.md,
                                    backgroundColor: item.isActive
                                        ? colors.primarySoft
                                        : colors.surfaceMuted,
                                    borderWidth: 1,
                                    borderColor: item.isActive ? "#DCD5FA" : colors.borderSubtle,
                                }}
                            >
                                <View className="flex-row items-center justify-between">
                                    <Text
                                        style={[typography.cardTitle, { color: colors.textMain }]}
                                    >
                                        {item.rate}
                                    </Text>
                                    <StatusBadge
                                        label={item.isActive ? "Current Rate" : "Historical"}
                                        tone={item.isActive ? "primary" : "neutral"}
                                    />
                                </View>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.textSecondary, marginTop: 4 },
                                    ]}
                                >
                                    {item.period}
                                </Text>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.primaryDark, marginTop: 2 },
                                    ]}
                                >
                                    {item.note}
                                </Text>
                            </View>
                        ))}
                    </View>
                </View>

                <View className="mt-5 flex-row gap-3">
                    <View className="flex-1">
                        <SecondaryButton
                            label="Wage Ledger"
                            icon="wallet-outline"
                            onPress={() => router.push("/wages")}
                        />
                    </View>
                    <View className="flex-1">
                        <PrimaryButton
                            label="Pay / Advance"
                            icon="card-outline"
                            onPress={() => router.push("/payments")}
                        />
                    </View>
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="directory"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
