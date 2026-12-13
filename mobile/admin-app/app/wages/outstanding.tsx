import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BranchSelector,
    EmployeeAvatar,
    EmptyState,
    ErrorState,
    LoadingState,
    SearchBar,
    StatusBadge,
    SummaryCard,
    usePortal,
} from "@/components";
import { companyApi } from "@/features/company/companyApi";
import { formatCurrency, wagesApi } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

export default function OutstandingWagesScreen() {
    const portal = usePortal();
    const [selectedBranchId, setSelectedBranchId] = useState("");
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const outstandingQuery = useQuery({
        queryKey: ["wages", "outstanding", { branchId: selectedBranchId, search: debouncedSearch }],
        queryFn: () =>
            wagesApi.getOutstandingWages({
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
            }),
    });

    const branches = branchesQuery.data?.results ?? [];
    const data = outstandingQuery.data;
    const currency = data?.currency_code ?? "INR";
    const summary = data?.summary ?? {
        total_earned: "0.00",
        total_paid: "0.00",
        total_outstanding: "0.00",
        employees_count: 0,
    };
    const rows = data?.results ?? [];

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
                    paddingBottom: 40,
                }}
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => portal?.dismissAll()}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={outstandingQuery.isRefetching}
                        onRefresh={() => void outstandingQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Outstanding Wages"
                    subtitle="Earned vs Paid balances per employee"
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "settings-outline",
                            accessibilityLabel: "Compensation configuration",
                            onPress: () => router.push("/compensation"),
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText="SEPARATE EARNINGS LEDGER"
                    title="Total Outstanding Payable"
                    heroValue={formatCurrency(summary.total_outstanding, currency)}
                    subtitle="Payments never reduce historical earned wage ledger entries"
                    metrics={[
                        {
                            label: "Net Earned",
                            value: formatCurrency(summary.total_earned, currency),
                        },
                        {
                            label: "Paid",
                            value: formatCurrency(summary.total_paid, currency),
                        },
                        {
                            label: "Staff",
                            value: `${summary.employees_count}`,
                        },
                    ]}
                />

                <View className="mt-4 flex-row items-center gap-2">
                    <View className="flex-1">
                        <SearchBar
                            value={searchInput}
                            onChangeText={setSearchInput}
                            placeholder="Search employee..."
                        />
                    </View>
                    <BranchSelector
                        branches={branches}
                        selectedBranchId={selectedBranchId}
                        onSelect={setSelectedBranchId}
                        includeAllOption
                        compactDisplayLabel={
                            selectedBranchId
                                ? (branches.find((b) => b.id === selectedBranchId)?.name ??
                                  "Branch")
                                : "Branch"
                        }
                        variant="compact"
                        menuAlign="right"
                        menuMinWidth={224}
                    />
                </View>

                <View className="mt-4 gap-3">
                    {outstandingQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : outstandingQuery.error ? (
                        <ErrorState
                            title="Could not load outstanding wages"
                            message={
                                outstandingQuery.error instanceof ApiClientError
                                    ? outstandingQuery.error.message
                                    : "Check your connection and retry."
                            }
                            onRetry={() => void outstandingQuery.refetch()}
                        />
                    ) : rows.length === 0 ? (
                        <EmptyState
                            icon="wallet-outline"
                            title="No wage records yet"
                            message="Configure employee compensation and generate daily or monthly wages."
                            actionLabel="Configure Compensation"
                            onActionPress={() => router.push("/compensation/configure")}
                        />
                    ) : (
                        rows.map((item) => {
                            const outstandingNum = Number(item.outstanding_amount);
                            return (
                                <TouchableOpacity
                                    key={item.employee_id}
                                    onPress={() =>
                                        router.push({
                                            pathname: "/employees/[id]/wages",
                                            params: { id: item.employee_id },
                                        })
                                    }
                                    activeOpacity={0.82}
                                    className="gap-2.5 p-4"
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
                                    <View className="flex-row items-center justify-between gap-2">
                                        <View className="flex-1 flex-row items-center gap-3">
                                            <EmployeeAvatar name={item.full_name} size="md" />
                                            <View className="flex-1" style={{ minWidth: 0 }}>
                                                <Text
                                                    numberOfLines={1}
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {item.full_name}
                                                </Text>
                                                <Text
                                                    numberOfLines={1}
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {item.employee_code} · {item.branch_name}
                                                </Text>
                                            </View>
                                        </View>

                                        <View className="items-end">
                                            <Text
                                                style={[
                                                    typography.cardTitle,
                                                    {
                                                        color:
                                                            outstandingNum > 0
                                                                ? colors.primaryDark
                                                                : colors.success,
                                                        fontVariant: ["tabular-nums"],
                                                    },
                                                ]}
                                            >
                                                {formatCurrency(item.outstanding_amount, currency)}
                                            </Text>
                                            <View className="mt-1">
                                                <StatusBadge
                                                    label={
                                                        outstandingNum > 0
                                                            ? "Outstanding"
                                                            : "Settled"
                                                    }
                                                    tone={
                                                        outstandingNum > 0 ? "warning" : "success"
                                                    }
                                                    size="sm"
                                                    showDot={false}
                                                />
                                            </View>
                                        </View>
                                    </View>

                                    <View
                                        className="flex-row items-center justify-between pt-2.5"
                                        style={{
                                            borderTopWidth: 1,
                                            borderTopColor: colors.borderSubtle,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            Earned:{" "}
                                            <Text
                                                style={{
                                                    color: colors.textMain,
                                                    fontWeight: "700",
                                                }}
                                            >
                                                {formatCurrency(item.net_earned, currency)}
                                            </Text>
                                        </Text>
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.textSecondary },
                                            ]}
                                        >
                                            Paid:{" "}
                                            <Text
                                                style={{
                                                    color: colors.success,
                                                    fontWeight: "700",
                                                }}
                                            >
                                                {formatCurrency(item.paid_total, currency)}
                                            </Text>
                                        </Text>
                                        <View className="flex-row items-center gap-2">
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.primary, fontWeight: "700" },
                                                ]}
                                            >
                                                {item.entries_count} entries
                                            </Text>
                                            {outstandingNum > 0 ? (
                                                <TouchableOpacity
                                                    onPress={() =>
                                                        router.push({
                                                            pathname: "/payments/make",
                                                            params: {
                                                                employeeId: item.employee_id,
                                                                amount: item.outstanding_amount,
                                                            },
                                                        })
                                                    }
                                                    className="px-2.5 py-1"
                                                    style={{
                                                        borderRadius: borderRadius.pill,
                                                        backgroundColor: colors.primary,
                                                    }}
                                                >
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: "#FFFFFF" },
                                                        ]}
                                                    >
                                                        Pay Now
                                                    </Text>
                                                </TouchableOpacity>
                                            ) : null}
                                        </View>
                                    </View>
                                </TouchableOpacity>
                            );
                        })
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
