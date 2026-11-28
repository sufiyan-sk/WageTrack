import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    DateSelector,
    PrimaryButton,
    SecondaryButton,
    SummaryCard,
    WageCard,
    type DatePeriod,
} from "@/components";
import { DEV_EMPLOYEES, DEV_WAGE_HISTORY } from "@/data/devSampleData";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

const PERIOD_LABELS = ["Oct 2026", "Nov 2026"];

export default function WageSummaryPreviewScreen() {
    const [period, setPeriod] = useState<DatePeriod>("month");
    const [idx, setIdx] = useState(1);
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
                    title="Wage Summary"
                    subtitle={`${employee.name} · ${employee.branches.join(" & ")}`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "person-outline",
                            accessibilityLabel: "Open profile",
                            onPress: () => router.push("/profile"),
                        },
                    ]}
                />

                <SummaryCard
                    badgeText="AUDITABLE LEDGER PREVIEW"
                    title="Outstanding Payable Balance"
                    heroValue={employee.outstandingAmount}
                    subtitle="Partial payments reduce outstanding, never earned wages"
                    ringLabel="Days"
                    ringValue="20"
                    metrics={[
                        {
                            label: "Total Earned",
                            value: employee.earnedTotal,
                            icon: "cash-outline",
                        },
                        {
                            label: "Paid / Adv",
                            value: employee.paidTotal,
                            icon: "checkmark-circle-outline",
                        },
                        {
                            label: "Current Rate",
                            value: employee.rateLabel,
                            icon: "pricetag-outline",
                        },
                    ]}
                    actionLabel="Record Full or Partial Payment"
                    onActionPress={() => router.push("/payments")}
                />

                <View className="mt-4">
                    <DateSelector
                        label={PERIOD_LABELS[idx] ?? "Nov 2026"}
                        sublabel="Ledger Breakdown · Sample Entries"
                        period={period}
                        onPeriodChange={setPeriod}
                        onPrev={() => setIdx((p) => Math.max(0, p - 1))}
                        onNext={() => setIdx((p) => Math.min(PERIOD_LABELS.length - 1, p + 1))}
                    />
                </View>

                {/* Financial Invariant Formula Banner */}
                <View
                    className="mt-4 flex-row items-center justify-between p-4"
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
                    <View className="flex-1">
                        <Text style={[typography.micro, { color: colors.primary }]}>
                            NET BALANCE CHECK
                        </Text>
                        <Text
                            style={[
                                typography.bodyMedium,
                                { color: colors.primaryDark, marginTop: 2 },
                            ]}
                        >
                            Earned (₹14,700) − Paid (₹7,500) = ₹7,200 Due
                        </Text>
                    </View>
                </View>

                <Text style={[typography.sectionTitle, { color: colors.textMain, marginTop: 20 }]}>
                    Wage Ledger Entries
                </Text>

                <View className="mt-3 gap-3">
                    {DEV_WAGE_HISTORY.map((entry) => (
                        <WageCard
                            key={entry.id}
                            title={entry.title}
                            dateLabel={entry.dateLabel}
                            rateDetail={entry.rateDetail}
                            branchName={entry.branchName}
                            amountLabel={entry.amountLabel}
                            direction={entry.direction}
                            settlementLabel={entry.settlementLabel}
                            settlementTone={entry.settlementTone}
                            icon={
                                entry.direction === "credit"
                                    ? "add-circle-outline"
                                    : "remove-circle-outline"
                            }
                        />
                    ))}
                </View>

                <View className="mt-5 flex-row gap-3">
                    <View className="flex-1">
                        <SecondaryButton
                            label="Add Bonus / Deduct"
                            icon="options-outline"
                            onPress={() => router.push("/payments")}
                        />
                    </View>
                    <View className="flex-1">
                        <PrimaryButton
                            label="Pay Now"
                            icon="card-outline"
                            onPress={() => router.push("/payments")}
                        />
                    </View>
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="wages"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
