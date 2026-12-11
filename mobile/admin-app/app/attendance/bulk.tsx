import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, BulkAttendancePanel } from "@/components";
import { colors, spacing } from "@/theme";

function todayIso(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function BulkAttendanceScreen() {
    const params = useLocalSearchParams<{ date?: string }>();
    const [attendanceDate, setAttendanceDate] = useState(
        typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
            ? params.date
            : todayIso(),
    );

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
            >
                <AppHeader
                    title="Bulk Attendance"
                    subtitle="Mark eligible NOT_MARKED staff"
                    showBack
                    onBackPress={() => router.back()}
                />

                <BulkAttendancePanel
                    attendanceDate={attendanceDate}
                    onChangeDate={setAttendanceDate}
                    onBackPress={() => router.back()}
                />
            </ScrollView>
        </SafeAreaView>
    );
}
