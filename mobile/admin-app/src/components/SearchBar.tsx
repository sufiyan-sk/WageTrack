import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";

import { borderRadius, iconSizes, shadows, typography, useTheme } from "@/theme";

export interface SearchFilterChip {
    key: string;
    label: string;
    onRemove?: () => void;
}

export interface SearchBarProps {
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    onFilterPress?: () => void;
    filterActive?: boolean;
    filterChips?: SearchFilterChip[];
}

export function SearchBar({
    value,
    onChangeText,
    placeholder = "Search employees, branches...",
    onFilterPress,
    filterActive = false,
    filterChips = [],
}: SearchBarProps) {
    const { colors } = useTheme();
    return (
        <View className="flex-row items-center gap-2">
            <View
                className="flex-1 flex-row items-center px-3"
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
                        gap: 8,
                    },
                ]}
            >
                <Ionicons name="search-outline" size={iconSizes.md} color={colors.textSecondary} />

                {filterChips.length > 0 ? (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        style={{ flexGrow: 0, maxWidth: "58%" }}
                        contentContainerStyle={{ alignItems: "center", gap: 6 }}
                    >
                        {filterChips.map((chip) => (
                            <View
                                key={chip.key}
                                className="flex-row items-center"
                                style={{
                                    height: 28,
                                    borderRadius: borderRadius.sm,
                                    backgroundColor: colors.primarySoft,
                                    borderWidth: 1,
                                    borderColor: colors.primaryBorderSoft,
                                    paddingLeft: 4,
                                    paddingRight: chip.onRemove ? 6 : 8,
                                    gap: 5,
                                }}
                            >
                                <View
                                    style={{
                                        width: 20,
                                        height: 20,
                                        borderRadius: 6,
                                        backgroundColor: colors.primary,
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Ionicons name="funnel" size={11} color="#FFFFFF" />
                                </View>
                                <Text
                                    style={[
                                        typography.micro,
                                        {
                                            color: colors.primaryDark,
                                            fontSize: 12,
                                            textTransform: "none",
                                        },
                                    ]}
                                    numberOfLines={1}
                                >
                                    {chip.label}
                                </Text>
                                {chip.onRemove ? (
                                    <TouchableOpacity
                                        onPress={chip.onRemove}
                                        activeOpacity={0.7}
                                        hitSlop={6}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Remove ${chip.label} filter`}
                                    >
                                        <Ionicons
                                            name="close"
                                            size={13}
                                            color={colors.textSecondary}
                                        />
                                    </TouchableOpacity>
                                ) : null}
                            </View>
                        ))}
                    </ScrollView>
                ) : null}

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
                            minWidth: 64,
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
                    accessibilityLabel={filterActive ? "Hide filters" : "Show filters"}
                    style={[
                        shadows.card,
                        {
                            width: 46,
                            height: 46,
                            borderRadius: borderRadius.md,
                            backgroundColor: filterActive ? colors.primary : colors.primarySoft,
                            borderWidth: 1,
                            borderColor: filterActive ? colors.primary : colors.primaryBorderSoft,
                            alignItems: "center",
                            justifyContent: "center",
                        },
                    ]}
                >
                    <Ionicons
                        name="options-outline"
                        size={iconSizes.md}
                        color={filterActive ? colors.textOnPrimary : colors.primary}
                    />
                </TouchableOpacity>
            ) : null}
        </View>
    );
}
