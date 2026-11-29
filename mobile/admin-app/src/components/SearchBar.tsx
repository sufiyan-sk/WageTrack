import { Ionicons } from "@expo/vector-icons";
import { TextInput, TouchableOpacity, View } from "react-native";

import { borderRadius, colors, iconSizes, shadows, typography } from "@/theme";

export interface SearchBarProps {
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    onFilterPress?: () => void;
}

export function SearchBar({
    value,
    onChangeText,
    placeholder = "Search employees, branches...",
    onFilterPress,
}: SearchBarProps) {
    return (
        <View className="flex-row items-center gap-2">
            <View
                className="flex-1 flex-row items-center px-3.5"
                style={[
                    shadows.card,
                    {
                        height: 46,
                        minWidth: 0,
                        overflow: "hidden",
                        borderRadius: borderRadius.md,
                        backgroundColor: colors.surface,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                        gap: 10,
                    },
                ]}
            >
                <Ionicons name="search-outline" size={iconSizes.md} color={colors.textSecondary} />
                <TextInput
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor={colors.textMuted}
                    style={[
                        typography.body,
                        {
                            flex: 1,
                            flexShrink: 1,
                            minWidth: 0,
                            color: colors.textMain,
                            paddingVertical: 0,
                        },
                    ]}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                />
                {value.length > 0 ? (
                    <TouchableOpacity
                        onPress={() => onChangeText("")}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel="Clear search"
                    >
                        <Ionicons
                            name="close-circle"
                            size={iconSizes.sm}
                            color={colors.textMuted}
                        />
                    </TouchableOpacity>
                ) : null}
            </View>

            {onFilterPress ? (
                <TouchableOpacity
                    onPress={onFilterPress}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Open filters"
                    style={[
                        shadows.card,
                        {
                            width: 46,
                            height: 46,
                            borderRadius: borderRadius.md,
                            backgroundColor: colors.primarySoft,
                            borderWidth: 1,
                            borderColor: "#DCD5FA",
                            alignItems: "center",
                            justifyContent: "center",
                        },
                    ]}
                >
                    <Ionicons name="options-outline" size={iconSizes.md} color={colors.primary} />
                </TouchableOpacity>
            ) : null}
        </View>
    );
}
