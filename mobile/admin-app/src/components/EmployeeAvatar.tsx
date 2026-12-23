import { Image, Text, View } from "react-native";

import { borderRadius, typography, useTheme } from "@/theme";

export interface EmployeeAvatarProps {
    name: string;
    imageUri?: string;
    size?: "sm" | "md" | "lg" | "xl";
    statusColor?: string;
}

const SIZE_MAP = {
    sm: { box: 36, font: 13, dot: 9 },
    md: { box: 44, font: 15, dot: 11 },
    lg: { box: 56, font: 19, dot: 13 },
    xl: { box: 76, font: 25, dot: 16 },
} as const;

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    return `${first}${last}`.toUpperCase();
}

export function EmployeeAvatar({ name, imageUri, size = "md", statusColor }: EmployeeAvatarProps) {
    const { colors } = useTheme();
    const dims = SIZE_MAP[size];

    return (
        <View style={{ width: dims.box, height: dims.box, position: "relative" }}>
            <View
                className="items-center justify-center overflow-hidden"
                style={{
                    width: dims.box,
                    height: dims.box,
                    borderRadius: borderRadius.pill,
                    backgroundColor: colors.primaryLavender,
                    borderWidth: 1.5,
                    borderColor: colors.surface,
                }}
            >
                {imageUri ? (
                    <Image
                        source={{ uri: imageUri }}
                        style={{ width: dims.box, height: dims.box }}
                        resizeMode="cover"
                    />
                ) : (
                    <Text
                        style={[
                            typography.cardTitle,
                            { fontSize: dims.font, color: colors.primaryDark, fontWeight: "700" },
                        ]}
                    >
                        {getInitials(name)}
                    </Text>
                )}
            </View>

            {statusColor ? (
                <View
                    style={{
                        position: "absolute",
                        right: 0,
                        bottom: 0,
                        width: dims.dot,
                        height: dims.dot,
                        borderRadius: borderRadius.pill,
                        backgroundColor: statusColor,
                        borderWidth: 2,
                        borderColor: colors.surface,
                    }}
                />
            ) : null}
        </View>
    );
}
