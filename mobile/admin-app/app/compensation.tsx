import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    EmployeeAvatar,
    EmptyState,
    ErrorState,
    LoadingState,
    PaginationBar,
    PrimaryButton,
    SearchBar,
    StatusBadge,
    SummaryCard,
} from "@/components";
import { companyApi } from "@/features/company/companyApi";
import type { CompensationType } from "@/features/wages/types";
import { formatCurrency, wagesApi } from "@/features/wages/wagesApi";
import { ApiClientError } from "@/lib/httpClient";
import { borderRadius, colors, iconSizes, shadows, spacing, typography } from "@/theme";

const TYPE_FILTERS: { key: "" | CompensationType; label: string }[] = [
    { key: "", label: "All Types" },
    { key: "DAILY", label: "Daily" },
    { key: "WEEKLY", label: "Weekly" },
    { key: "HOURLY", label: "Hourly" },
    { key: "MONTHLY", label: "Monthly" },
];

export default function CompensationListScreen() {
    const [typeFilter, setTypeFilter] = useState<"" | CompensationType>("");
    const [search, setSearch] = useState("");
    const [showHistorical, setShowHistorical] = useState(false);
    const [page, setPage] = useState(1);

    const companyQuery = useQuery({
        queryKey: ["company", "current"],
        queryFn: () => companyApi.getCurrentCompany(),
    });

    const compensationQuery = useQuery({
        queryKey: ["compensation", { typeFilter, showHistorical, page }],
        queryFn: () =>
            wagesApi.listCompensation({
                ...(typeFilter ? { compensation_type: typeFilter } : {}),
                active_only: !showHistorical,
                page,
                page_size: 20,
            }),
    });

    const currency = companyQuery.data?.currency_code ?? "INR";
    const profiles = useMemo(
        () => compensationQuery.data?.results ?? [],
        [compensationQuery.data?.results],
    );

    const filteredProfiles = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return profiles;
        return profiles.filter(
            (p) =>
                p.employee_name.toLowerCase().includes(needle) ||
                p.employee_code.toLowerCase().includes(needle) ||
                p.branch_name.toLowerCase().includes(needle),
        );
    }, [profiles, search]);

    const dailyCount = profiles.filter((p) => p.compensation_type === "DAILY").length;
    const hourlyCount = profiles.filter((p) => p.compensation_type === "HOURLY").length;
    const monthlyCount = profiles.filter((p) => p.compensation_type === "MONTHLY").length;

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
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={compensationQuery.isRefetching}
                        onRefresh={() => void compensationQuery.refetch()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Compensation Setup"
                    subtitle="Effective-dated Daily, Hourly & Monthly profiles"
                    showBack
                    onBackPress={() => router.back()}
                    actions={[
                        {
                            icon: "add-circle-outline",
                            accessibilityLabel: "Configure employee compensation",
                            onPress: () => router.push("/compensation/configure"),
                        },
                    ]}
                />

                <SummaryCard
                    variant="vibrant"
                    badgeText={showHistorical ? "ALL RATE VERSIONS" : "ACTIVE PAY PROFILES"}
                    title="Configured Compensation"
                    heroValue={`${profiles.length} Profiles`}
                    subtitle="Historical rates are closed automatically, never overwritten"
                    metrics={[
                        { label: "Daily", value: `${dailyCount}` },
                        { label: "Hourly", value: `${hourlyCount}` },
                        { label: "Monthly", value: `${monthlyCount}` },
                    ]}
                    actionLabel="Configure Employee Rate"
                    onActionPress={() => router.push("/compensation/configure")}
                />

                <View className="mt-4">
                    <SearchBar
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search employee or branch..."
                        filterActive={showHistorical}
                        onFilterPress={() => setShowHistorical((prev) => !prev)}
                    />
                </View>

                <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
                    <View className="flex-row flex-wrap gap-2">
                        {TYPE_FILTERS.map((item) => {
                            const active = typeFilter === item.key;
                            return (
                                <TouchableOpacity
                                    key={item.key || "all"}
                                    onPress={() => {
                                        setTypeFilter(item.key);
                                        setPage(1);
                                    }}
                                    activeOpacity={0.8}
                                    style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 7,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor: active
                                            ? colors.primaryDark
                                            : colors.surface,
                                        borderWidth: 1,
                                        borderColor: active
                                            ? colors.primaryDark
                                            : colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            {
                                                color: active
                                                    ? colors.textOnPrimary
                                                    : colors.textSecondary,
                                                fontWeight: active ? "700" : "500",
                                            },
                                        ]}
                                    >
                                        {item.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <TouchableOpacity
                        onPress={() => {
                            setShowHistorical((prev) => !prev);
                            setPage(1);
                        }}
                        className="flex-row items-center gap-1 px-2.5 py-1.5"
                    >
                        <Ionicons
                            name={showHistorical ? "time" : "time-outline"}
                            size={iconSizes.xs}
                            color={colors.primary}
                        />
                        <Text
                            style={[
                                typography.caption,
                                { color: colors.primary, fontWeight: "700" },
                            ]}
                        >
                            {showHistorical ? "Showing History" : "Show History"}
                        </Text>
                    </TouchableOpacity>
                </View>

                <View className="mt-4 gap-3">
                    {compensationQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : compensationQuery.error ? (
                        <ErrorState
                            title="Could not load compensation profiles"
                            message={
                                compensationQuery.error instanceof ApiClientError
                                    ? compensationQuery.error.message
                                    : "Check your connection and retry."
                            }
                            onRetry={() => void compensationQuery.refetch()}
                        />
                    ) : filteredProfiles.length === 0 ? (
                        <EmptyState
                            icon="pricetag-outline"
                            title="No compensation profiles found"
                            message="Assign a Daily, Hourly, or Monthly wage rate to an employee."
                            actionLabel="Configure Compensation"
                            onActionPress={() => router.push("/compensation/configure")}
                        />
                    ) : (
                        filteredProfiles.map((item) => {
                            const isHistorical = Boolean(item.effective_end_date);
                            const rateSuffix =
                                item.compensation_type === "DAILY"
                                    ? "/day"
                                    : item.compensation_type === "WEEKLY"
                                      ? "/wk"
                                      : item.compensation_type === "HOURLY"
                                        ? "/hr"
                                        : "/mo";
                            return (
                                <TouchableOpacity
                                    key={item.id}
                                    onPress={() =>
                                        router.push({
                                            pathname: "/employees/[id]",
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
                                            borderColor: isHistorical
                                                ? colors.borderSubtle
                                                : colors.primaryBorderSoft,
                                        },
                                    ]}
                                >
                                    <View className="flex-row items-center justify-between gap-2">
                                        <View className="flex-1 flex-row items-center gap-3">
                                            <EmployeeAvatar name={item.employee_name} size="md" />
                                            <View className="flex-1" style={{ minWidth: 0 }}>
                                                <Text
                                                    numberOfLines={1}
                                                    style={[
                                                        typography.cardTitle,
                                                        { color: colors.textMain },
                                                    ]}
                                                >
                                                    {item.employee_name}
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
                                                    { color: colors.primaryDark },
                                                ]}
                                            >
                                                {formatCurrency(item.rate, currency)}
                                                <Text
                                                    style={[
                                                        typography.caption,
                                                        { color: colors.textSecondary },
                                                    ]}
                                                >
                                                    {rateSuffix}
                                                </Text>
                                            </Text>
                                            <View className="mt-1">
                                                <StatusBadge
                                                    label={
                                                        isHistorical
                                                            ? `${item.compensation_type} (PAST)`
                                                            : item.compensation_type
                                                    }
                                                    tone={isHistorical ? "neutral" : "primary"}
                                                    size="sm"
                                                    showDot={false}
                                                />
                                            </View>
                                        </View>
                                    </View>

                                    <View
                                        className="flex-row flex-wrap items-center justify-between gap-2 pt-2"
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
                                            Effective: {item.effective_start_date}
                                            {item.effective_end_date
                                                ? ` → ${item.effective_end_date}`
                                                : " → Active"}
                                        </Text>
                                        <View className="flex-row items-center gap-2">
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    { color: colors.primary, fontWeight: "700" },
                                                ]}
                                            >
                                                {item.payment_frequency} · OT:{" "}
                                                {item.overtime_policy}
                                            </Text>
                                            {!isHistorical ? (
                                                <TouchableOpacity
                                                    onPress={() =>
                                                        router.push({
                                                            pathname: "/compensation/configure",
                                                            params: {
                                                                employeeId: item.employee_id,
                                                                profileId: item.id,
                                                                mode: item.can_edit_in_place
                                                                    ? "edit"
                                                                    : "new_version",
                                                            },
                                                        })
                                                    }
                                                    className="flex-row items-center gap-1 px-2.5 py-1"
                                                    style={{
                                                        borderRadius: borderRadius.pill,
                                                        backgroundColor: colors.primarySoft,
                                                    }}
                                                >
                                                    <Ionicons
                                                        name="create-outline"
                                                        size={13}
                                                        color={colors.primaryDark}
                                                    />
                                                    <Text
                                                        style={[
                                                            typography.micro,
                                                            { color: colors.primaryDark },
                                                        ]}
                                                    >
                                                        {item.can_edit_in_place
                                                            ? "Edit"
                                                            : "New Rate"}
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

                <PaginationBar
                    page={page}
                    hasPrevious={Boolean(compensationQuery.data?.previous)}
                    hasNext={Boolean(compensationQuery.data?.next)}
                    totalCount={compensationQuery.data?.count}
                    onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                    onNext={() => setPage((p) => p + 1)}
                />

                <View className="mt-5">
                    <PrimaryButton
                        label="Set New Compensation Rate"
                        icon="add-circle-outline"
                        onPress={() => router.push("/compensation/configure")}
                    />
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}
