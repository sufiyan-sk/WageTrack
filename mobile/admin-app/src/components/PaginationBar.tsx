import { Text, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, typography } from "@/theme";

export interface PaginationBarProps {
    page: number;
    hasPrevious: boolean;
    hasNext: boolean;
    totalCount?: number | undefined;
    onPrevious: () => void;
    onNext: () => void;
}

export function PaginationBar({
    page,
    hasPrevious,
    hasNext,
    totalCount,
    onPrevious,
    onNext,
}: PaginationBarProps) {
    if (!hasPrevious && !hasNext) {
        return null;
    }

    return (
        <View className="mt-3 flex-row items-center justify-between gap-2">
            <TouchableOpacity
                disabled={!hasPrevious}
                onPress={onPrevious}
                accessibilityRole="button"
                accessibilityLabel="Previous page"
                style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: borderRadius.md,
                    backgroundColor: hasPrevious ? colors.surface : colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    opacity: hasPrevious ? 1 : 0.5,
                }}
            >
                <Text style={[typography.caption, { color: colors.primaryDark }]}>← Previous</Text>
            </TouchableOpacity>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Page {page}
                {typeof totalCount === "number" ? ` · ${totalCount} total` : ""}
            </Text>
            <TouchableOpacity
                disabled={!hasNext}
                onPress={onNext}
                accessibilityRole="button"
                accessibilityLabel="Next page"
                style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: borderRadius.md,
                    backgroundColor: hasNext ? colors.surface : colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    opacity: hasNext ? 1 : 0.5,
                }}
            >
                <Text style={[typography.caption, { color: colors.primaryDark }]}>Next →</Text>
            </TouchableOpacity>
        </View>
    );
}
