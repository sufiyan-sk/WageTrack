import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, EmployeeForm, EmptyState, ErrorState, LoadingState } from "@/components";
import { companyApi } from "@/features/company/companyApi";
import { employeeApi } from "@/features/employees/employeeApi";
import type { EmployeeWritePayload } from "@/features/employees/types";
import { ApiClientError } from "@/lib/httpClient";
import { colors, spacing } from "@/theme";

export default function AddEmployeeScreen() {
    const queryClient = useQueryClient();

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const handleCreate = async (payload: EmployeeWritePayload) => {
        const created = await employeeApi.createEmployee(payload);
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["employees"] }),
            queryClient.invalidateQueries({ queryKey: ["company"] }),
            queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] }),
        ]);
        router.replace({ pathname: "/employees/[id]", params: { id: created.id } });
    };

    const branches = branchesQuery.data?.results ?? [];

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <View style={{ paddingHorizontal: spacing.screenHorizontal }}>
                <AppHeader
                    title="Add Employee"
                    subtitle="Create profile & assign branches"
                    showBack
                    onBackPress={() => router.back()}
                />
            </View>

            {branchesQuery.isLoading ? (
                <View className="flex-1 px-4">
                    <LoadingState count={4} />
                </View>
            ) : branchesQuery.error ? (
                <View className="flex-1 px-4">
                    <ErrorState
                        title="Could not load branches"
                        message={
                            branchesQuery.error instanceof ApiClientError
                                ? branchesQuery.error.message
                                : "Check your connection and retry."
                        }
                        onRetry={() => void branchesQuery.refetch()}
                    />
                </View>
            ) : branches.length === 0 ? (
                <View className="flex-1 px-4">
                    <EmptyState
                        title="No active branches"
                        message="Activate or create a branch before adding employees."
                        actionLabel="Manage Branches"
                        onActionPress={() => router.push("/company-settings")}
                    />
                </View>
            ) : (
                <EmployeeForm
                    mode="create"
                    branches={branches}
                    submitLabel="Create Employee"
                    onSubmit={handleCreate}
                />
            )}
        </SafeAreaView>
    );
}
