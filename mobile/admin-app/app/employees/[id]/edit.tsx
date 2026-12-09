import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, EmployeeForm, ErrorState, LoadingState } from "@/components";
import { companyApi } from "@/features/company/companyApi";
import { employeeApi } from "@/features/employees/employeeApi";
import type { EmployeeWritePayload } from "@/features/employees/types";
import { ApiClientError } from "@/lib/httpClient";
import { colors, spacing } from "@/theme";

export default function EditEmployeeScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const employeeId = typeof params.id === "string" ? params.id : "";
    const queryClient = useQueryClient();

    const employeeQuery = useQuery({
        queryKey: ["employee", employeeId],
        queryFn: () => employeeApi.getEmployee(employeeId),
        enabled: Boolean(employeeId),
    });

    const branchesQuery = useQuery({
        queryKey: ["branches", "active"],
        queryFn: () => companyApi.listBranches({ is_active: true, page_size: 100 }),
    });

    const handleUpdate = async (payload: EmployeeWritePayload) => {
        const updated = await employeeApi.updateEmployee(employeeId, payload);
        queryClient.setQueryData(["employee", employeeId], updated);
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["employees"] }),
            queryClient.invalidateQueries({ queryKey: ["company"] }),
        ]);
        router.back();
    };

    const isLoading = employeeQuery.isLoading || branchesQuery.isLoading;
    const err = employeeQuery.error || branchesQuery.error;

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <View style={{ paddingHorizontal: spacing.screenHorizontal }}>
                <AppHeader
                    title="Edit Employee"
                    subtitle={
                        employeeQuery.data
                            ? `${employeeQuery.data.employee_code} · ${employeeQuery.data.full_name}`
                            : "Update details"
                    }
                    showBack
                    onBackPress={() => router.back()}
                />
            </View>

            {isLoading ? (
                <View className="flex-1 px-4">
                    <LoadingState count={4} />
                </View>
            ) : err || !employeeQuery.data ? (
                <View className="flex-1 px-4">
                    <ErrorState
                        title="Could not load employee"
                        message={
                            err instanceof ApiClientError
                                ? err.message
                                : "Check your connection and retry."
                        }
                        onRetry={() => {
                            void employeeQuery.refetch();
                            void branchesQuery.refetch();
                        }}
                    />
                </View>
            ) : (
                <EmployeeForm
                    mode="edit"
                    branches={branchesQuery.data?.results ?? []}
                    initialValues={employeeQuery.data}
                    submitLabel="Save Changes"
                    onSubmit={handleUpdate}
                />
            )}
        </SafeAreaView>
    );
}
