import { Text, View } from "react-native";

import { borderRadius, typography, useTheme, type ThemeColors } from "@/theme";

export type BadgeTone = "success" | "warning" | "danger" | "primary" | "info" | "neutral";

export interface StatusBadgeProps {
    label: string;
    tone?: BadgeTone;
    showDot?: boolean;
    size?: "sm" | "md";
}

function getToneMap(c: ThemeColors): Record<BadgeTone, { bg: string; text: string; dot: string }> {
    return {
        success: { bg: c.successSoft, text: c.successText, dot: c.success },
        warning: { bg: c.warningSoft, text: c.warningText, dot: c.warning },
        danger: { bg: c.dangerSoft, text: c.dangerText, dot: c.danger },
        primary: { bg: c.primarySoft, text: c.primaryDark, dot: c.primary },
        info: { bg: c.infoSoft, text: c.infoText, dot: c.info },
        neutral: { bg: c.surfaceMuted, text: c.textSecondary, dot: c.textSecondary },
    };
}

export function StatusBadge({
    label,
    tone = "neutral",
    showDot = true,
    size = "sm",
}: StatusBadgeProps) {
    const { colors } = useTheme();
    const palette = getToneMap(colors)[tone];

    return (
        <View
            className="flex-row items-center self-start"
            style={{
                backgroundColor: palette.bg,
                borderRadius: borderRadius.pill,
                paddingHorizontal: size === "sm" ? 10 : 12,
                paddingVertical: size === "sm" ? 4 : 6,
                gap: 6,
            }}
        >
            {showDot ? (
                <View
                    style={{
                        width: 6,
                        height: 6,
                        borderRadius: borderRadius.pill,
                        backgroundColor: palette.dot,
                    }}
                />
            ) : null}
            <Text
                style={[
                    size === "sm" ? typography.micro : typography.caption,
                    { color: palette.text },
                ]}
                numberOfLines={1}
            >
                {label}
            </Text>
        </View>
    );
}
