import { Text, TouchableOpacity, View } from "react-native";

import type { AttendanceFilterTab, AttendanceSummaryCounts } from "@/features/attendance/types";
import { borderRadius, shadows, typography, useTheme } from "@/theme";

export interface AttendanceSummaryStripProps {
    summary: AttendanceSummaryCounts;
    activeFilter: AttendanceFilterTab;
    onSelectFilter: (filter: AttendanceFilterTab) => void;
}

export function AttendanceSummaryStrip({
    summary,
    activeFilter,
    onSelectFilter,
}: AttendanceSummaryStripProps) {
    const { colors } = useTheme();
    const tiles: {
        key: AttendanceFilterTab;
        label: string;
        value: number;
        bg: string;
        text: string;
        border: string;
    }[] = [
        {
            key: "PRESENT",
            label: "Present",
            value: summary.present,
            bg: colors.successSoft,
            text: colors.successText,
            border: colors.success,
        },
        {
            key: "HALF_DAY",
            label: "Half Day",
            value: summary.half_day,
            bg: colors.warningSoft,
            text: colors.warningText,
            border: colors.warning,
        },
        {
            key: "ABSENT",
            label: "Absent",
            value: summary.absent,
            bg: colors.dangerSoft,
            text: colors.dangerText,
            border: colors.danger,
        },
        {
            key: "NOT_MARKED",
            label: "Not Marked",
            value: summary.not_marked,
            bg: colors.primarySoft,
            text: colors.primaryDark,
            border: colors.primary,
        },
    ];

    return (
        <View className="flex-row gap-2">
            {tiles.map((tile) => {
                const isSelected = activeFilter === tile.key;
                return (
                    <TouchableOpacity
                        key={tile.key}
                        onPress={() => onSelectFilter(isSelected ? "ALL" : tile.key)}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`${tile.label}: ${tile.value}`}
                        accessibilityState={{ selected: isSelected }}
                        className="flex-1 items-center px-1.5 py-2.5"
                        style={[
                            shadows.card,
                            {
                                backgroundColor: tile.bg,
                                borderRadius: borderRadius.md,
                                borderWidth: isSelected ? 1.5 : 1,
                                borderColor: isSelected ? tile.border : "transparent",
                            },
                        ]}
                    >
                        <Text style={[typography.metricValue, { color: tile.text }]}>
                            {tile.value}
                        </Text>
                        <Text
                            style={[typography.micro, { color: tile.text, marginTop: 2 }]}
                            numberOfLines={1}
                        >
                            {tile.label}
                        </Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
}
