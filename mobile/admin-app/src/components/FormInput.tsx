import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Text, TextInput, View, type KeyboardTypeOptions } from "react-native";

import { borderRadius, colors, iconSizes, typography } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface FormInputProps {
    label: string;
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    prefixText?: string;
    icon?: IconName;
    error?: string;
    helperText?: string;
    keyboardType?: KeyboardTypeOptions;
    multiline?: boolean;
    editable?: boolean;
}

export function FormInput({
    label,
    value,
    onChangeText,
    placeholder,
    prefixText,
    icon,
    error,
    helperText,
    keyboardType = "default",
    multiline = false,
    editable = true,
}: FormInputProps) {
    const hasError = Boolean(error);

    return (
        <View className="gap-1.5">
            <Text style={[typography.caption, { color: colors.textMain, fontWeight: "600" }]}>
                {label}
            </Text>

            <View
                className="flex-row items-center px-3.5"
                style={{
                    minHeight: multiline ? 88 : 48,
                    borderRadius: borderRadius.md,
                    backgroundColor: editable ? colors.surface : colors.surfaceMuted,
                    borderWidth: 1.5,
                    borderColor: hasError ? colors.danger : colors.borderDefault,
                    alignItems: multiline ? "flex-start" : "center",
                    paddingVertical: multiline ? 12 : 0,
                    gap: 10,
                }}
            >
                {icon ? (
                    <Ionicons
                        name={icon}
                        size={iconSizes.md}
                        color={hasError ? colors.danger : colors.textSecondary}
                    />
                ) : null}

                {prefixText ? (
                    <Text style={[typography.cardTitle, { color: colors.primaryDark }]}>
                        {prefixText}
                    </Text>
                ) : null}

                <TextInput
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor={colors.textMuted}
                    keyboardType={keyboardType}
                    multiline={multiline}
                    editable={editable}
                    textAlignVertical={multiline ? "top" : "center"}
                    style={[
                        typography.body,
                        {
                            flex: 1,
                            color: colors.textMain,
                            minHeight: multiline ? 64 : undefined,
                        },
                    ]}
                />
            </View>

            {hasError ? (
                <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>
            ) : helperText ? (
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {helperText}
                </Text>
            ) : null}
        </View>
    );
}
