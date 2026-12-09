import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    EmployeeListItem,
    EmptyState,
    ErrorState,
    LoadingState,
    PrimaryButton,
    SearchBar,
    SummaryCard,
    type BadgeTone,
    type SearchFilterChip,
} from "@/components";
import { companyApi } from "@/features/company/companyApi";
import { employeeApi } from "@/features/employees/employeeApi";
import type { EmploymentStatus } from "@/features/employees/types";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { borderRadius, colors, shadows, spacing, typography } from "@/theme";

const STATUS_FILTERS: { label: string; value: EmploymentStatus | "" }[] = [
    { label: "All Status", value: "" },
    { label: "Active", value: "ACTIVE" },
    { label: "Inactive", value: "INACTIVE" },
    { label: "Terminated", value: "TERMINATED" },
];

function badgeForStatus(status: EmploymentStatus): {
    label: string;
    tone: BadgeTone;
    dotColor: string;
} {
    switch (status) {
        case "ACTIVE":
            return { label: "Active", tone: "success", dotColor: colors.success };
        case "INACTIVE":
            return { label: "Inactive", tone: "warning", dotColor: colors.warning };
        case "TERMINATED":
            return { label: "Terminated", tone: "danger", dotColor: colors.danger };
    }
}

export default function EmployeeDirectoryScreen() {
    const [searchInput, setSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [selectedBranchId, setSelectedBranchId] = useState<string>("");
    const [selectedStatus, setSelectedStatus] = useState<EmploymentStatus | "">("ACTIVE");
    const [filtersVisible, setFiltersVisible] = useState(false);
    const [page, setPage] = useState(1);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchInput.trim());
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const companyQuery = useQuery({
        queryKey: ["company", "current"],
        queryFn: () => companyApi.getCurrentCompany(),
    });

    const branchesQuery = useQuery({
        queryKey: ["branches", "all"],
        queryFn: () => companyApi.listBranches({ page_size: 100 }),
    });

    const employeesQuery = useQuery({
        queryKey: [
            "employees",
            {
                search: debouncedSearch,
                branchId: selectedBranchId,
                status: selectedStatus,
                page,
            },
        ],
        queryFn: () =>
            employeeApi.listEmployees({
                ...(debouncedSearch ? { search: debouncedSearch } : {}),
                ...(selectedBranchId ? { branch_id: selectedBranchId } : {}),
                ...(selectedStatus ? { status: selectedStatus } : {}),
                page,
                page_size: 20,
            }),
    });

    const branches = useMemo(
        () => branchesQuery.data?.results ?? [],
        [branchesQuery.data?.results],
    );
    const activeBranchCount = useMemo(() => branches.filter((b) => b.is_active).length, [branches]);
    const employees = employeesQuery.data?.results ?? [];
    const totalMatching = employeesQuery.data?.count ?? 0;

    const handleRefresh = async () => {
        await Promise.all([
            companyQuery.refetch(),
            branchesQuery.refetch(),
            employeesQuery.refetch(),
        ]);
    };

    const hasFilters = Boolean(debouncedSearch || selectedBranchId || selectedStatus);

    const activeSearchChips = useMemo<SearchFilterChip[]>(() => {
        const branchObj = branches.find((b) => b.id === selectedBranchId);
        const statusOption = STATUS_FILTERS.find((s) => s.value === selectedStatus);
        const statusLabel = selectedStatus ? (statusOption?.label ?? selectedStatus) : "";

        if (!selectedBranchId && statusLabel) {
            return [
                {
                    key: `all-${selectedStatus}`,
                    label: `All · ${statusLabel}`,
                    onRemove: () => {
                        setSelectedStatus("");
                        setPage(1);
                    },
                },
            ];
        }

        const chips: SearchFilterChip[] = [];
        if (branchObj) {
            chips.push({
                key: `branch-${branchObj.id}`,
                label: branchObj.name,
                onRemove: () => {
                    setSelectedBranchId("");
                    setPage(1);
                },
            });
        }
        if (statusLabel) {
            chips.push({
                key: `status-${selectedStatus}`,
                label: statusLabel,
                onRemove: () => {
                    setSelectedStatus("");
                    setPage(1);
                },
            });
        }
        return chips;
    }, [branches, selectedBranchId, selectedStatus]);

    const resetToDefaults = () => {
        setSearchInput("");
        setDebouncedSearch("");
        setSelectedBranchId("");
        setSelectedStatus("ACTIVE");
        setPage(1);
    };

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
                refreshControl={
                    <RefreshControl
                        refreshing={employeesQuery.isRefetching}
                        onRefresh={() => void handleRefresh()}
                        tintColor={colors.primary}
                    />
                }
            >
                <AppHeader
                    title="Employees"
                    subtitle={`${companyQuery.data?.name ?? "Company Directory"} · ${totalMatching} matching`}
                    showBack
                    onBackPress={() => router.replace("/")}
                    actions={[
                        {
                            icon: "business-outline",
                            accessibilityLabel: "Company and branch settings",
                            onPress: () => router.push("/company-settings"),
                        },
                        {
                            icon: "person-add-outline",
                            accessibilityLabel: "Add employee",
                            onPress: () => router.push("/employees/new"),
                        },
                    ]}
                />

                <SummaryCard
                    title="Active Workforce"
                    heroValue={`${companyQuery.data?.active_employees_count ?? totalMatching} Active`}
                    subtitle={`${companyQuery.data?.timezone ?? "Asia/Kolkata"} · ${companyQuery.data?.currency_code ?? "INR"}`}
                    badgeText="LIVE DIRECTORY"
                    variant="vibrant"
                    metrics={[
                        { label: "Total Shown", value: `${totalMatching}` },
                        { label: "Branches", value: `${activeBranchCount} Active` },
                        {
                            label: "Currency",
                            value: companyQuery.data?.currency_code ?? "INR",
                        },
                    ]}
                />

                <View className="mt-4">
                    <SearchBar
                        value={searchInput}
                        onChangeText={setSearchInput}
                        placeholder="Search..."
                        filterActive={filtersVisible}
                        filterChips={activeSearchChips}
                        onFilterPress={() => setFiltersVisible((prev) => !prev)}
                    />
                </View>

                {filtersVisible ? (
                    <View
                        className="mt-3 gap-3 p-3.5"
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
                            <Text style={[typography.cardTitle, { color: colors.textMain }]}>
                                Filter Employees
                            </Text>
                            <TouchableOpacity onPress={resetToDefaults} activeOpacity={0.7}>
                                <Text
                                    style={[
                                        typography.caption,
                                        { color: colors.primary, fontWeight: "700" },
                                    ]}
                                >
                                    Reset Default
                                </Text>
                            </TouchableOpacity>
                        </View>

                        <View className="gap-1.5">
                            <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                BRANCH
                            </Text>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ gap: 8 }}
                            >
                                <TouchableOpacity
                                    onPress={() => {
                                        setSelectedBranchId("");
                                        setPage(1);
                                    }}
                                    activeOpacity={0.8}
                                    style={{
                                        paddingHorizontal: 14,
                                        paddingVertical: 7,
                                        borderRadius: borderRadius.pill,
                                        backgroundColor:
                                            selectedBranchId === ""
                                                ? colors.primary
                                                : colors.surfaceMuted,
                                        borderWidth: 1,
                                        borderColor:
                                            selectedBranchId === ""
                                                ? colors.primary
                                                : colors.borderSubtle,
                                    }}
                                >
                                    <Text
                                        style={[
                                            typography.caption,
                                            {
                                                color:
                                                    selectedBranchId === ""
                                                        ? colors.textOnPrimary
                                                        : colors.textSecondary,
                                            },
                                        ]}
                                    >
                                        All Branches
                                    </Text>
                                </TouchableOpacity>
                                {branches.map((branch) => {
                                    const active = branch.id === selectedBranchId;
                                    return (
                                        <TouchableOpacity
                                            key={branch.id}
                                            onPress={() => {
                                                setSelectedBranchId(branch.id);
                                                setPage(1);
                                            }}
                                            activeOpacity={0.8}
                                            style={{
                                                paddingHorizontal: 14,
                                                paddingVertical: 7,
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: active
                                                    ? colors.primary
                                                    : colors.surfaceMuted,
                                                borderWidth: 1,
                                                borderColor: active
                                                    ? colors.primary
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
                                                    },
                                                ]}
                                            >
                                                {branch.name}
                                                {!branch.is_active ? " (Off)" : ""}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </View>

                        <View className="gap-1.5">
                            <Text style={[typography.micro, { color: colors.textSecondary }]}>
                                STATUS
                            </Text>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ gap: 8 }}
                            >
                                {STATUS_FILTERS.map((opt) => {
                                    const active = selectedStatus === opt.value;
                                    return (
                                        <TouchableOpacity
                                            key={opt.label}
                                            onPress={() => {
                                                setSelectedStatus(opt.value);
                                                setPage(1);
                                            }}
                                            activeOpacity={0.8}
                                            style={{
                                                paddingHorizontal: 12,
                                                paddingVertical: 6,
                                                borderRadius: borderRadius.pill,
                                                backgroundColor: active
                                                    ? colors.primaryDark
                                                    : colors.primarySoft,
                                                borderWidth: 1,
                                                borderColor: active
                                                    ? colors.primaryDark
                                                    : "#DCD5FA",
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    typography.micro,
                                                    {
                                                        color: active
                                                            ? colors.textOnPrimary
                                                            : colors.primaryDark,
                                                    },
                                                ]}
                                            >
                                                {opt.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </View>
                    </View>
                ) : null}

                {/* Results List */}
                <View className="mt-4 gap-3">
                    {employeesQuery.isLoading ? (
                        <LoadingState count={4} />
                    ) : employeesQuery.error ? (
                        <ErrorState
                            title="Could not load employees"
                            message={
                                employeesQuery.error instanceof ApiClientError
                                    ? employeesQuery.error.message
                                    : "Check your server connection and try again."
                            }
                            onRetry={() => void employeesQuery.refetch()}
                        />
                    ) : employees.length === 0 ? (
                        <EmptyState
                            title={hasFilters ? "No matching employees" : "No employees added yet"}
                            message={
                                hasFilters
                                    ? "Try clearing your search term or switching branch/status filters."
                                    : "Add your first employee to start tracking branches, attendance, and wages."
                            }
                            actionLabel={hasFilters ? "Reset Filters" : "Add First Employee"}
                            onActionPress={() => {
                                if (hasFilters) {
                                    setSearchInput("");
                                    setDebouncedSearch("");
                                    setSelectedBranchId("");
                                    setSelectedStatus("");
                                    setPage(1);
                                } else {
                                    router.push("/employees/new");
                                }
                            }}
                        />
                    ) : (
                        <>
                            {employees.map((emp) => {
                                const badge = badgeForStatus(emp.employment_status);
                                const branchNames = emp.assigned_branches
                                    .map((b) => b.name)
                                    .join(" + ");
                                const roleLine = [emp.employee_code, emp.designation]
                                    .filter(Boolean)
                                    .join(" · ");

                                return (
                                    <EmployeeListItem
                                        key={emp.id}
                                        name={emp.full_name}
                                        role={roleLine}
                                        branchSummary={branchNames || emp.primary_branch.name}
                                        rateLabel={emp.payment_schedule}
                                        statusLabel={badge.label}
                                        statusTone={badge.tone}
                                        avatarStatusColor={badge.dotColor}
                                        {...(emp.profile_photo_url
                                            ? { avatarUri: emp.profile_photo_url }
                                            : {})}
                                        onPress={() =>
                                            router.push({
                                                pathname: "/employees/[id]",
                                                params: { id: emp.id },
                                            })
                                        }
                                    />
                                );
                            })}

                            {/* Pagination Controls */}
                            {employeesQuery.data &&
                            (employeesQuery.data.previous || employeesQuery.data.next) ? (
                                <View className="mt-2 flex-row items-center justify-between gap-3">
                                    <TouchableOpacity
                                        disabled={!employeesQuery.data.previous}
                                        onPress={() => setPage((p) => Math.max(1, p - 1))}
                                        style={{
                                            paddingHorizontal: 14,
                                            paddingVertical: 9,
                                            borderRadius: borderRadius.md,
                                            backgroundColor: employeesQuery.data.previous
                                                ? colors.surface
                                                : colors.surfaceMuted,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                            opacity: employeesQuery.data.previous ? 1 : 0.5,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.primaryDark },
                                            ]}
                                        >
                                            ← Previous
                                        </Text>
                                    </TouchableOpacity>
                                    <Text
                                        style={[
                                            typography.caption,
                                            { color: colors.textSecondary },
                                        ]}
                                    >
                                        Page {page}
                                    </Text>
                                    <TouchableOpacity
                                        disabled={!employeesQuery.data.next}
                                        onPress={() => setPage((p) => p + 1)}
                                        style={{
                                            paddingHorizontal: 14,
                                            paddingVertical: 9,
                                            borderRadius: borderRadius.md,
                                            backgroundColor: employeesQuery.data.next
                                                ? colors.surface
                                                : colors.surfaceMuted,
                                            borderWidth: 1,
                                            borderColor: colors.borderSubtle,
                                            opacity: employeesQuery.data.next ? 1 : 0.5,
                                        }}
                                    >
                                        <Text
                                            style={[
                                                typography.caption,
                                                { color: colors.primaryDark },
                                            ]}
                                        >
                                            Next →
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            ) : null}

                            <View className="mt-2">
                                <PrimaryButton
                                    label="Add New Employee"
                                    icon="person-add-outline"
                                    onPress={() => router.push("/employees/new")}
                                />
                            </View>
                        </>
                    )}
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
