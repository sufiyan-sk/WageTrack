import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    AttendanceCard,
    BottomNavigation,
    ConfirmationDialog,
    DateSelector,
    SearchBar,
    SecondaryButton,
    type DatePeriod,
} from "@/components";
import { DEV_ATTENDANCE_LIST } from "@/data/devSampleData";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

const DATE_LABELS = ["Nov 26, 2026", "Nov 27, 2026", "Nov 28, 2026"];

export default function AttendanceListPreviewScreen() {
    const [period, setPeriod] = useState<DatePeriod>("day");
    const [dateIdx, setDateIdx] = useState(2);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [mapPreviewOpen, setMapPreviewOpen] = useState(false);

    const visibleItems = DEV_ATTENDANCE_LIST.filter((item) => {
        const matchesStatus = statusFilter === "All" || item.statusLabel === statusFilter;
        const q = search.trim().toLowerCase();
        const matchesSearch =
            q.length === 0 ||
            item.employeeName.toLowerCase().includes(q) ||
            item.branchName.toLowerCase().includes(q);
        return matchesStatus && matchesSearch;
    });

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
                    title="Attendance"
                    subtitle="Check-ins, GPS coordinates & corrections"
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "location-outline",
                            accessibilityLabel: "Preview map modal",
                            onPress: () => setMapPreviewOpen(true),
                        },
                    ]}
                />

                <DateSelector
                    label={DATE_LABELS[dateIdx] ?? "Nov 28, 2026"}
                    sublabel={period === "day" ? "Saturday · All Shifts" : "Consolidated Period"}
                    period={period}
                    onPeriodChange={setPeriod}
                    onPrev={() => setDateIdx((prev) => Math.max(0, prev - 1))}
                    onNext={() => setDateIdx((prev) => Math.min(DATE_LABELS.length - 1, prev + 1))}
                />

                <View className="mt-4 flex-row gap-2.5">
                    {[
                        { label: "Present", value: "42", bg: colors.successSoft, text: "#1B8A56" },
                        { label: "Half Day", value: "3", bg: colors.warningSoft, text: "#A87414" },
                        { label: "Absent", value: "3", bg: colors.dangerSoft, text: "#C23B48" },
                    ].map((stat) => (
                        <View
                            key={stat.label}
                            className="flex-1 items-center py-3"
                            style={[
                                shadows.card,
                                {
                                    backgroundColor: stat.bg,
                                    borderRadius: borderRadius.md,
                                },
                            ]}
                        >
                            <Text style={[typography.metricValue, { color: stat.text }]}>
                                {stat.value}
                            </Text>
                            <Text style={[typography.micro, { color: stat.text, marginTop: 2 }]}>
                                {stat.label}
                            </Text>
                        </View>
                    ))}
                </View>

                <View className="mt-4">
                    <SearchBar
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Filter by employee or branch..."
                    />
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-3"
                    contentContainerStyle={{ gap: 8 }}
                >
                    {["All", "Present", "Half Day", "Absent"].map((tab) => {
                        const active = tab === statusFilter;
                        return (
                            <Pressable
                                key={tab}
                                onPress={() => setStatusFilter(tab)}
                                style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 7,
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
                                    {tab}
                                </Text>
                            </Pressable>
                        );
                    })}
                </ScrollView>

                <View className="mt-4 gap-3">
                    {visibleItems.map((item) => (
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
                            onPress={() => router.push("/profile")}
                            onMapPress={() => setMapPreviewOpen(true)}
                        />
                    ))}
                </View>

                <View className="mt-5">
                    <SecondaryButton
                        label="Bulk Mark Remaining Staff"
                        icon="layers-outline"
                        onPress={() => router.replace("/")}
                    />
                </View>
            </ScrollView>

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="attendance"
                onSelect={navigateToPreviewTab}
            />

            <ConfirmationDialog
                visible={mapPreviewOpen}
                title="Open Location in Google Maps?"
                message="In later stages, tapping Google Maps will launch coordinates (19.0760° N, 72.8777° E) directly in Google Maps or the in-app map viewer."
                confirmLabel="Got It"
                cancelLabel="Close"
                onConfirm={() => setMapPreviewOpen(false)}
                onCancel={() => setMapPreviewOpen(false)}
            />
        </SafeAreaView>
    );
}
