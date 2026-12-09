import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { BottomNavigation, EmployeeProfileView } from "@/components";
import { navigateToPreviewTab, PREVIEW_NAV_ITEMS } from "@/navigation/previewNav";
import { colors } from "@/theme";

export default function EmployeeProfileScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const employeeId = typeof params.id === "string" ? params.id : "";

    return (
        <SafeAreaView
            className="flex-1"
            style={{ backgroundColor: colors.background }}
            edges={["top"]}
        >
            <EmployeeProfileView employeeId={employeeId} />

            <BottomNavigation
                items={PREVIEW_NAV_ITEMS}
                activeKey="directory"
                onSelect={navigateToPreviewTab}
            />
        </SafeAreaView>
    );
}
