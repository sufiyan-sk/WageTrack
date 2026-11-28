import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    EmployeeListItem,
    EmptyState,
    PrimaryButton,
    SearchBar,
    SummaryCard,
} from "@/components";
import { DEV_BRANCHES, DEV_EMPLOYEES } from "@/data/devSampleData";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, spacing, typography } from "@/theme";

export default function EmployeeDirectoryPreviewScreen() {
    const [search, setSearch] = useState("");
    const [branchFilter, setBranchFilter] = useState("All Branches");

    const filteredEmployees = useMemo(() => {
        return DEV_EMPLOYEES.filter((emp) => {
            const matchesBranch =
                branchFilter === "All Branches" || emp.branches.includes(branchFilter);
            const query = search.trim().toLowerCase();
            const matchesSearch =
                query.length === 0 ||
                emp.name.toLowerCase().includes(query) ||
                emp.role.toLowerCase().includes(query) ||
                emp.code.toLowerCase().includes(query);
            return matchesBranch && matchesSearch;
        });
    }, [search, branchFilter]);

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
                    title="Employees"
                    subtitle={`${DEV_EMPLOYEES.length} sample staff · Multi-branch enabled`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "person-add-outline",
                            accessibilityLabel: "Add employee preview",
                            onPress: () => router.push("/profile"),
                        },
                    ]}
                />

                <SummaryCard
                    title="Active Workforce"
                    heroValue="48 Staff"
                    subtitle="Daily, Hourly & Monthly wage structures"
                    badgeText="DIRECTORY PREVIEW"
                    variant="vibrant"
                    metrics={[
                        { label: "Daily", value: "32 Staff" },
                        { label: "Hourly", value: "10 Staff" },
                        { label: "Monthly", value: "6 Staff" },
                    ]}
                />

                <View className="mt-4">
                    <SearchBar
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search by name, code, or trade..."
                        onFilterPress={() => setBranchFilter("All Branches")}
                    />
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="mt-3"
                    contentContainerStyle={{ gap: 8 }}
                >
                    {DEV_BRANCHES.map((branch) => {
                        const active = branch === branchFilter;
                        return (
                            <Pressable
                                key={branch}
                                onPress={() => setBranchFilter(branch)}
                                style={{
                                    paddingHorizontal: 14,
                                    paddingVertical: 7,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: active ? colors.primary : colors.surface,
                                    borderWidth: 1,
                                    borderColor: active ? colors.primary : colors.borderSubtle,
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

                <View className="mt-4 gap-3">
                    {filteredEmployees.length === 0 ? (
                        <EmptyState
                            title="No matching employees"
                            message="Try clearing your search term or selecting All Branches."
                            actionLabel="Reset Filters"
                            onActionPress={() => {
                                setSearch("");
                                setBranchFilter("All Branches");
                            }}
                        />
                    ) : (
                        filteredEmployees.map((emp) => (
                            <EmployeeListItem
                                key={emp.id}
                                name={emp.name}
                                role={`${emp.code} · ${emp.role}`}
                                branchSummary={emp.branches.join(" + ")}
                                rateLabel={emp.rateLabel}
                                outstandingLabel={emp.outstandingLabel}
                                statusLabel={emp.statusLabel}
                                statusTone={emp.statusTone}
                                avatarStatusColor={emp.avatarStatusColor}
                                onPress={() => router.push("/profile")}
                            />
                        ))
                    )}
                </View>

                <View className="mt-5">
                    <PrimaryButton
                        label="View Selected Employee Profile"
                        icon="person-circle-outline"
                        onPress={() => router.push("/profile")}
                    />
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
