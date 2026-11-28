import { Text, View } from "react-native";

import { borderRadius, colors, typography } from "@/theme";

export type BadgeTone = "success" | "warning" | "danger" | "primary" | "info" | "neutral";

export interface StatusBadgeProps {
    label: string;
    tone?: BadgeTone;
    showDot?: boolean;
    size?: "sm" | "md";
}

const TONE_MAP: Record<BadgeTone, { bg: string; text: string; dot: string }> = {
    success: { bg: colors.successSoft, text: "#1B8A56", dot: colors.success },
    warning: { bg: colors.warningSoft, text: "#A87414", dot: colors.warning },
    danger: { bg: colors.dangerSoft, text: "#C23B48", dot: colors.danger },
    primary: { bg: colors.primarySoft, text: colors.primaryDark, dot: colors.primary },
    info: { bg: colors.infoSoft, text: "#2563C9", dot: colors.info },
    neutral: { bg: colors.surfaceMuted, text: colors.textSecondary, dot: colors.textSecondary },
};

export function StatusBadge({
    label,
    tone = "neutral",
    showDot = true,
    size = "sm",
}: StatusBadgeProps) {
    const palette = TONE_MAP[tone];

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
