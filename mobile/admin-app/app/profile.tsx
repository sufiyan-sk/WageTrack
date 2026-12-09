import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
    AppHeader,
    BottomNavigation,
    EmployeeProfileView,
    EmptyState,
    ErrorState,
    LoadingState,
} from "@/components";
import { employeeApi } from "@/features/employees/employeeApi";
import { ApiClientError } from "@/lib/httpClient";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { colors } from "@/theme";

export default function EmployeeProfileShortcutScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const requestedId = typeof params.id === "string" ? params.id : "";

    const firstEmployeeQuery = useQuery({
        queryKey: ["employees", "first-shortcut"],
        queryFn: () => employeeApi.listEmployees({ page_size: 1 }),
        enabled: !requestedId,
    });

    const targetId = requestedId || firstEmployeeQuery.data?.results[0]?.id || "";

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            {targetId ? (
                <EmployeeProfileView employeeId={targetId} />
            ) : firstEmployeeQuery.isLoading ? (
                <View className="flex-1 px-4 pt-2">
                    <AppHeader
                        title="Employee Profile"
                        showBack
                        onBackPress={() => router.back()}
                    />
                    <LoadingState count={4} />
                </View>
            ) : firstEmployeeQuery.error ? (
                <View className="flex-1 px-4 pt-2">
                    <AppHeader
                        title="Employee Profile"
                        showBack
                        onBackPress={() => router.back()}
                    />
                    <ErrorState
                        title="Could not load employees"
                        message={
                            firstEmployeeQuery.error instanceof ApiClientError
                                ? firstEmployeeQuery.error.message
                                : "Check your server connection and try again."
                        }
                        onRetry={() => void firstEmployeeQuery.refetch()}
                    />
                </View>
            ) : (
                <View className="flex-1 px-4 pt-2">
                    <AppHeader
                        title="Employee Profile"
                        showBack
                        onBackPress={() => router.back()}
                    />
                    <EmptyState
                        title="No employees yet"
                        message="Add an employee in the directory to view their full profile and history."
                        actionLabel="Add First Employee"
                        onActionPress={() => router.push("/employees/new")}
                    />
                </View>
            )}

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="directory"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
