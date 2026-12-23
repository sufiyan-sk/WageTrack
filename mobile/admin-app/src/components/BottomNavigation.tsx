import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface BottomNavItem {
    key: string;
    label: string;
    icon: IconName;
    activeIcon?: IconName;
    isCenterAction?: boolean;
}

export interface BottomNavigationProps {
    items: BottomNavItem[];
    activeKey: string;
    onSelect: (key: string) => void;
}

export function BottomNavigation({ items, activeKey, onSelect }: BottomNavigationProps) {
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const bottomPad = Math.max(insets.bottom, 10);

    return (
        <View
            pointerEvents="box-none"
            style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                paddingTop: 18,
            }}
        >
            {/* White tab bar surface */}
            <View
                style={[
                    shadows.card,
                    {
                        backgroundColor: colors.surface,
                        borderTopWidth: 1,
                        borderTopColor: colors.borderSubtle,
                        paddingBottom: bottomPad,
                        paddingTop: 8,
                        paddingHorizontal: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-around",
                    },
                ]}
            >
                {items.map((item) => {
                    const isActive = item.key === activeKey;

                    if (item.isCenterAction) {
                        // Reserve horizontal space inside the white bar; the actual button floats cleanly inside the outer box
                        return <View key={item.key} style={{ width: 68, height: 36 }} />;
                    }

                    const iconName = isActive && item.activeIcon ? item.activeIcon : item.icon;

                    return (
                        <TouchableOpacity
                            key={item.key}
                            onPress={() => onSelect(item.key)}
                            activeOpacity={0.75}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: isActive }}
                            className="flex-1 items-center justify-center py-1"
                        >
                            <View
                                style={{
                                    paddingHorizontal: 12,
                                    paddingVertical: 4,
                                    borderRadius: borderRadius.pill,
                                    backgroundColor: isActive ? colors.primarySoft : "transparent",
                                }}
                            >
                                <Ionicons
                                    name={iconName}
                                    size={iconSizes.md}
                                    color={isActive ? colors.primary : colors.textSecondary}
                                />
                            </View>
                            <Text
                                style={[
                                    typography.micro,
                                    {
                                        marginTop: 2,
                                        color: isActive ? colors.primary : colors.textSecondary,
                                    },
                                ]}
                                numberOfLines={1}
                            >
                                {item.label}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Center elevated action rendered inside outer container bounds so Android never clips it */}
            {items.map((item) => {
                if (!item.isCenterAction) return null;
                const isActive = item.key === activeKey;
                return (
                    <View
                        key={`center-${item.key}`}
                        pointerEvents="box-none"
                        style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            alignItems: "center",
                        }}
                    >
                        <TouchableOpacity
                            onPress={() => onSelect(item.key)}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={item.label}
                            style={[
                                shadows.floating,
                                {
                                    width: 56,
                                    height: 56,
                                    borderRadius: 28,
                                    backgroundColor: isActive ? colors.primaryDeep : colors.primary,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderWidth: 4,
                                    borderColor: colors.surface,
                                },
                            ]}
                        >
                            <Ionicons
                                name={item.icon}
                                size={iconSizes.lg}
                                color={colors.textOnPrimary}
                            />
                        </TouchableOpacity>
                    </View>
                );
            })}
        </View>
    );
}
